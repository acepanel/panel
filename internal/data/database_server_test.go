package data

import (
	"errors"
	"io/fs"
	"net"
	"os"
	"path/filepath"
	"testing"

	"github.com/libtnb/assert/check"
	"github.com/libtnb/assert/must"

	"github.com/acepanel/panel/v3/internal/biz"
)

func TestDatabaseServerTLSRoundTrip(t *testing.T) {
	repo := &databaseServerRepo{db: newDatabaseDBForTest(t)}
	server := &biz.DatabaseServer{Name: "remote", Host: "db.test", Type: biz.DatabaseTypeRedis, TLS: true}
	must.NoError(t, repo.Create(server))
	saved, err := repo.Find(server.ID)
	must.NoError(t, err)
	check.True(t, saved.TLS)
	check.Equal(t, saved.Host, "db.test")
	saved.TLS = false
	must.NoError(t, repo.Save(saved))
	updated, err := repo.Find(server.ID)
	must.NoError(t, err)
	check.False(t, updated.TLS)
}

func TestDatabaseServerDelete(t *testing.T) {
	db := newDatabaseDBForTest(t)
	must.NoError(t, db.Create(&biz.DatabaseServer{Name: "remote", Type: biz.DatabaseTypeRedis}).Error)
	must.NoError(t, db.Create(&biz.DatabaseUser{ServerID: 1, Username: "a"}).Error)
	must.NoError(t, db.Create(&biz.DatabaseUser{ServerID: 2, Username: "b"}).Error)
	repo := &databaseServerRepo{db: db}

	must.NoError(t, repo.Delete(1))

	servers, total, err := repo.List(1, 10)
	must.NoError(t, err)
	check.Equal(t, total, int64(1))
	must.Len(t, servers, 1)
	check.Equal(t, servers[0].Name, "remote")
	users, err := repo.ListUsers(1)
	must.NoError(t, err)
	check.Len(t, users, 0)
	users, err = repo.ListUsers(2)
	must.NoError(t, err)
	check.Len(t, users, 1)
}

func TestDatabaseServerCheckServer(t *testing.T) {
	ln, err := net.Listen("tcp", "127.0.0.1:0")
	must.NoError(t, err)
	addr, ok := ln.Addr().(*net.TCPAddr)
	must.True(t, ok)
	must.NoError(t, ln.Close())
	repo := &databaseServerRepo{}

	err = repo.CheckServer(t.Context(), &biz.DatabaseServer{Type: biz.DatabaseTypeRedis, Host: "127.0.0.1", Port: uint(addr.Port)})
	check.ErrorContains(t, err, "connection refused")

	err = repo.CheckServer(t.Context(), &biz.DatabaseServer{Type: "unknown"})
	check.ErrorIs(t, err, errors.ErrUnsupported)
}

func TestDatabaseServerCheckSQLite(t *testing.T) {
	dir := t.TempDir()
	file := filepath.Join(dir, "app.db")
	must.NoError(t, os.WriteFile(file, nil, 0600))
	repo := &databaseServerRepo{}

	must.NoError(t, repo.CheckServer(t.Context(), &biz.DatabaseServer{Type: biz.DatabaseTypeSQLite, Host: file}))

	missing := filepath.Join(dir, "missing.db")
	err := repo.CheckServer(t.Context(), &biz.DatabaseServer{Type: biz.DatabaseTypeSQLite, Host: missing})
	check.ErrorIs(t, err, fs.ErrNotExist)
	_, err = os.Stat(missing)
	check.ErrorIs(t, err, fs.ErrNotExist)

	err = repo.CheckServer(t.Context(), &biz.DatabaseServer{Type: biz.DatabaseTypeSQLite, Host: dir})
	check.ErrorContains(t, err, "is not a regular file")
}
