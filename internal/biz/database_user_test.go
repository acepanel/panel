package biz_test

import (
	"context"
	"log/slog"
	"testing"

	"github.com/leonelquinteros/gotext"
	"github.com/libtnb/assert/check"
	"github.com/libtnb/assert/must"

	"github.com/acepanel/panel/v3/internal/biz"
	mocks "github.com/acepanel/panel/v3/internal/mocks/biz"
	"github.com/acepanel/panel/v3/internal/request"
	"github.com/acepanel/panel/v3/pkg/db"
)

// 改备注只读写面板记录，不连数据库：Get 与 Manager 没有桩，被调到就会 panic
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
