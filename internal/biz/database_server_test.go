package biz_test

import (
	"context"
	"errors"
	"log/slog"
	"testing"

	"github.com/leonelquinteros/gotext"
	"github.com/libtnb/assert/check"
	"github.com/libtnb/assert/must"

	"github.com/acepanel/panel/v3/internal/app"
	"github.com/acepanel/panel/v3/internal/biz"
	mocks "github.com/acepanel/panel/v3/internal/mocks/biz"
	"github.com/acepanel/panel/v3/internal/request"
	"github.com/acepanel/panel/v3/pkg/db"
)

func newDatabaseServerUsecase(repo *mocks.DatabaseServerRepo) *biz.DatabaseServerUsecase {
	return biz.NewDatabaseServerUsecase(gotext.NewLocale("", "en"), slog.New(slog.DiscardHandler), repo)
}

// asCli 模拟 CLI 进程
func asCli(t *testing.T) {
	t.Helper()
	app.IsCli = true
	t.Cleanup(func() { app.IsCli = false })
}

func TestDatabaseServerAddress(t *testing.T) {
	check.Equal(t, (&biz.DatabaseServer{Host: "127.0.0.1", Port: 3306}).Address(), "127.0.0.1:3306")
	check.Equal(t, (&biz.DatabaseServer{Host: "::1", Port: 6379}).Address(), "[::1]:6379")
	check.Equal(t, (&biz.DatabaseServer{Host: "[::1]", Port: 6379}).Address(), "[::1]:6379")
}

func TestDatabaseServerCreateReservedName(t *testing.T) {
	repo := &mocks.DatabaseServerRepo{
		CheckServerFunc: func(context.Context, *biz.DatabaseServer) error { return nil },
		CreateFunc:      func(*biz.DatabaseServer) error { return nil },
	}
	usecase := newDatabaseServerUsecase(repo)
	req := &request.DatabaseServerCreate{Name: "local_mysql", Type: "mysql", Host: "127.0.0.1", Port: 3306}

	check.ErrorEqual(t, usecase.Create(t.Context(), req), "the name is reserved by AcePanel")
	check.Len(t, repo.CheckServerCalls(), 0)

	asCli(t)
	must.NoError(t, usecase.Create(t.Context(), req))
	check.Len(t, repo.CreateCalls(), 1)
}

func TestDatabaseServerCreateCheckFailed(t *testing.T) {
	repo := &mocks.DatabaseServerRepo{
		CheckServerFunc: func(context.Context, *biz.DatabaseServer) error { return errors.New("connection refused") },
	}
	usecase := newDatabaseServerUsecase(repo)

	err := usecase.Create(t.Context(), &request.DatabaseServerCreate{Name: "remote", Type: "redis", Host: "10.0.0.1", Port: 6379})
	check.ErrorEqual(t, err, "check server connection failed: connection refused")
}

func TestDatabaseServerUpdate(t *testing.T) {
	reason := errors.New("WRONGPASS invalid username-password pair")
	repo := &mocks.DatabaseServerRepo{
		FindFunc: func(id uint) (*biz.DatabaseServer, error) {
			return &biz.DatabaseServer{ID: id, Name: "remote", Type: biz.DatabaseTypeRedis}, nil
		},
		CheckServerFunc: func(_ context.Context, server *biz.DatabaseServer) error {
			if server.Password == "wrong" {
				return reason
			}
			return nil
		},
		SaveFunc: func(*biz.DatabaseServer) error { return nil },
	}
	usecase := newDatabaseServerUsecase(repo)

	err := usecase.Update(t.Context(), &request.DatabaseServerUpdate{ID: 1, Host: "::1", Port: 6379, Password: "wrong"})
	check.ErrorIs(t, err, reason)
	check.Len(t, repo.SaveCalls(), 0)

	must.NoError(t, usecase.Update(t.Context(), &request.DatabaseServerUpdate{ID: 1, Host: "::1", Port: 6379, Password: "right"}))
	calls := repo.SaveCalls()
	must.Len(t, calls, 1)
	check.Equal(t, calls[0].Server.Name, "remote")
	check.Equal(t, calls[0].Server.Host, "::1")
}

func TestDatabaseServerTLS(t *testing.T) {
	var saved biz.DatabaseServer
	repo := &mocks.DatabaseServerRepo{
		CheckServerFunc: func(context.Context, *biz.DatabaseServer) error { return nil },
		CreateFunc:      func(server *biz.DatabaseServer) error { saved = *server; return nil },
		FindFunc:        func(uint) (*biz.DatabaseServer, error) { server := saved; return &server, nil },
		SaveFunc:        func(server *biz.DatabaseServer) error { saved = *server; return nil },
	}
	uc := newDatabaseServerUsecase(repo)
	ctx := t.Context()
	must.NoError(t, uc.Create(ctx, &request.DatabaseServerCreate{Name: "remote", Type: "postgresql", Host: "db.test", Port: 5432, TLS: true}))
	check.True(t, saved.TLS)

	// 老客户端未传开关时不能关闭已有的 TLS
	update := &request.DatabaseServerUpdate{ID: 1, Host: "db.test", Port: 5432}
	must.NoError(t, uc.Update(ctx, update))
	check.True(t, saved.TLS)
	check.Equal(t, saved.TLSMode(), db.TLSVerify)
	update.TLSSkipVerify = true
	must.NoError(t, uc.Update(ctx, update))
	check.Equal(t, saved.TLSMode(), db.TLSSkipVerify)
	update.TLS = new(false)
	must.NoError(t, uc.Update(ctx, update))
	check.Equal(t, saved.TLSMode(), db.TLSDisabled)
	check.Len(t, repo.CheckServerCalls(), 4)

	check.Error(t, uc.Create(ctx, &request.DatabaseServerCreate{Name: "file", Type: "sqlite", Host: "/tmp/db", TLS: true}))
	asCli(t)
	check.Error(t, uc.Create(ctx, &request.DatabaseServerCreate{Name: "local_mysql", Type: "mysql", Host: "localhost", TLS: true}))
	check.Len(t, repo.CheckServerCalls(), 4)
}

func TestDatabaseServerDeleteBuiltIn(t *testing.T) {
	repo := &mocks.DatabaseServerRepo{
		FindFunc: func(id uint) (*biz.DatabaseServer, error) {
			return &biz.DatabaseServer{ID: id, Name: "local_mysql", BuiltIn: true}, nil
		},
		DeleteFunc: func(uint) error { return nil },
	}
	usecase := newDatabaseServerUsecase(repo)

	check.Error(t, usecase.Delete(t.Context(), 1))
	check.Len(t, repo.DeleteCalls(), 0)

	asCli(t)
	must.NoError(t, usecase.Delete(t.Context(), 1))
	check.Len(t, repo.DeleteCalls(), 1)
}

func TestDatabaseServerSync(t *testing.T) {
	manager := &mocks.DatabaseManager{
		CloseFunc: func() {},
		UsersFunc: func(context.Context) ([]db.User, error) {
			return []db.User{{Name: "admin", Host: "localhost"}, {Name: "admin", Host: "%"}, {Name: "app", Host: "%"}, {Name: "app", Host: "localhost"}, {Name: "new", Host: "%"}}, nil
		},
	}
	repo := &mocks.DatabaseServerRepo{
		FindFunc: func(id uint) (*biz.DatabaseServer, error) {
			return &biz.DatabaseServer{ID: id, Name: "remote", Type: biz.DatabaseTypeMysql, Username: "admin"}, nil
		},
		ListUsersFunc: func(serverID uint) ([]*biz.DatabaseUser, error) {
			return []*biz.DatabaseUser{{ServerID: serverID, Username: "app", Host: "%"}}, nil
		},
		ManagerFunc: func(context.Context, *biz.DatabaseServer) (biz.DatabaseManager, error) {
			return manager, nil
		},
		CreateUserFunc: func(*biz.DatabaseUser) error { return nil },
	}

	must.NoError(t, newDatabaseServerUsecase(repo).Sync(t.Context(), 1))
	var created []db.User
	for _, call := range repo.CreateUserCalls() {
		check.Equal(t, call.User.ServerID, uint(1))
		created = append(created, db.User{Name: call.User.Username, Host: call.User.Host})
	}
	check.DeepEqual(t, created, []db.User{{Name: "app", Host: "localhost"}, {Name: "new", Host: "%"}})
}

func TestDatabaseServerStatus(t *testing.T) {
	repo := &mocks.DatabaseServerRepo{
		FindFunc: func(id uint) (*biz.DatabaseServer, error) {
			if id == 3 {
				return nil, errors.New("record not found")
			}
			return &biz.DatabaseServer{ID: id}, nil
		},
		CheckServerFunc: func(_ context.Context, server *biz.DatabaseServer) error {
			if server.ID == 2 {
				return errors.New("Authentication failed.")
			}
			return nil
		},
	}
	usecase := newDatabaseServerUsecase(repo)

	status, err := usecase.Status(t.Context(), 1)
	must.NoError(t, err)
	check.Equal(t, *status, biz.DatabaseServerStatus{Valid: true})

	status, err = usecase.Status(t.Context(), 2)
	must.NoError(t, err)
	check.Equal(t, *status, biz.DatabaseServerStatus{Error: "Authentication failed."})

	_, err = usecase.Status(t.Context(), 3)
	check.Error(t, err)
}
