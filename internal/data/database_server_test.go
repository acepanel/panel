package data

import (
	"net"
	"testing"

	"github.com/libtnb/assert/check"
	"github.com/libtnb/assert/must"

	"github.com/acepanel/panel/v3/internal/biz"
)

// 删除服务器连同它的用户记录，别的服务器原样保留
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

// 连不上时返回驱动给出的原因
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
	check.ErrorContains(t, err, "unsupported database type")
}
