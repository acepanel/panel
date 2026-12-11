package biz_test

import (
	"context"
	"errors"
	"fmt"
	"log/slog"
	"sync/atomic"
	"testing"
	"time"

	"github.com/leonelquinteros/gotext"
	"github.com/libtnb/assert/check"
	"github.com/libtnb/assert/must"

	"github.com/acepanel/panel/v3/internal/biz"
	mocks "github.com/acepanel/panel/v3/internal/mocks/biz"
	"github.com/acepanel/panel/v3/internal/request"
	"github.com/acepanel/panel/v3/pkg/db"
)

// grantManager 同时满足 DatabaseManager 与 DatabaseGranter 的桩
type grantManager struct {
	*mocks.DatabaseManager
	*mocks.DatabaseGranter
}

// 各服务器并发读取，结果仍按服务器顺序排列；连不上的服务器记进 failed，不管理库的类型略过；关键字不分大小写匹配名称、备注和属主
func TestDatabaseList(t *testing.T) {
	servers := []*biz.DatabaseServer{
		{ID: 1, Name: "a", Type: biz.DatabaseTypeMysql},
		{ID: 2, Name: "b", Type: biz.DatabaseTypeMysql},
		{ID: 3, Name: "c", Type: biz.DatabaseTypeMongoDB},
		{ID: 4, Name: "d", Type: biz.DatabaseTypeRedis},
	}
	databases := map[uint][]db.Database{
		1: {{Name: "app", CharSet: "utf8mb4"}, {Name: "wp", Comment: "My Blog", Owner: "alice"}},
		3: {{Name: "shop"}},
	}
	var started atomic.Int64
	all := make(chan struct{})
	serverRepo := &mocks.DatabaseServerRepo{
		AllFunc: func(string) ([]*biz.DatabaseServer, error) { return servers, nil },
		ManagerFunc: func(_ context.Context, server *biz.DatabaseServer) (biz.DatabaseManager, error) {
			if started.Add(1) == int64(len(servers)) {
				close(all)
			}
			// 逐台读取时等不到其余服务器开始读取
			select {
			case <-all:
			case <-time.After(time.Second):
				return nil, errors.New("timeout")
			}
			switch server.ID {
			case 2:
				return nil, errors.New("connection refused")
			case 4:
				return nil, fmt.Errorf("database type redis: %w", errors.ErrUnsupported)
			}
			return &mocks.DatabaseManager{
				CloseFunc:     func() {},
				DatabasesFunc: func(context.Context) ([]db.Database, error) { return databases[server.ID], nil },
			}, nil
		},
	}
	usecase := biz.NewDatabaseUsecase(nil, gotext.NewLocale("", "en"), slog.New(slog.DiscardHandler), serverRepo)
	names := func(page, limit uint, keyword string) ([]string, int64) {
		items, total, _, err := usecase.List(t.Context(), page, limit, "", keyword)
		must.NoError(t, err)
		result := make([]string, len(items))
		for i, item := range items {
			result[i] = item.Name
		}
		return result, total
	}

	items, total, failed, err := usecase.List(t.Context(), 1, 10, "", "")
	must.NoError(t, err)
	must.Equal(t, total, int64(3))
	check.Equal(t, *items[0], biz.Database{Type: biz.DatabaseTypeMysql, Name: "app", Server: "a", ServerID: 1, Encoding: "utf8mb4"})
	check.Equal(t, *items[1], biz.Database{Type: biz.DatabaseTypeMysql, Name: "wp", Server: "a", ServerID: 1, Comment: "My Blog", Owner: "alice"})
	check.Equal(t, *items[2], biz.Database{Type: biz.DatabaseTypeMongoDB, Name: "shop", Server: "c", ServerID: 3})
	must.Len(t, failed, 1)
	check.Equal(t, *failed[0], biz.DatabaseFailure{ServerID: 2, Server: "b", Error: "connection refused"})

	got, total := names(2, 2, "")
	must.DeepEqual(t, got, []string{"shop"})
	must.Equal(t, total, int64(3))
	for _, keyword := range []string{"WP", "BLOG", "ALICE"} {
		got, total = names(1, 10, keyword)
		must.DeepEqual(t, got, []string{"wp"})
		must.Equal(t, total, int64(1))
	}
	got, total = names(3, 10, "")
	must.DeepEqual(t, got, []string{})
	must.Equal(t, total, int64(3))
}

// 建库时授权已有的 MySQL 用户，按引擎里同名账号的每个 host 各授权一次；用户不存在时在建库之前报错
func TestDatabaseCreateGrantsEveryHostOfExistingMySQLUser(t *testing.T) {
	manager := &mocks.DatabaseManager{
		CloseFunc:          func() {},
		DatabasesFunc:      func(context.Context) ([]db.Database, error) { return nil, nil },
		DatabaseCreateFunc: func(context.Context, string) error { return nil },
		UsersFunc: func(context.Context) ([]db.User, error) {
			return []db.User{{Name: "app", Host: "%"}, {Name: "other", Host: "%"}, {Name: "app", Host: "localhost"}}, nil
		},
	}
	granter := &mocks.DatabaseGranter{GrantFunc: func(context.Context, db.User, string) error { return nil }}
	serverRepo := &mocks.DatabaseServerRepo{
		FindFunc: func(id uint) (*biz.DatabaseServer, error) {
			return &biz.DatabaseServer{ID: id, Type: biz.DatabaseTypeMysql}, nil
		},
		ManagerFunc: func(context.Context, *biz.DatabaseServer) (biz.DatabaseManager, error) {
			return grantManager{manager, granter}, nil
		},
	}
	usecase := biz.NewDatabaseUsecase(nil, gotext.NewLocale("", "en"), slog.New(slog.DiscardHandler), serverRepo)

	must.NoError(t, usecase.Create(t.Context(), &request.DatabaseCreate{ServerID: 1, Name: "shop", Username: "app", Host: "127.0.0.1"}))
	calls := granter.GrantCalls()
	must.Len(t, calls, 2)
	check.Equal(t, calls[0].User, db.User{Name: "app", Host: "%"})
	check.Equal(t, calls[1].User, db.User{Name: "app", Host: "localhost"})
	check.Equal(t, calls[1].Database, "shop")

	err := usecase.Create(t.Context(), &request.DatabaseCreate{ServerID: 1, Name: "blog", Username: "ghost"})
	check.ErrorEqual(t, err, "database user ghost does not exist")
	check.Len(t, manager.DatabaseCreateCalls(), 1)
	check.Len(t, granter.GrantCalls(), 2)
}

// 建库同时建用户，建用户和授权用的是同一个规范化后的账号
func TestDatabaseCreateWithNewUserNormalizesHost(t *testing.T) {
	cases := []struct {
		typ  biz.DatabaseType
		host string
		want string
	}{
		{biz.DatabaseTypeMysql, "", "%"},
		{biz.DatabaseTypeClickHouse, "localhost", ""},
		{biz.DatabaseTypeMongoDB, "localhost", ""},
	}
	for _, tc := range cases {
		manager := &mocks.DatabaseManager{
			CloseFunc:          func() {},
			DatabasesFunc:      func(context.Context) ([]db.Database, error) { return nil, nil },
			UserCreateFunc:     func(context.Context, db.User, string) error { return nil },
			DatabaseCreateFunc: func(context.Context, string) error { return nil },
		}
		granter := &mocks.DatabaseGranter{GrantFunc: func(context.Context, db.User, string) error { return nil }}
		serverRepo := &mocks.DatabaseServerRepo{
			FindFunc: func(id uint) (*biz.DatabaseServer, error) {
				return &biz.DatabaseServer{ID: id, Type: tc.typ}, nil
			},
			ManagerFunc: func(context.Context, *biz.DatabaseServer) (biz.DatabaseManager, error) {
				return grantManager{manager, granter}, nil
			},
		}
		userRepo := &mocks.DatabaseUserRepo{UpsertFunc: func(*biz.DatabaseUser) error { return nil }}
		locale, log := gotext.NewLocale("", "en"), slog.New(slog.DiscardHandler)
		userUsecase := biz.NewDatabaseUserUsecase(locale, log, serverRepo, userRepo)
		usecase := biz.NewDatabaseUsecase(userUsecase, locale, log, serverRepo)

		must.NoError(t, usecase.Create(t.Context(), &request.DatabaseCreate{ServerID: 1, Name: "shop", CreateUser: true, Username: "app", Password: "p", Host: tc.host}))
		account := db.User{Name: "app", Host: tc.want}
		must.Len(t, manager.UserCreateCalls(), 1)
		check.Equal(t, manager.UserCreateCalls()[0].User, account)
		must.Len(t, granter.GrantCalls(), 1)
		check.Equal(t, granter.GrantCalls()[0].User, account)
		// 建用户与建库共用同一条管理连接
		check.Len(t, serverRepo.ManagerCalls(), 1)
		check.Len(t, manager.CloseCalls(), 1)
	}
}

// ownerManager 同时满足 DatabaseManager、DatabaseOwner 与 DatabaseCommenter 的桩，即 PostgreSQL
type ownerManager struct {
	*mocks.DatabaseManager
	*mocks.DatabaseCommenter
	owner *mocks.DatabaseOwner
}

// DatabaseOwner 内嵌的字段名与方法同名会遮住方法，只能显式转发
func (m ownerManager) DatabaseOwner(ctx context.Context, database, owner string) error {
	return m.owner.DatabaseOwner(ctx, database, owner)
}

// 库已存在时：带用户报错，不带用户按成功处理，两种情况都没有任何写操作
func TestDatabaseCreateExistingDatabase(t *testing.T) {
	manager := &mocks.DatabaseManager{
		CloseFunc:     func() {},
		DatabasesFunc: func(context.Context) ([]db.Database, error) { return []db.Database{{Name: "shop"}}, nil },
	}
	serverRepo := &mocks.DatabaseServerRepo{
		FindFunc: func(id uint) (*biz.DatabaseServer, error) {
			return &biz.DatabaseServer{ID: id, Type: biz.DatabaseTypeMysql}, nil
		},
		ManagerFunc: func(context.Context, *biz.DatabaseServer) (biz.DatabaseManager, error) {
			return grantManager{manager, &mocks.DatabaseGranter{}}, nil
		},
	}
	locale, log := gotext.NewLocale("", "en"), slog.New(slog.DiscardHandler)
	userUsecase := biz.NewDatabaseUserUsecase(locale, log, serverRepo, &mocks.DatabaseUserRepo{})
	usecase := biz.NewDatabaseUsecase(userUsecase, locale, log, serverRepo)

	err := usecase.Create(t.Context(), &request.DatabaseCreate{ServerID: 1, Name: "shop", CreateUser: true, Username: "app", Password: "p"})
	check.ErrorEqual(t, err, "database shop already exists")
	err = usecase.Create(t.Context(), &request.DatabaseCreate{ServerID: 1, Name: "shop", Username: "app"})
	check.ErrorEqual(t, err, "database shop already exists")
	must.NoError(t, usecase.Create(t.Context(), &request.DatabaseCreate{ServerID: 1, Name: "shop"}))
	check.Len(t, manager.DatabasesCalls(), 3)
}

// 属主模型下建库同时建用户：先建用户并落记录，再建库、设属主，最后写注释；交给已有用户时同样设属主
func TestDatabaseCreateOrder(t *testing.T) {
	var calls []string
	record := func(call string) {
		calls = append(calls, call)
	}
	manager := &mocks.DatabaseManager{
		CloseFunc:     func() {},
		DatabasesFunc: func(context.Context) ([]db.Database, error) { return []db.Database{{Name: "blog"}}, nil },
		UserCreateFunc: func(_ context.Context, user db.User, _ string) error {
			record("UserCreate " + user.Name)
			return nil
		},
		DatabaseCreateFunc: func(_ context.Context, name string) error {
			record("DatabaseCreate " + name)
			return nil
		},
		UsersFunc: func(context.Context) ([]db.User, error) { return []db.User{{Name: "app"}}, nil },
	}
	owner := &mocks.DatabaseOwner{
		DatabaseOwnerFunc: func(_ context.Context, name, owner string) error {
			record("DatabaseOwner " + name + " " + owner)
			return nil
		},
	}
	commenter := &mocks.DatabaseCommenter{
		DatabaseCommentFunc: func(_ context.Context, name, comment string) error {
			record("DatabaseComment " + name + " " + comment)
			return nil
		},
	}
	serverRepo := &mocks.DatabaseServerRepo{
		FindFunc: func(id uint) (*biz.DatabaseServer, error) {
			return &biz.DatabaseServer{ID: id, Type: biz.DatabaseTypePostgresql}, nil
		},
		ManagerFunc: func(context.Context, *biz.DatabaseServer) (biz.DatabaseManager, error) {
			return ownerManager{manager, commenter, owner}, nil
		},
	}
	userRepo := &mocks.DatabaseUserRepo{UpsertFunc: func(user *biz.DatabaseUser) error {
		record("Upsert " + user.Username)
		return nil
	}}
	locale, log := gotext.NewLocale("", "en"), slog.New(slog.DiscardHandler)
	usecase := biz.NewDatabaseUsecase(biz.NewDatabaseUserUsecase(locale, log, serverRepo, userRepo), locale, log, serverRepo)

	must.NoError(t, usecase.Create(t.Context(), &request.DatabaseCreate{ServerID: 1, Name: "shop", CreateUser: true, Username: "app", Password: "p", Comment: "site"}))
	check.DeepEqual(t, calls, []string{"UserCreate app", "Upsert app", "DatabaseCreate shop", "DatabaseOwner shop app", "DatabaseComment shop site"})

	calls = nil
	must.NoError(t, usecase.Create(t.Context(), &request.DatabaseCreate{ServerID: 1, Name: "wiki", Username: "app"}))
	check.DeepEqual(t, calls, []string{"DatabaseCreate wiki", "DatabaseOwner wiki app"})

	// 不带用户时库归服务器账号，不带注释时不写注释
	calls = nil
	must.NoError(t, usecase.Create(t.Context(), &request.DatabaseCreate{ServerID: 1, Name: "news"}))
	check.DeepEqual(t, calls, []string{"DatabaseCreate news"})
}

// 只有属主模型的引擎能改属主
func TestDatabaseOwner(t *testing.T) {
	manager := &mocks.DatabaseManager{CloseFunc: func() {}}
	owner := &mocks.DatabaseOwner{DatabaseOwnerFunc: func(context.Context, string, string) error { return nil }}
	servers := map[uint]*biz.DatabaseServer{
		1: {ID: 1, Type: biz.DatabaseTypeMysql},
		2: {ID: 2, Type: biz.DatabaseTypePostgresql},
	}
	serverRepo := &mocks.DatabaseServerRepo{
		FindFunc: func(id uint) (*biz.DatabaseServer, error) { return servers[id], nil },
		ManagerFunc: func(_ context.Context, server *biz.DatabaseServer) (biz.DatabaseManager, error) {
			if server.Type == biz.DatabaseTypeMysql {
				return grantManager{manager, &mocks.DatabaseGranter{}}, nil
			}
			return ownerManager{manager, &mocks.DatabaseCommenter{}, owner}, nil
		},
	}
	usecase := biz.NewDatabaseUsecase(nil, gotext.NewLocale("", "en"), slog.New(slog.DiscardHandler), serverRepo)

	err := usecase.Owner(t.Context(), &request.DatabaseOwner{ServerID: 1, Name: "shop", Owner: "bob"})
	check.ErrorEqual(t, err, "mysql does not support database owner")
	must.NoError(t, usecase.Owner(t.Context(), &request.DatabaseOwner{ServerID: 2, Name: "shop", Owner: "bob"}))
	must.Len(t, owner.DatabaseOwnerCalls(), 1)
	check.Equal(t, owner.DatabaseOwnerCalls()[0].Database, "shop")
	check.Equal(t, owner.DatabaseOwnerCalls()[0].Owner, "bob")
	check.Len(t, manager.CloseCalls(), 2)
}

// 删库后只对仍持有该库授权的面板账号收回授权，读回或收回失败不影响删库
func TestDatabaseDeleteRevokesHolders(t *testing.T) {
	var calls []string
	manager := &mocks.DatabaseManager{
		CloseFunc: func() {},
		DatabaseDropFunc: func(_ context.Context, name string) error {
			calls = append(calls, "DatabaseDrop "+name)
			return nil
		},
		UserStatesFunc: func(_ context.Context, users []db.User) ([]db.UserState, error) {
			calls = append(calls, "UserStates")
			return []db.UserState{
				{Exists: true, Granted: []string{"blog", "shop"}},
				{Exists: true, Granted: []string{"blog"}},
				{Exists: true, Granted: []string{"shop"}},
			}, nil
		},
	}
	granter := &mocks.DatabaseGranter{
		RevokeFunc: func(_ context.Context, user db.User, name string) error {
			calls = append(calls, "Revoke "+user.Name+"@"+user.Host+" "+name)
			if user.Name == "c" {
				return errors.New("revoke failed")
			}
			return nil
		},
	}
	serverRepo := &mocks.DatabaseServerRepo{
		FindFunc: func(id uint) (*biz.DatabaseServer, error) {
			return &biz.DatabaseServer{ID: id, Type: biz.DatabaseTypeMysql}, nil
		},
		ManagerFunc: func(context.Context, *biz.DatabaseServer) (biz.DatabaseManager, error) {
			return grantManager{manager, granter}, nil
		},
		ListUsersFunc: func(uint) ([]*biz.DatabaseUser, error) {
			return []*biz.DatabaseUser{{Username: "a", Host: "%"}, {Username: "b", Host: "%"}, {Username: "c", Host: "localhost"}}, nil
		},
	}
	usecase := biz.NewDatabaseUsecase(nil, gotext.NewLocale("", "en"), slog.New(slog.DiscardHandler), serverRepo)

	must.NoError(t, usecase.Delete(t.Context(), 1, "shop"))
	check.DeepEqual(t, calls, []string{"DatabaseDrop shop", "UserStates", "Revoke a@% shop", "Revoke c@localhost shop"})
	check.DeepEqual(t, manager.UserStatesCalls()[0].Users, []db.User{{Name: "a", Host: "%"}, {Name: "b", Host: "%"}, {Name: "c", Host: "localhost"}})

	calls = nil
	manager.UserStatesFunc = func(context.Context, []db.User) ([]db.UserState, error) { return nil, errors.New("read failed") }
	must.NoError(t, usecase.Delete(t.Context(), 1, "shop"))
	check.DeepEqual(t, calls, []string{"DatabaseDrop shop"})
}

// 删库对所有类型都走管理句柄，不管理库的类型由句柄报错
func TestDatabaseDeleteThroughManager(t *testing.T) {
	manager := &mocks.DatabaseManager{
		CloseFunc:        func() {},
		DatabaseDropFunc: func(context.Context, string) error { return nil },
		UserStatesFunc:   func(context.Context, []db.User) ([]db.UserState, error) { return []db.UserState{{Exists: true}}, nil },
	}
	servers := map[uint]*biz.DatabaseServer{
		1: {ID: 1, Type: biz.DatabaseTypeMongoDB},
		2: {ID: 2, Type: biz.DatabaseTypeSQLite},
	}
	serverRepo := &mocks.DatabaseServerRepo{
		FindFunc: func(id uint) (*biz.DatabaseServer, error) { return servers[id], nil },
		ManagerFunc: func(_ context.Context, server *biz.DatabaseServer) (biz.DatabaseManager, error) {
			if server.Type == biz.DatabaseTypeSQLite {
				return nil, fmt.Errorf("database type sqlite: %w", errors.ErrUnsupported)
			}
			return grantManager{manager, &mocks.DatabaseGranter{}}, nil
		},
		ListUsersFunc: func(uint) ([]*biz.DatabaseUser, error) { return []*biz.DatabaseUser{{Username: "app"}}, nil },
	}
	usecase := biz.NewDatabaseUsecase(nil, gotext.NewLocale("", "en"), slog.New(slog.DiscardHandler), serverRepo)

	must.NoError(t, usecase.Delete(t.Context(), 1, "shop"))
	must.Len(t, manager.DatabaseDropCalls(), 1)
	check.Equal(t, manager.DatabaseDropCalls()[0].Name, "shop")
	check.Len(t, manager.UserStatesCalls(), 1)
	check.Len(t, manager.CloseCalls(), 1)

	err := usecase.Delete(t.Context(), 2, "main")
	check.ErrorIs(t, err, errors.ErrUnsupported)
	check.Len(t, manager.DatabaseDropCalls(), 1)
}
