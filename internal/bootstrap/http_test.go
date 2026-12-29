package bootstrap

import (
	"crypto/tls"
	"log/slog"
	"net/http"
	"net/http/httptest"
	"testing"
	"testing/fstest"

	"github.com/go-chi/chi/v5"
	"github.com/leonelquinteros/gotext"
	"github.com/libtnb/assert/check"

	"github.com/acepanel/panel/v3/pkg/config"
	"github.com/acepanel/panel/v3/pkg/tlscert"
)

func TestPanelHTTPS(t *testing.T) {
	conf := &config.Config{HTTP: config.HTTPConfig{Port: 8888}}
	srv := NewHttp(chi.NewRouter(), conf, &tlscert.Reloader{}, slog.New(slog.DiscardHandler), gotext.NewLocale("", "en"))
	check.False(t, srv.Listen80RedirectTo443)
	check.Equal(t, srv.TLSConfig.MinVersion, uint16(tls.VersionTLS13))

	for _, tt := range []struct {
		method, host, header, location string
	}{
		{"GET", "panel.test:8888", "", "https://panel.test:8888/entry?q=%2F"},
		{"HEAD", "[::1]:8888", "", "https://[::1]:8888/entry?q=%2F"},
		{"POST", "panel.test:8888", "", ""},
		{"GET", "panel.test:8888", "Authorization", ""},
		{"GET", "panel.test:8888", "Upgrade", ""},
		{"GET", "bad@panel.test:8888", "", ""},
		{"GET", "panel.test:8443", "", ""},
	} {
		req := httptest.NewRequest(tt.method, "/entry?q=%2F", nil)
		req.Host = tt.host
		if tt.header != "" {
			req.Header.Set(tt.header, "test")
		}
		w := httptest.NewRecorder()
		srv.HlfhrHandler.ServeHTTP(w, req)
		check.Equal(t, w.Header().Get("Location"), tt.location)
		if tt.location == "" {
			check.Equal(t, w.Code, http.StatusBadRequest)
		} else {
			check.Equal(t, w.Code, http.StatusTemporaryRedirect)
		}
	}
}

func TestSPAHandlerCacheControl(t *testing.T) {
	const immutable = "public, max-age=31536000, immutable"

	handler := newPrecompressedSPAHandler(http.FS(fstest.MapFS{
		"index.html.br":               {Data: []byte("index")},
		"assets/index-Bk19xnH-.js.br": {Data: []byte("js")},
		"assets/font-DF1abBS2.woff2":  {Data: []byte("font")},
		"favicon.ico":                 {Data: []byte("icon")},
	}))

	tests := []struct {
		name string
		path string
		want string
	}{
		{name: "带哈希的压缩产物", path: "/assets/index-Bk19xnH-.js", want: immutable},
		{name: "带哈希的未压缩产物", path: "/assets/font-DF1abBS2.woff2", want: immutable},
		{name: "入口页", path: "/", want: "no-cache"},
		{name: "前端路由回落入口页", path: "/website/list", want: "no-cache"},
		{name: "已不存在的旧产物回落入口页", path: "/assets/index-OLDHASH0.js", want: "no-cache"},
		{name: "其他静态文件", path: "/favicon.ico"},
	}

	for _, tt := range tests {
		t.Run(tt.name, func(t *testing.T) {
			req := httptest.NewRequest(http.MethodGet, tt.path, nil)
			req.Header.Set("Accept-Encoding", "br")
			rec := httptest.NewRecorder()
			handler.ServeHTTP(rec, req)

			check.Equal(t, rec.Code, http.StatusOK)
			check.Equal(t, rec.Header().Get("Cache-Control"), tt.want)
		})
	}
}
