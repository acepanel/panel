package middleware

import (
	"cmp"
	"net/http"
	"net/http/httptest"
	"testing"

	"github.com/leonelquinteros/gotext"
	"github.com/libtnb/assert/check"
)

func TestCrossOrigin(t *testing.T) {
	handler := crossOrigin(gotext.NewLocale("", "en"))(http.HandlerFunc(func(w http.ResponseWriter, _ *http.Request) {
		w.WriteHeader(http.StatusNoContent)
	}))

	tests := []struct {
		name    string
		method  string
		path    string
		headers map[string]string
		want    int
	}{
		{name: "面板页面自己发的写请求", method: http.MethodPost, headers: map[string]string{"Sec-Fetch-Site": "same-origin"}, want: http.StatusNoContent},
		{name: "同主机其它端口的页面", method: http.MethodPost, headers: map[string]string{"Sec-Fetch-Site": "same-site"}, want: http.StatusForbidden},
		{name: "其它站点的页面", method: http.MethodDelete, headers: map[string]string{"Sec-Fetch-Site": "cross-site"}, want: http.StatusForbidden},
		// 明文 HTTP 下浏览器不发 Sec-Fetch-Site，退回比对 Origin 与 Host
		{name: "明文访问时同源", method: http.MethodPost, headers: map[string]string{"Origin": "http://panel.test:8888"}, want: http.StatusNoContent},
		{name: "明文访问时其它端口", method: http.MethodPost, headers: map[string]string{"Origin": "http://panel.test:888"}, want: http.StatusForbidden},
		// 接口令牌、迁移对端这类非浏览器客户端两个头都不带
		{name: "非浏览器客户端", method: http.MethodPost, want: http.StatusNoContent},
		{name: "读请求不拦", method: http.MethodGet, headers: map[string]string{"Sec-Fetch-Site": "cross-site"}, want: http.StatusNoContent},
		{name: "Webhook 允许任何来源触发", method: http.MethodPost, path: "/webhook/key", headers: map[string]string{"Sec-Fetch-Site": "cross-site"}, want: http.StatusNoContent},
	}
	for _, tt := range tests {
		t.Run(tt.name, func(t *testing.T) {
			r := httptest.NewRequest(tt.method, "http://panel.test:8888"+cmp.Or(tt.path, "/api/cron"), nil)
			for key, value := range tt.headers {
				r.Header.Set(key, value)
			}
			w := httptest.NewRecorder()
			handler.ServeHTTP(w, r)
			check.Equal(t, w.Code, tt.want)
		})
	}
}
