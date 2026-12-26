package middleware

import (
	"context"
	"log/slog"
	"net/http"
	"net/http/httptest"
	"testing"
	"testing/synctest"
	"time"

	"github.com/leonelquinteros/gotext"
	"github.com/libtnb/assert/check"

	"github.com/acepanel/panel/v3/internal/biz"
	mocks "github.com/acepanel/panel/v3/internal/mocks/biz"
)

func TestOperation(t *testing.T) {
	tests := []struct {
		name   string
		method string
		path   string
		userID uint
		auth   string
		want   int
	}{
		{name: "用户操作", method: http.MethodPost, path: "/api/website", userID: 1, want: 1},
		{name: "只读请求", method: http.MethodGet, path: "/api/website", userID: 1},
		{name: "页面轮询", method: http.MethodPost, path: "/api/task/query", userID: 1},
		{name: "分块上传", method: http.MethodPost, path: "/api/file/chunk/upload", userID: 1},
		{name: "API 令牌", method: http.MethodPost, path: "/api/website", userID: 1, auth: "HMAC-SHA256 Credential=1"},
		{name: "未登录", method: http.MethodPost, path: "/api/user/login"},
	}

	for _, tt := range tests {
		t.Run(tt.name, func(t *testing.T) {
			synctest.Test(t, func(t *testing.T) {
				// 时钟从 UTC 2000-01-01 零点开始，拨到本地凌晨 3 点
				now := time.Now()
				time.Sleep(time.Date(now.Year(), now.Month(), now.Day()+1, 3, 0, 0, 0, time.Local).Sub(now))

				repo := &mocks.DailySummaryRepo{
					AddFunc: func([]*biz.DailySummary) error { return nil },
					SetFunc: func([]*biz.DailySummary) error { return nil },
				}
				summary := biz.NewDailySummaryUsecase(gotext.NewLocale("", "en"), slog.New(slog.DiscardHandler), repo, nil, nil, nil)
				handler := operation(summary)(http.HandlerFunc(func(http.ResponseWriter, *http.Request) {}))

				req := httptest.NewRequest(tt.method, tt.path, nil)
				if tt.auth != "" {
					req.Header.Set("Authorization", tt.auth)
				}
				if tt.userID != 0 {
					req = req.WithContext(context.WithValue(req.Context(), "user_id", tt.userID)) //nolint:staticcheck
				}
				handler.ServeHTTP(httptest.NewRecorder(), req)

				check.Len(t, repo.AddCalls(), tt.want)
				check.Len(t, repo.SetCalls(), tt.want)
			})
		})
	}
}
