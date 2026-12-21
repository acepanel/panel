package easytier

import (
	"context"
	"log/slog"
	"net/http"

	"github.com/go-chi/chi/v5"
	"github.com/leonelquinteros/gotext"

	"github.com/acepanel/panel/v3/internal/app"
	"github.com/acepanel/panel/v3/internal/apps/common"
	"github.com/acepanel/panel/v3/internal/service"
	"github.com/acepanel/panel/v3/pkg/io"
	"github.com/acepanel/panel/v3/pkg/systemctl"
	"github.com/acepanel/panel/v3/pkg/types"
)

// serviceName 安装脚本以模板单元 easytier@.service 运行默认配置
const serviceName = "easytier@default"

type App struct {
	t   *gotext.Locale
	log *slog.Logger
}

func NewApp(t *gotext.Locale, log *slog.Logger) *App {
	return &App{
		t:   t,
		log: log,
	}
}

func (s *App) Route(r chi.Router) {
	r.Get("/config", s.GetConfig)
	r.Post("/config", s.UpdateConfig)
}

func (s *App) Status(ctx context.Context) string {
	ok, err := systemctl.Status(ctx, serviceName)
	// 查询失败（如 ctx 取消）时返回 n/a，避免误判为服务停止
	if err != nil {
		return types.AppStatusNA
	}
	return types.AggregateAppStatus(ok)
}

func (s *App) GetConfig(w http.ResponseWriter, r *http.Request) {
	if !io.Exists(s.confPath()) {
		service.Error(w, http.StatusUnprocessableEntity, s.t.Get("EasyTier configuration file not found"))
		return
	}
	common.ServeConfig(w, r, s.log, s.t, "easytier", s.confPath())
}

func (s *App) UpdateConfig(w http.ResponseWriter, r *http.Request) {
	if !io.Exists(s.confPath()) {
		service.Error(w, http.StatusUnprocessableEntity, s.t.Get("EasyTier configuration file not found"))
		return
	}
	common.SaveConfig(w, r, s.log, s.t, "easytier", s.confPath(), 0600, common.Restart(serviceName))
}

func (s *App) confPath() string {
	return app.Root + "/server/easytier/config/default.conf"
}
