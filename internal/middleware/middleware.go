package middleware

import (
	"log/slog"
	"net/http"
	"path/filepath"
	"time"

	chimiddleware "github.com/go-chi/chi/v5/middleware"
	"github.com/go-chi/httplog/v3"
	"github.com/leonelquinteros/gotext"
	"github.com/libtnb/logrotate"

	"github.com/acepanel/panel/v3/internal/app"
	"github.com/acepanel/panel/v3/internal/biz"
	"github.com/acepanel/panel/v3/pkg/config"
)

type Middlewares struct {
	conf        *config.Config
	log         *slog.Logger
	appRepo     biz.AppRepo
	summary     *biz.DailySummaryUsecase
	userSession biz.UserSessionRepo
	userToken   biz.UserTokenRepo
}

func NewMiddlewares(
	conf *config.Config,
	appRepo biz.AppRepo,
	dailySummaryUsecase *biz.DailySummaryUsecase,
	userSessionRepo biz.UserSessionRepo,
	userTokenRepo biz.UserTokenRepo,
) (*Middlewares, func() error, error) {
	w, err := logrotate.New(filepath.Join(app.Root, "panel/storage/logs/http.log"),
		logrotate.WithMaxSize(10*logrotate.MB),
		logrotate.WithMaxAge(30*logrotate.Day),
		logrotate.WithRotateAt("00:00"),
		logrotate.WithFileMode(0o600),
		logrotate.WithLocation(time.Local),
	)
	if err != nil {
		return nil, nil, err
	}

	return &Middlewares{
		conf:        conf,
		log:         slog.New(slog.NewJSONHandler(w, &slog.HandlerOptions{Level: slog.LevelInfo})),
		appRepo:     appRepo,
		summary:     dailySummaryUsecase,
		userSession: userSessionRepo,
		userToken:   userTokenRepo,
	}, w.Close, nil
}

// Globals 全局中间件，whitelist 为免登录路径
func (r *Middlewares) Globals(t *gotext.Locale, whitelist []string) []func(http.Handler) http.Handler {
	compressor := chimiddleware.NewCompressor(6)

	return []func(http.Handler) http.Handler{
		recoverer(t),
		httplog.RequestLogger(r.log, &httplog.Options{
			Level:             slog.LevelInfo,
			LogRequestHeaders: []string{"User-Agent"},
			Skip: func(req *http.Request, respStatus int) bool {
				return respStatus == 404 || respStatus == 405
			},
			LogRequestBody: func(req *http.Request) bool {
				return r.conf.App.Debug && req.Header.Get("X-Debug-Request") == "1"
			},
			LogResponseBody: func(req *http.Request) bool {
				return r.conf.App.Debug && req.Header.Get("X-Debug-Response") == "1"
			},
		}),
		compressor.Handler,
		status(t),
		crossOrigin(t),
		entrance(r.conf),
		mustLogin(t, r.conf, r.userSession, r.userToken, whitelist),
		operation(r.summary),
		mustInstall(t, r.appRepo),
	}
}
