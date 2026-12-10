package service

import (
	"context"
	"log/slog"
	"net/http"
	"strconv"
	"time"

	"github.com/leonelquinteros/gotext"

	"github.com/acepanel/panel/v3/internal/biz"
	"github.com/acepanel/panel/v3/internal/request"
	"github.com/acepanel/panel/v3/pkg/systemctl"
)

type SystemctlService struct {
	t           *gotext.Locale
	log         *slog.Logger
	settingRepo *biz.SettingUsecase
}

func NewSystemctlService(settingUsecase *biz.SettingUsecase, t *gotext.Locale, log *slog.Logger) *SystemctlService {
	return &SystemctlService{
		t:           t,
		log:         log,
		settingRepo: settingUsecase,
	}
}

func (s *SystemctlService) Units(w http.ResponseWriter, r *http.Request) {
	units, err := systemctl.ListUnits(r.Context())
	if err != nil {
		Error(w, http.StatusInternalServerError, s.t.Get("failed to list system units: %v", err))
		return
	}

	Success(w, units)
}

func (s *SystemctlService) Status(w http.ResponseWriter, r *http.Request) {
	req, err := Bind[request.SystemctlService](r)
	if err != nil {
		Error(w, http.StatusUnprocessableEntity, "%v", err)
		return
	}

	status, err := systemctl.Status(r.Context(), req.Service)
	if err != nil {
		Error(w, http.StatusInternalServerError, s.t.Get("failed to get %s service running status: %v", req.Service, err))
		return
	}

	Success(w, status)
}

func (s *SystemctlService) IsEnabled(w http.ResponseWriter, r *http.Request) {
	req, err := Bind[request.SystemctlService](r)
	if err != nil {
		Error(w, http.StatusUnprocessableEntity, "%v", err)
		return
	}

	enabled, err := systemctl.IsEnabled(r.Context(), req.Service)
	if err != nil {
		Error(w, http.StatusInternalServerError, s.t.Get("failed to get %s service enable status: %v", req.Service, err))
		return
	}

	Success(w, enabled)
}

func (s *SystemctlService) Enable(w http.ResponseWriter, r *http.Request) {
	s.operate(w, r, systemctl.Enable, s.t.Get("service enabled"), func(service string, err error) string {
		return s.t.Get("failed to enable %s service: %v", service, err)
	})
}

func (s *SystemctlService) Disable(w http.ResponseWriter, r *http.Request) {
	s.operate(w, r, systemctl.Disable, s.t.Get("service disabled"), func(service string, err error) string {
		return s.t.Get("failed to disable %s service: %v", service, err)
	})
}

func (s *SystemctlService) Restart(w http.ResponseWriter, r *http.Request) {
	s.operate(w, r, systemctl.Restart, s.t.Get("service restarted"), func(service string, err error) string {
		return s.t.Get("failed to restart %s service: %v", service, err)
	})
}

func (s *SystemctlService) Reload(w http.ResponseWriter, r *http.Request) {
	s.operate(w, r, systemctl.Reload, s.t.Get("service reloaded"), func(service string, err error) string {
		return s.t.Get("failed to reload %s service: %v", service, err)
	})
}

func (s *SystemctlService) Start(w http.ResponseWriter, r *http.Request) {
	s.operate(w, r, systemctl.Start, s.t.Get("service started"), func(service string, err error) string {
		return s.t.Get("failed to start %s service: %v", service, err)
	})
}

func (s *SystemctlService) Stop(w http.ResponseWriter, r *http.Request) {
	s.operate(w, r, systemctl.Stop, s.t.Get("service stopped"), func(service string, err error) string {
		return s.t.Get("failed to stop %s service: %v", service, err)
	})
}

// operate 对服务执行 action，失败时返回 failed 生成的提示，成功后记录 done
func (s *SystemctlService) operate(w http.ResponseWriter, r *http.Request, action func(context.Context, string) error, done string, failed func(service string, err error) string) {
	req, err := Bind[request.SystemctlService](r)
	if err != nil {
		Error(w, http.StatusUnprocessableEntity, "%v", err)
		return
	}

	if err = action(r.Context(), req.Service); err != nil {
		Error(w, http.StatusInternalServerError, failed(req.Service, err))
		return
	}

	s.log.Info(done, slog.String("type", biz.OperationTypeSystem), slog.Uint64("operator_id", biz.OperatorID(r.Context())), slog.String("service", req.Service))
	Success(w, nil)
}

// ClearLog 清空服务的运行日志。journald 的日志不按服务分开存，删不掉单个服务的：--rotate 与 --vacuum-time
// 带上 -u 清的也是整机的（252 上实测过）。所以只记下清空的时刻，读日志时不再返回早于它的
func (s *SystemctlService) ClearLog(w http.ResponseWriter, r *http.Request) {
	req, err := Bind[request.SystemctlService](r)
	if err != nil {
		Error(w, http.StatusUnprocessableEntity, "%v", err)
		return
	}

	key := biz.SettingKeyServiceLogCleared + ":" + biz.SettingKey(req.Service)
	if err = s.settingRepo.Set(key, strconv.FormatInt(time.Now().UnixMicro(), 10)); err != nil {
		Error(w, http.StatusInternalServerError, s.t.Get("failed to clear log for %s service: %v", req.Service, err))
		return
	}

	s.log.Warn(s.t.Get("service log cleared"), slog.String("type", biz.OperationTypeSystem), slog.Uint64("operator_id", biz.OperatorID(r.Context())), slog.String("service", req.Service))
	Success(w, nil)
}
