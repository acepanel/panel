package biz_test

import (
	"context"
	"errors"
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

// 各服务器并发读取，结果仍按服务器顺序排列，连不上的服务器跳过
func TestDatabaseList(t *testing.T) {
	servers := []*biz.DatabaseServer{{ID: 1}, {ID: 2}, {ID: 3}}
	databases := map[uint][]*biz.Database{
		1: {{Name: "app", ServerID: 1}, {Name: "wp", Comment: "My Blog", ServerID: 1}},
		3: {{Name: "shop", ServerID: 3}},
	}
	var started atomic.Int64
	all := make(chan struct{})
	repo := &mocks.DatabaseRepo{
		DatabasesOfFunc: func(_ context.Context, server *biz.DatabaseServer) ([]*biz.Database, error) {
			if started.Add(1) == int64(len(servers)) {
				close(all)
			}
			// 逐台读取时等不到其余服务器开始读取
			select {
			case <-all:
			case <-time.After(time.Second):
				return nil, errors.New("timeout")
			}
			if server.ID == 2 {
				return nil, errors.New("connection refused")
			}
			return databases[server.ID], nil
		},
	}
	serverRepo := &mocks.DatabaseServerRepo{AllFunc: func(string) ([]*biz.DatabaseServer, error) { return servers, nil }}
	usecase := biz.NewDatabaseUsecase(nil, gotext.NewLocale("", "en"), slog.New(slog.DiscardHandler), repo, serverRepo)
	names := func(page, limit uint, keyword string) ([]string, int64) {
		items, total, err := usecase.List(t.Context(), page, limit, "", keyword)
		must.NoError(t, err)
		result := make([]string, len(items))
		for i, item := range items {
			result[i] = item.Name
		}
		return result, total
	}

	got, total := names(1, 10, "")
	must.DeepEqual(t, got, []string{"app", "wp", "shop"})
	must.Equal(t, total, int64(3))
	got, total = names(2, 2, "")
	must.DeepEqual(t, got, []string{"shop"})
	must.Equal(t, total, int64(3))
	got, total = names(1, 10, "BLOG")
	must.DeepEqual(t, got, []string{"wp"})
	must.Equal(t, total, int64(1))
	got, total = names(3, 10, "")
	must.DeepEqual(t, got, []string{})
	must.Equal(t, total, int64(3))
}

// 建库时授权已有的 MySQL 用户，按引擎里同名账号的每个 host 各授权一次
func TestDatabaseCreateGrantsEveryHostOfExistingMySQLUser(t *testing.T) {
	manager := &mocks.DatabaseManager{
		CloseFunc:          func() {},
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
	usecase := biz.NewDatabaseUsecase(nil, gotext.NewLocale("", "en"), slog.New(slog.DiscardHandler), &mocks.DatabaseRepo{}, serverRepo)

	must.NoError(t, usecase.Create(t.Context(), &request.DatabaseCreate{ServerID: 1, Name: "shop", Username: "app", Host: "127.0.0.1"}))
	calls := granter.GrantCalls()
	must.Len(t, calls, 2)
	check.Equal(t, calls[0].User, db.User{Name: "app", Host: "%"})
	check.Equal(t, calls[1].User, db.User{Name: "app", Host: "localhost"})
	check.Equal(t, calls[1].Database, "shop")

	err := usecase.Create(t.Context(), &request.DatabaseCreate{ServerID: 1, Name: "shop", Username: "ghost"})
	check.ErrorContains(t, err, "database user ghost does not exist")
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
	}
	for _, tc := range cases {
		manager := &mocks.DatabaseManager{
			CloseFunc:          func() {},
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
		usecase := biz.NewDatabaseUsecase(userUsecase, locale, log, &mocks.DatabaseRepo{}, serverRepo)

		must.NoError(t, usecase.Create(t.Context(), &request.DatabaseCreate{ServerID: 1, Name: "shop", CreateUser: true, Username: "app", Password: "p", Host: tc.host}))
		account := db.User{Name: "app", Host: tc.want}
		must.Len(t, manager.UserCreateCalls(), 1)
		check.Equal(t, manager.UserCreateCalls()[0].User, account)
		must.Len(t, granter.GrantCalls(), 1)
		check.Equal(t, granter.GrantCalls()[0].User, account)
	}
}
