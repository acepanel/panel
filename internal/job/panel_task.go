package job

import (
	"context"
	"errors"
	"log/slog"
	"math/rand/v2"
	"os"
	"path/filepath"
	"runtime"
	"runtime/debug"
	"time"

	"github.com/leonelquinteros/gotext"
	"gorm.io/gorm"

	"github.com/acepanel/panel/v3/internal/app"
	"github.com/acepanel/panel/v3/internal/biz"
	"github.com/acepanel/panel/v3/pkg/tools"
)

// PanelTask 面板每日任务
type PanelTask struct {
	db          *gorm.DB
	log         *slog.Logger
	backupRepo  *biz.BackupUsecase
	cacheRepo   *biz.CacheUsecase
	taskRepo    *biz.TaskUsecase
	settingRepo *biz.SettingUsecase
	monitorRepo *biz.MonitorUsecase
	scanRepo    *biz.ScanEventUsecase
	statRepo    *biz.WebsiteStatUsecase
	tamperRepo  *biz.TamperUsecase
	t           *gotext.Locale
}

func NewPanelTask(
	backupUsecase *biz.BackupUsecase,
	cacheUsecase *biz.CacheUsecase,
	monitorUsecase *biz.MonitorUsecase,
	scanEventUsecase *biz.ScanEventUsecase,
	settingUsecase *biz.SettingUsecase,
	tamperUsecase *biz.TamperUsecase,
	taskUsecase *biz.TaskUsecase,
	websiteStatUsecase *biz.WebsiteStatUsecase,
	db *gorm.DB,
	t *gotext.Locale,
	log *slog.Logger,
) Job {
	return Job{
		Spec: "0 2 * * *",
		Task: &PanelTask{
			db:          db,
			log:         log,
			backupRepo:  backupUsecase,
			cacheRepo:   cacheUsecase,
			taskRepo:    taskUsecase,
			settingRepo: settingUsecase,
			monitorRepo: monitorUsecase,
			scanRepo:    scanEventUsecase,
			statRepo:    websiteStatUsecase,
			tamperRepo:  tamperUsecase,
			t:           t,
		},
	}
}

func (r *PanelTask) Run(ctx context.Context) error {
	r.vacuum()
	r.backup(ctx)

	if offline, err := r.settingRepo.GetBool(biz.SettingKeyOfflineMode); err == nil && !offline {
		r.updateIPDB(ctx)
		r.updateCaches()
		if autoUpdate, err := r.settingRepo.GetBool(biz.SettingKeyAutoUpdate); err == nil && autoUpdate {
			r.updatePanel(ctx)
		}
	}

	runtime.GC()
	debug.FreeOSMemory()

	return nil
}

// vacuum 整理主数据库和辅助数据库
func (r *PanelTask) vacuum() {
	// healthKeyPanelDB 主数据库的健康问题 key
	const healthKeyPanelDB = "database:panel"

	// 失败只上报，磁盘满时用户仍需进入面板清理
	checkpointErr := r.db.Exec("PRAGMA wal_checkpoint(TRUNCATE)").Error
	vacuumErr := r.db.Exec("VACUUM").Error
	// VACUUM 写入 WAL，需再次 checkpoint
	checkpointErr = errors.Join(checkpointErr, r.db.Exec("PRAGMA wal_checkpoint(TRUNCATE)").Error)
	if checkpointErr != nil {
		r.log.Warn(r.t.Get("failed to wal checkpoint database"), slog.String("type", biz.OperationTypePanel), slog.Uint64("operator_id", 0), slog.Any("err", checkpointErr))
	}
	if vacuumErr != nil {
		r.log.Warn(r.t.Get("failed to vacuum database"), slog.String("type", biz.OperationTypePanel), slog.Uint64("operator_id", 0), slog.Any("err", vacuumErr))
	}
	if err := errors.Join(checkpointErr, vacuumErr); err != nil {
		app.Health.Report(healthKeyPanelDB, app.HealthLevelError, err.Error())
	} else {
		app.Health.Clear(healthKeyPanelDB)
	}

	if err := r.scanRepo.VacuumDB(); err != nil {
		r.log.Warn(r.t.Get("failed to vacuum scan event database"), slog.String("type", biz.OperationTypePanel), slog.Uint64("operator_id", 0), slog.Any("err", err))
	}
	if err := r.statRepo.VacuumDB(); err != nil {
		r.log.Warn(r.t.Get("failed to vacuum website stat database"), slog.String("type", biz.OperationTypePanel), slog.Uint64("operator_id", 0), slog.Any("err", err))
	}
	if err := r.tamperRepo.VacuumDB(); err != nil {
		r.log.Warn(r.t.Get("failed to vacuum tamper database"), slog.String("type", biz.OperationTypePanel), slog.Uint64("operator_id", 0), slog.Any("err", err))
	}
	if err := r.monitorRepo.VacuumDB(); err != nil {
		r.log.Warn(r.t.Get("failed to vacuum monitor database"), slog.String("type", biz.OperationTypePanel), slog.Uint64("operator_id", 0), slog.Any("err", err))
	}
}

// backup 备份面板并清理过期备份
func (r *PanelTask) backup(ctx context.Context) {
	if err := r.backupRepo.CreatePanel(ctx); err != nil {
		r.log.Warn(r.t.Get("failed to backup panel"), slog.String("type", biz.OperationTypePanel), slog.Uint64("operator_id", 0), slog.Any("err", err))
	}
	if err := r.backupRepo.ClearExpired(r.backupRepo.GetDefaultPath(biz.BackupTypePanel), "panel", 10); err != nil {
		r.log.Warn(r.t.Get("failed to clear backup"), slog.String("type", biz.OperationTypePanel), slog.Uint64("operator_id", 0), slog.Any("err", err))
	}
}

// updateIPDB 更新 IPDB 订阅文件
func (r *PanelTask) updateIPDB(ctx context.Context) {
	// 文件已存在时每周五更新，不存在则立即下载
	destPath := filepath.Join(app.Root, "panel/storage/geo.ipdb")
	if _, err := os.Stat(destPath); err == nil && time.Now().Weekday() != time.Friday {
		return
	}

	ipdbType, _ := r.settingRepo.Get(biz.SettingKeyIPDBType)
	if ipdbType != "subscribe" {
		return
	}
	ipdbURL, _ := r.settingRepo.Get(biz.SettingKeyIPDBURL)
	if ipdbURL == "" {
		return
	}

	ctx, cancel := context.WithTimeout(ctx, 10*time.Minute)
	defer cancel()
	if err := tools.DownloadFile(ctx, ipdbURL, destPath); err != nil {
		r.log.Warn(r.t.Get("failed to download ipdb"), slog.String("url", ipdbURL), slog.Any("err", err))
		return
	}

	r.log.Info(r.t.Get("ipdb updated"), slog.String("url", ipdbURL), slog.String("path", destPath))
}

// updateCaches 错峰同步云端数据
func (r *PanelTask) updateCaches() {
	failed := map[biz.CacheKey]string{
		biz.CacheKeyCategories:  r.t.Get("failed to update categories cache"),
		biz.CacheKeyApps:        r.t.Get("failed to update apps cache"),
		biz.CacheKeyEnvironment: r.t.Get("failed to update environment cache"),
		biz.CacheKeyTemplates:   r.t.Get("failed to update template cache"),
	}

	for _, update := range r.cacheRepo.Updates() {
		time.AfterFunc(time.Duration(rand.IntN(300))*time.Second, func() { //nolint:gosec
			if err := update.Run(); err != nil {
				r.log.Warn(failed[update.Key], slog.String("type", biz.OperationTypePanel), slog.Uint64("operator_id", 0), slog.Any("err", err))
			}
		})
	}
}

func (r *PanelTask) updatePanel(ctx context.Context) {
	// 更新与重启不随面板退出而取消
	ctx = context.WithoutCancel(ctx)

	// 延后 360 秒，在缓存更新之后执行
	time.AfterFunc(time.Duration(rand.IntN(300))*time.Second+360*time.Second, func() { //nolint:gosec
		// 执行前再检查，重启会中断运行中的后台任务
		if r.taskRepo.HasRunningTask() {
			return
		}
		release, err := r.backupRepo.LatestPanel()
		if err != nil || release.URL == "" {
			return
		}
		if newer, err := release.Newer(); err != nil || !newer {
			return
		}
		if err = r.backupRepo.UpdatePanel(ctx, release, func(progress biz.UpdateProgress) {
			if progress.Percent == 0 {
				r.log.Debug(r.t.Get("panel updating"), slog.String("type", biz.OperationTypePanel), slog.String("progress", progress.Message))
			}
		}); err != nil {
			r.log.Warn(r.t.Get("failed to update panel"), slog.String("type", biz.OperationTypePanel), slog.Uint64("operator_id", 0), slog.Any("err", err))
			return
		}
		tools.RestartPanel(ctx)
	})
}
