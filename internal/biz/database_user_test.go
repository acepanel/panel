package biz_test

import (
	"context"
	"errors"
	"log/slog"
	"sync"
	"testing"

	"github.com/leonelquinteros/gotext"
	"github.com/libtnb/assert/check"
	"github.com/libtnb/assert/must"
	"github.com/samber/lo"

	"github.com/acepanel/panel/v3/internal/biz"
	mocks "github.com/acepanel/panel/v3/internal/mocks/biz"
	"github.com/acepanel/panel/v3/internal/request"
	"github.com/acepanel/panel/v3/pkg/db"
)

// 改备注只读写面板记录，不连数据库：Manager 没有桩，被调到就会 panic
func TestDatabaseUserUpdateRemarkWithoutConnecting(t *testing.T) {
	repo := &mocks.DatabaseUserRepo{
		FindFunc: func(id uint) (*biz.DatabaseUser, error) {
			return &biz.DatabaseUser{ID: id, ServerID: 1, Username: "app"}, nil
		},
		UpdateRemarkFunc: func(*request.DatabaseUserUpdateRemark) error { return nil },
	}
	usecase := biz.NewDatabaseUserUsecase(gotext.NewLocale("", "en"), slog.New(slog.DiscardHandler), &mocks.DatabaseServerRepo{}, repo)

	must.NoError(t, usecase.UpdateRemark(t.Context(), &request.DatabaseUserUpdateRemark{ID: 7, Remark: "note"}))
	check.Len(t, repo.FindCalls(), 1)
	must.Len(t, repo.UpdateRemarkCalls(), 1)
	check.Equal(t, repo.UpdateRemarkCalls()[0].Req.Remark, "note")
}

// 用户列表按服务器成批读回现状：每台服务器一条连接、一次 UserStates，结果按下标回填
func TestDatabaseUserListReadsStatesPerServer(t *testing.T) {
	mysql := &biz.DatabaseServer{ID: 1, Type: biz.DatabaseTypeMysql}
	pg := &biz.DatabaseServer{ID: 2, Type: biz.DatabaseTypePostgresql}
	users := []*biz.DatabaseUser{
		{ID: 5, ServerID: 1, Username: "a", Host: "%", Server: mysql},
		{ID: 4, ServerID: 2, Username: "b", Server: pg},
		{ID: 3, ServerID: 1, Username: "c", Host: "localhost", Server: mysql},
		{ID: 2, ServerID: 2, Username: "d", Server: pg},
		{ID: 1, ServerID: 1, Username: "e", Host: "%", Server: mysql},
	}
	repo := &mocks.DatabaseUserRepo{
		ListFunc: func(uint, uint) ([]*biz.DatabaseUser, int64, error) { return users, 5, nil },
	}
	var mu sync.Mutex
	managers := make(map[uint]*mocks.DatabaseManager)
	serverRepo := &mocks.DatabaseServerRepo{
		ManagerFunc: func(_ context.Context, server *biz.DatabaseServer) (biz.DatabaseManager, error) {
			manager := &mocks.DatabaseManager{
				CloseFunc: func() {},
				UserStatesFunc: func(_ context.Context, accounts []db.User) ([]db.UserState, error) {
					return lo.Map(accounts, func(account db.User, _ int) db.UserState {
						return db.UserState{Exists: account.Name != "e", Granted: []string{account.Name + "_db"}}
					}), nil
				},
			}
			mu.Lock()
			defer mu.Unlock()
			managers[server.ID] = manager
			return manager, nil
		},
	}
	usecase := biz.NewDatabaseUserUsecase(gotext.NewLocale("", "en"), slog.New(slog.DiscardHandler), serverRepo, repo)

	got, total, err := usecase.List(t.Context(), 1, 20)
	must.NoError(t, err)
	check.Equal(t, total, int64(5))
	check.Len(t, serverRepo.ManagerCalls(), 2)
	for id, accounts := range map[uint][]db.User{
		1: {{Name: "a", Host: "%"}, {Name: "c", Host: "localhost"}, {Name: "e", Host: "%"}},
		2: {{Name: "b"}, {Name: "d"}},
	} {
		must.NotNil(t, managers[id])
		must.Len(t, managers[id].UserStatesCalls(), 1)
		check.DeepEqual(t, managers[id].UserStatesCalls()[0].Users, accounts)
		check.Len(t, managers[id].CloseCalls(), 1)
	}
	must.Len(t, got, 5)
	for _, user := range got {
		check.DeepEqual(t, user.Privileges, []string{user.Username + "_db"})
		check.DeepEqual(t, user.Owned, []string{})
		check.DeepEqual(t, user.Others, []string{})
		check.Equal(t, user.Missing, user.Username == "e")
		check.Equal(t, user.Error, "")
	}
}

// 某台服务器读不出来时列表照常返回，只有它的用户带上原因；单个读取则直接报错
func TestDatabaseUserListKeepsUnreachableServer(t *testing.T) {
	up := &biz.DatabaseServer{ID: 1, Type: biz.DatabaseTypeMysql}
	down := &biz.DatabaseServer{ID: 2, Type: biz.DatabaseTypeClickHouse}
	users := []*biz.DatabaseUser{
		{ID: 3, ServerID: 2, Username: "a", Server: down},
		{ID: 2, ServerID: 1, Username: "b", Host: "%", Server: up},
		{ID: 1, ServerID: 2, Username: "c", Server: down},
	}
	repo := &mocks.DatabaseUserRepo{
		ListFunc: func(uint, uint) ([]*biz.DatabaseUser, int64, error) { return users, 3, nil },
		FindFunc: func(id uint) (*biz.DatabaseUser, error) {
			return &biz.DatabaseUser{ID: id, ServerID: 2, Username: "a", Server: down}, nil
		},
	}
	serverRepo := &mocks.DatabaseServerRepo{
		ManagerFunc: func(_ context.Context, server *biz.DatabaseServer) (biz.DatabaseManager, error) {
			if server == down {
				return nil, errors.New("connection refused")
			}
			return &mocks.DatabaseManager{
				CloseFunc: func() {},
				UserStatesFunc: func(_ context.Context, accounts []db.User) ([]db.UserState, error) {
					return []db.UserState{{Exists: true, Granted: []string{"shop"}}}, nil
				},
			}, nil
		},
	}
	usecase := biz.NewDatabaseUserUsecase(gotext.NewLocale("", "en"), slog.New(slog.DiscardHandler), serverRepo, repo)

	got, _, err := usecase.List(t.Context(), 1, 20)
	must.NoError(t, err)
	must.Len(t, got, 3)
	for _, user := range []*biz.DatabaseUser{got[0], got[2]} {
		check.Equal(t, user.Error, "connection refused")
		check.DeepEqual(t, user.Privileges, []string{})
	}
	check.Equal(t, got[1].Error, "")
	check.DeepEqual(t, got[1].Privileges, []string{"shop"})

	_, err = usecase.Get(t.Context(), 3)
	check.ErrorEqual(t, err, "connection refused")
}

// 建用户时 host 按服务器类型规范：只有 MySQL 记 host，空 host 记为 %
func TestDatabaseUserCreateNormalizesHost(t *testing.T) {
	cases := []struct {
		typ  biz.DatabaseType
		host string
		want string
	}{
		{biz.DatabaseTypeMysql, "", "%"},
		{biz.DatabaseTypeMysql, "localhost", "localhost"},
		{biz.DatabaseTypePostgresql, "localhost", ""},
		{biz.DatabaseTypeClickHouse, "localhost", ""},
	}
	for _, tc := range cases {
		manager := &mocks.DatabaseManager{
			CloseFunc:      func() {},
			UserCreateFunc: func(context.Context, db.User, string) error { return nil },
		}
		serverRepo := &mocks.DatabaseServerRepo{
			FindFunc: func(id uint) (*biz.DatabaseServer, error) {
				return &biz.DatabaseServer{ID: id, Type: tc.typ}, nil
			},
			ManagerFunc: func(context.Context, *biz.DatabaseServer) (biz.DatabaseManager, error) { return manager, nil },
		}
		repo := &mocks.DatabaseUserRepo{UpsertFunc: func(*biz.DatabaseUser) error { return nil }}
		usecase := biz.NewDatabaseUserUsecase(gotext.NewLocale("", "en"), slog.New(slog.DiscardHandler), serverRepo, repo)

		must.NoError(t, usecase.Create(t.Context(), &request.DatabaseUserCreate{ServerID: 1, Username: "app", Password: "p", Host: tc.host}))
		must.Len(t, manager.UserCreateCalls(), 1)
		check.Equal(t, manager.UserCreateCalls()[0].User, db.User{Name: "app", Host: tc.want})
		must.Len(t, repo.UpsertCalls(), 1)
		check.Equal(t, repo.UpsertCalls()[0].User.Host, tc.want)
	}
}

// userFixture 一个 MySQL 账号上的写操作用例，按顺序记下引擎与面板记录上的调用
type userFixture struct {
	calls   []string
	manager *mocks.DatabaseManager
	granter *mocks.DatabaseGranter
	repo    *mocks.DatabaseUserRepo
	usecase *biz.DatabaseUserUsecase
}

func newUserFixture() *userFixture {
	f := &userFixture{manager: &mocks.DatabaseManager{CloseFunc: func() {}}, granter: &mocks.DatabaseGranter{}}
	server := &biz.DatabaseServer{ID: 1, Type: biz.DatabaseTypeMysql}
	f.repo = &mocks.DatabaseUserRepo{
		FindFunc: func(id uint) (*biz.DatabaseUser, error) {
			return &biz.DatabaseUser{ID: id, ServerID: 1, Username: "app", Host: "%", Password: "old", Remark: "old", Server: server}, nil
		},
		SaveFunc: func(*biz.DatabaseUser) error {
			f.calls = append(f.calls, "Save")
			return nil
		},
	}
	serverRepo := &mocks.DatabaseServerRepo{
		FindFunc: func(uint) (*biz.DatabaseServer, error) { return server, nil },
		ManagerFunc: func(context.Context, *biz.DatabaseServer) (biz.DatabaseManager, error) {
			return grantManager{f.manager, f.granter}, nil
		},
	}
	f.usecase = biz.NewDatabaseUserUsecase(gotext.NewLocale("", "en"), slog.New(slog.DiscardHandler), serverRepo, f.repo)
	return f
}

// stubGrant 桩出授权路径：existing 是引擎里已有的可管理的库，建库返回 createErr
func (f *userFixture) stubGrant(existing []string, createErr error) {
	f.manager.DatabasesFunc = func(context.Context) ([]db.Database, error) {
		f.calls = append(f.calls, "Databases")
		return lo.Map(existing, func(name string, _ int) db.Database { return db.Database{Name: name} }), nil
	}
	f.manager.DatabaseCreateFunc = func(_ context.Context, name string) error {
		f.calls = append(f.calls, "DatabaseCreate "+name)
		return createErr
	}
	f.granter.GrantFunc = func(_ context.Context, user db.User, name string) error {
		f.calls = append(f.calls, "Grant "+user.Name+"@"+user.Host+" "+name)
		return nil
	}
}

func (f *userFixture) stubRevoke() {
	f.granter.RevokeFunc = func(_ context.Context, user db.User, name string) error {
		f.calls = append(f.calls, "Revoke "+user.Name+"@"+user.Host+" "+name)
		return nil
	}
}

// 只改备注时只落记录，不发任何引擎写操作：没设桩的引擎方法被调到就会 panic
func TestDatabaseUserUpdateRemarkOnly(t *testing.T) {
	f := newUserFixture()

	must.NoError(t, f.usecase.Update(t.Context(), &request.DatabaseUserUpdate{ID: 7, Remark: "note"}))
	check.DeepEqual(t, f.calls, []string{"Save"})
	must.Len(t, f.repo.SaveCalls(), 1)
	check.Equal(t, f.repo.SaveCalls()[0].User.Password, "old")
	check.Equal(t, f.repo.SaveCalls()[0].User.Remark, "note")
	check.Len(t, f.manager.CloseCalls(), 1)
}

// 撤权只对请求里列出的库调 Revoke，不读回现状也不授权
func TestDatabaseUserUpdateRevokeOnly(t *testing.T) {
	f := newUserFixture()
	f.stubRevoke()

	must.NoError(t, f.usecase.Update(t.Context(), &request.DatabaseUserUpdate{ID: 7, Revoke: []string{"shop", "blog", "shop"}}))
	check.DeepEqual(t, f.calls, []string{"Save", "Revoke app@% shop", "Revoke app@% blog"})
}

// 授权的库在可管理的库里时只授权，不在时先建库再授权，建库失败就停下
func TestDatabaseUserUpdateGrant(t *testing.T) {
	f := newUserFixture()
	f.stubGrant([]string{"shop"}, nil)

	must.NoError(t, f.usecase.Update(t.Context(), &request.DatabaseUserUpdate{ID: 7, Grant: []string{"shop", "blog"}}))
	check.DeepEqual(t, f.calls, []string{"Save", "Databases", "Grant app@% shop", "DatabaseCreate blog", "Grant app@% blog"})

	f = newUserFixture()
	f.stubGrant(nil, errors.New("database exists"))

	err := f.usecase.Update(t.Context(), &request.DatabaseUserUpdate{ID: 7, Grant: []string{"mysql"}})
	check.ErrorEqual(t, err, "database exists")
	check.DeepEqual(t, f.calls, []string{"Save", "Databases", "DatabaseCreate mysql"})
}

// 改密码先改引擎再立刻落记录，之后才撤权和授权
func TestDatabaseUserUpdatePasswordSavedBeforePrivileges(t *testing.T) {
	f := newUserFixture()
	f.stubGrant([]string{"shop"}, nil)
	f.stubRevoke()
	f.manager.UserPasswordFunc = func(_ context.Context, user db.User, password string) error {
		f.calls = append(f.calls, "UserPassword "+user.Name+"@"+user.Host+" "+password)
		return nil
	}

	must.NoError(t, f.usecase.Update(t.Context(), &request.DatabaseUserUpdate{ID: 7, Password: "new", Grant: []string{"shop"}, Revoke: []string{"blog"}, Remark: "old"}))
	check.DeepEqual(t, f.calls, []string{"UserPassword app@% new", "Save", "Revoke app@% blog", "Databases", "Grant app@% shop"})
	must.Len(t, f.repo.SaveCalls(), 1)
	check.Equal(t, f.repo.SaveCalls()[0].User.Password, "new")
}

// 引擎不支持授权时，带授权的请求在任何写操作之前报错
func TestDatabaseUserPrivilegesUnsupported(t *testing.T) {
	manager := &mocks.DatabaseManager{CloseFunc: func() {}}
	server := &biz.DatabaseServer{ID: 1, Type: biz.DatabaseTypePostgresql}
	serverRepo := &mocks.DatabaseServerRepo{
		FindFunc:    func(uint) (*biz.DatabaseServer, error) { return server, nil },
		ManagerFunc: func(context.Context, *biz.DatabaseServer) (biz.DatabaseManager, error) { return manager, nil },
	}
	repo := &mocks.DatabaseUserRepo{
		FindFunc: func(id uint) (*biz.DatabaseUser, error) {
			return &biz.DatabaseUser{ID: id, ServerID: 1, Username: "app", Server: server}, nil
		},
	}
	usecase := biz.NewDatabaseUserUsecase(gotext.NewLocale("", "en"), slog.New(slog.DiscardHandler), serverRepo, repo)

	err := usecase.Create(t.Context(), &request.DatabaseUserCreate{ServerID: 1, Username: "app", Password: "p", Privileges: []string{"shop"}})
	check.ErrorEqual(t, err, "postgresql does not support database privileges")
	err = usecase.Update(t.Context(), &request.DatabaseUserUpdate{ID: 7, Password: "p", Revoke: []string{"shop"}})
	check.ErrorEqual(t, err, "postgresql does not support database privileges")
	check.Len(t, manager.CloseCalls(), 2)
}

// 建账号后先落记录再授权；建账号失败时不落记录
func TestDatabaseUserCreateRecordsBeforeGrant(t *testing.T) {
	f := newUserFixture()
	f.stubGrant([]string{"shop"}, nil)
	f.manager.UserCreateFunc = func(_ context.Context, user db.User, _ string) error {
		f.calls = append(f.calls, "UserCreate "+user.Name+"@"+user.Host)
		return nil
	}
	f.repo.UpsertFunc = func(user *biz.DatabaseUser) error {
		f.calls = append(f.calls, "Upsert "+user.Username+"@"+user.Host)
		return nil
	}

	must.NoError(t, f.usecase.Create(t.Context(), &request.DatabaseUserCreate{ServerID: 1, Username: "app", Password: "p", Privileges: []string{"shop", "blog"}}))
	check.DeepEqual(t, f.calls, []string{"UserCreate app@%", "Upsert app@%", "Databases", "Grant app@% shop", "DatabaseCreate blog", "Grant app@% blog"})

	f.calls = nil
	f.manager.UserCreateFunc = func(context.Context, db.User, string) error { return errors.New("user exists") }
	err := f.usecase.Create(t.Context(), &request.DatabaseUserCreate{ServerID: 1, Username: "app", Password: "p", Privileges: []string{"shop"}})
	check.ErrorEqual(t, err, "user exists")
	check.Len(t, f.calls, 0)
	check.Len(t, f.repo.UpsertCalls(), 1)
}

// 引擎里没删掉账号时保留面板记录并返回原因
func TestDatabaseUserDeleteKeepsRecordOnEngineFailure(t *testing.T) {
	f := newUserFixture()
	f.manager.UserDropFunc = func(context.Context, db.User) error { return errors.New("connection lost") }
	f.repo.DeleteByIDFunc = func(uint) error { return nil }

	check.ErrorEqual(t, f.usecase.Delete(t.Context(), 7), "connection lost")
	check.Len(t, f.repo.DeleteByIDCalls(), 0)

	f.manager.UserDropFunc = func(context.Context, db.User) error { return nil }
	must.NoError(t, f.usecase.Delete(t.Context(), 7))
	must.Len(t, f.manager.UserDropCalls(), 2)
	check.Equal(t, f.manager.UserDropCalls()[1].User, db.User{Name: "app", Host: "%"})
	must.Len(t, f.repo.DeleteByIDCalls(), 1)
	check.Equal(t, f.repo.DeleteByIDCalls()[0].ID, uint(7))
}

// 服务器记录自己的连接账号只删面板记录，不到引擎里删
func TestDatabaseUserDeleteKeepsConnectionAccount(t *testing.T) {
	f := newUserFixture()
	f.repo.FindFunc = func(id uint) (*biz.DatabaseUser, error) {
		server := &biz.DatabaseServer{ID: 1, Type: biz.DatabaseTypePostgresql, Username: "admin"}
		return &biz.DatabaseUser{ID: id, ServerID: 1, Username: "admin", Server: server}, nil
	}
	f.repo.DeleteByIDFunc = func(uint) error { return nil }

	must.NoError(t, f.usecase.Delete(t.Context(), 7))
	check.Len(t, f.manager.UserDropCalls(), 0)
	check.Len(t, f.repo.DeleteByIDCalls(), 1)
}

// 按名删除只删面板登记过的同名账号，逐条删除并汇总失败
func TestDatabaseUserDeleteByName(t *testing.T) {
	f := newUserFixture()
	records := map[uint]*biz.DatabaseUser{
		3: {ID: 3, ServerID: 1, Username: "site", Host: "localhost"},
		4: {ID: 4, ServerID: 1, Username: "site", Host: "%"},
	}
	f.repo.ListByNamesFunc = func(uint, []string) ([]*biz.DatabaseUser, error) { return lo.Values(records), nil }
	f.repo.FindFunc = func(id uint) (*biz.DatabaseUser, error) {
		user := *records[id]
		user.Server = &biz.DatabaseServer{ID: 1, Type: biz.DatabaseTypeMysql}
		return &user, nil
	}
	f.repo.DeleteByIDFunc = func(uint) error { return nil }
	f.manager.UserDropFunc = func(_ context.Context, user db.User) error {
		if user.Host == "localhost" {
			return errors.New("drop failed")
		}
		return nil
	}

	check.ErrorEqual(t, f.usecase.DeleteByName(t.Context(), 1, "site"), "drop failed")
	must.Len(t, f.repo.ListByNamesCalls(), 1)
	check.DeepEqual(t, f.repo.ListByNamesCalls()[0].Names, []string{"site"})
	check.Len(t, f.manager.UserDropCalls(), 2)
	must.Len(t, f.repo.DeleteByIDCalls(), 1)
	check.Equal(t, f.repo.DeleteByIDCalls()[0].ID, uint(4))

	// 面板没登记过的账号不动引擎：Manager 不会被调用，UserDrop 次数不变
	f.repo.ListByNamesFunc = func(uint, []string) ([]*biz.DatabaseUser, error) { return nil, nil }
	must.NoError(t, f.usecase.DeleteByName(t.Context(), 1, "ghost"))
	check.Len(t, f.manager.UserDropCalls(), 2)
}
