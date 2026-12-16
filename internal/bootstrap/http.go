package bootstrap

import (
	"bytes"
	"context"
	"crypto/tls"
	"fmt"
	"io"
	"io/fs"
	"log/slog"
	"mime"
	"net/http"
	"path/filepath"
	"strings"
	"time"

	"github.com/bddjr/hlfhr"
	"github.com/go-chi/chi/v5"
	"github.com/leonelquinteros/gotext"
	"github.com/libtnb/validator"
	"github.com/libtnb/validator/contrib/openapi"
	"github.com/molecule-man/go-brrr"

	"github.com/acepanel/panel/v3/internal/app"
	"github.com/acepanel/panel/v3/internal/middleware"
	"github.com/acepanel/panel/v3/internal/route"
	"github.com/acepanel/panel/v3/internal/service"
	"github.com/acepanel/panel/v3/pkg/apploader"
	"github.com/acepanel/panel/v3/pkg/config"
	"github.com/acepanel/panel/v3/pkg/embed"
	"github.com/acepanel/panel/v3/pkg/tlscert"
)

func NewRouter(
	loader *apploader.Loader,
	conf *config.Config,
	t *gotext.Locale,
	middlewares *middleware.Middlewares,
	v *validator.Validator,
	endpoints []route.Endpoints,
) (*chi.Mux, error) {
	mws := middlewares

	service.SetValidator(v)

	public := route.PublicPaths(endpoints)

	r := chi.NewRouter()
	r.Use(mws.Globals(t, public)...)

	route.HTTP(conf, endpoints, r)

	r.Route("/api/apps", func(r chi.Router) {
		loader.Register(r)
	})

	if conf.App.Debug {
		spec, err := route.SpecJSON(endpoints, "AcePanel", v)
		if err != nil {
			return nil, err
		}
		docs := openapi.DocsHTML("AcePanel", "/openapi.json")
		r.Get("/openapi.json", func(w http.ResponseWriter, _ *http.Request) {
			w.Header().Set("Content-Type", "application/json")
			_, _ = w.Write(spec)
		})
		r.Get("/docs", func(w http.ResponseWriter, _ *http.Request) {
			w.Header().Set("Content-Type", "text/html; charset=utf-8")
			_, _ = w.Write(docs)
		})
	}

	frontend, _ := fs.Sub(embed.PublicFS, "frontend")
	spa := newPrecompressedSPAHandler(http.FS(frontend))
	r.NotFound(func(w http.ResponseWriter, req *http.Request) {
		if strings.HasPrefix(req.URL.Path, "/api") {
			http.NotFound(w, req)
			return
		}
		spa.ServeHTTP(w, req)
	})

	return r, nil
}

func NewTLSReloader(conf *config.Config) (*tlscert.Reloader, error) {
	if !conf.HTTP.IsHTTPS() {
		return nil, nil
	}

	certFile := filepath.Join(app.Root, "panel/storage/cert.pem")
	keyFile := filepath.Join(app.Root, "panel/storage/cert.key")
	reloader, err := tlscert.NewReloader(certFile, keyFile, func() {
		apploader.SyncCerts(context.Background())
	})
	if err != nil {
		return nil, fmt.Errorf("failed to load certificate: %w", err)
	}
	return reloader, nil
}

func NewHttp(router *chi.Mux, conf *config.Config, reloader *tlscert.Reloader, log *slog.Logger) *hlfhr.Server {
	mux := router

	srv := hlfhr.New(&http.Server{
		Addr:              fmt.Sprintf(":%d", conf.HTTP.Port),
		Handler:           mux,
		MaxHeaderBytes:    4 << 20,
		ReadHeaderTimeout: 30 * time.Second,
		// TLS 握手失败等内部日志仅在调试级别输出
		ErrorLog: slog.NewLogLogger(log.Handler(), slog.LevelDebug),
	})
	srv.Listen80RedirectTo443 = true

	if conf.HTTP.IsHTTPS() && reloader != nil {
		srv.TLSConfig = &tls.Config{
			MinVersion:     tls.VersionTLS13,
			GetCertificate: reloader.GetCertificate,
		}
	}

	return srv
}

func newPrecompressedSPAHandler(fsys http.FileSystem) http.HandlerFunc {
	return func(w http.ResponseWriter, r *http.Request) {
		path := r.URL.Path
		acceptBr := strings.Contains(r.Header.Get("Accept-Encoding"), "br")

		if served := serveFileWithBr(w, r, fsys, path, acceptBr); served {
			return
		}

		serveFileWithBr(w, r, fsys, "/index.html", acceptBr)
	}
}

func serveFileWithBr(w http.ResponseWriter, r *http.Request, fsys http.FileSystem, path string, acceptBr bool) bool {
	name := filepath.Base(path)
	if f, err := fsys.Open(path + ".br"); err == nil {
		defer func(f http.File) { _ = f.Close() }(f)
		fi, err := f.Stat()
		if err != nil || fi.IsDir() {
			return false
		}

		ct := mime.TypeByExtension(filepath.Ext(path))
		if ct == "" {
			ct = "application/octet-stream"
		}
		w.Header().Set("Content-Type", ct)
		w.Header().Set("Vary", "Accept-Encoding")
		setCacheControl(w, path)

		if acceptBr {
			w.Header().Set("Content-Encoding", "br")
			http.ServeContent(w, r, name, fi.ModTime(), f)
		} else {
			// gzip 由中间件处理
			decoded, err := io.ReadAll(brrr.NewReader(f))
			if err != nil {
				return false
			}
			http.ServeContent(w, r, name, fi.ModTime(), bytes.NewReader(decoded))
		}
		return true
	}

	// 字体、图片等资源未预压缩
	f, err := fsys.Open(path)
	if err != nil {
		return false
	}
	defer func(f http.File) { _ = f.Close() }(f)
	fi, err := f.Stat()
	if err != nil || fi.IsDir() {
		return false
	}
	setCacheControl(w, path)
	http.ServeContent(w, r, name, fi.ModTime(), f)
	return true
}

// setCacheControl 带哈希的构建产物永久缓存
func setCacheControl(w http.ResponseWriter, path string) {
	switch {
	case strings.HasPrefix(path, "/assets/"):
		w.Header().Set("Cache-Control", "public, max-age=31536000, immutable")
	case path == "/index.html":
		w.Header().Set("Cache-Control", "no-cache")
	}
}
