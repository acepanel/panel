package job

import (
	"context"
	"log/slog"
	"time"

	"github.com/leonelquinteros/gotext"
	"github.com/spf13/cast"

	"github.com/acepanel/panel/v3/internal/biz"
	"github.com/acepanel/panel/v3/pkg/tools"
)

type Monitoring struct {
	log         *slog.Logger
	monitorRepo *biz.MonitorUsecase
	settingRepo *biz.SettingUsecase
	t           *gotext.Locale
	lastRun     time.Time
	cleanedAt   time.Time
}

func NewMonitoring(
	monitorUsecase *biz.MonitorUsecase,
	settingUsecase *biz.SettingUsecase,
	t *gotext.Locale,
	log *slog.Logger,
) Job {
	return Job{
		Spec: "* * * * *",
		Task: &Monitoring{
			log:         log,
			monitorRepo: monitorUsecase,
			settingRepo: settingUsecase,
			t:           t,
		},
	}
}

func (r *Monitoring) Run(_ context.Context) error {
	monitor, err := r.settingRepo.Get(biz.SettingKeyMonitor)
	if err != nil || !cast.ToBool(monitor) {
		return nil //nolint:nilerr
	}

	interval, _ := r.settingRepo.GetInt(biz.SettingKeyMonitorInterval, 1)
	if interval < 1 {
		interval = 1
	}
	if !r.lastRun.IsZero() && time.Since(r.lastRun) < time.Duration(interval)*time.Minute-30*time.Second {
		return nil
	}
	r.lastRun = time.Now()

	info := tools.CurrentInfo(nil, nil)
	info.TopProcesses = tools.CollectTopProcesses(true)

	// 去除部分数据以减少存储
	info.Disk = nil
	info.Cpus = nil

	if err = r.monitorRepo.Create(&biz.Monitor{Info: info}); err != nil {
		r.log.Warn(r.t.Get("failed to create monitor record"), slog.String("type", biz.OperationTypeMonitor), slog.Uint64("operator_id", 0), slog.Any("err", err))
		return nil
	}

	// 数据按天过期，清理最多每 6 小时一次
	if time.Since(r.cleanedAt) < 6*time.Hour {
		return nil
	}
	r.cleanedAt = time.Now()

	dayStr, err := r.settingRepo.Get(biz.SettingKeyMonitorDays)
	if err != nil {
		return nil //nolint:nilerr
	}
	day := cast.ToInt(dayStr)
	if day <= 0 {
		return nil
	}
	if err = r.monitorRepo.ClearBefore(time.Now().AddDate(0, 0, -day)); err != nil {
		r.log.Warn(r.t.Get("failed to delete monitor record"), slog.String("type", biz.OperationTypeMonitor), slog.Uint64("operator_id", 0), slog.Any("err", err))
		return nil
	}
	return nil
}
