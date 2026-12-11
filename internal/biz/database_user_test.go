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
