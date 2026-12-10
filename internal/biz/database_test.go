package biz_test

import (
	"context"
	"errors"
	"log/slog"
	"sync/atomic"
	"testing"
	"time"

	"github.com/leonelquinteros/gotext"
	"github.com/libtnb/assert/must"

	"github.com/acepanel/panel/v3/internal/biz"
	mocks "github.com/acepanel/panel/v3/internal/mocks/biz"
)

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
