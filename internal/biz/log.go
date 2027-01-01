package biz

import (
	"context"
	"log/slog"
	"math"
	"time"

	"github.com/leonelquinteros/gotext"
	"github.com/samber/lo"
)

const LogTypeApp = "app"

const (
	OperationTypePanel          = "panel"
	OperationTypeWebsite        = "website"
	OperationTypeDatabase       = "database"
	OperationTypeDatabaseUser   = "database_user"
	OperationTypeDatabaseServer = "database_server"
	OperationTypeProject        = "project"
	OperationTypeCert           = "cert"
	OperationTypeFile           = "file"
	OperationTypeApp            = "app"
	OperationTypeCron           = "cron"
	OperationTypeBackup         = "backup"
	OperationTypeContainer      = "container"
	OperationTypeFirewall       = "firewall"
	OperationTypeSafe           = "safe"
	OperationTypeSSH            = "ssh"
	OperationTypeSetting        = "setting"
	OperationTypeMonitor        = "monitor"
	OperationTypeWebhook        = "webhook"
	OperationTypeUser           = "user"
	OperationTypeEnvironment    = "environment"
	OperationTypeToolbox        = "toolbox"
	OperationTypeSystem         = "system"
)

type LogEntry struct {
	Time         time.Time      `json:"time"`
	Level        string         `json:"level"`
	Msg          string         `json:"msg"`
	Type         string         `json:"type,omitempty"`
	OperatorID   uint           `json:"operator_id,omitempty"`
	OperatorName string         `json:"operator_name,omitempty"`
	Extra        map[string]any `json:"extra,omitempty"`
}

type LogRepo interface {
	// List 查询日志，空 date 为当天
	List(logType string, limit int, date, level, keyword string) ([]LogEntry, error)
	ListDates(logType string) ([]string, error)
	// Clean 清理指定日期及之前的日志
	Clean(logType string, date string) error
}

type LogUsecase struct {
	repo LogRepo
	t    *gotext.Locale
	log  *slog.Logger
}

func NewLogUsecase(t *gotext.Locale, log *slog.Logger, repo LogRepo) *LogUsecase {
	return &LogUsecase{repo: repo, t: t, log: log}
}

func (uc *LogUsecase) List(logType string, limit int, date, level, keyword string) ([]LogEntry, error) {
	return uc.repo.List(logType, limit, date, level, keyword)
}

// ListAll 不限条数查询日志，空 entryType 为全部类型
func (uc *LogUsecase) ListAll(logType, entryType, date, level, keyword string) ([]LogEntry, error) {
	entries, err := uc.repo.List(logType, math.MaxInt, date, level, keyword)
	if err != nil || entryType == "" {
		return entries, err
	}

	return lo.Filter(entries, func(entry LogEntry, _ int) bool {
		return entry.Type == entryType
	}), nil
}

func (uc *LogUsecase) ListDates(logType string) ([]string, error) {
	return uc.repo.ListDates(logType)
}

func (uc *LogUsecase) Clean(ctx context.Context, logType, date string) error {
	if err := uc.repo.Clean(logType, date); err != nil {
		return err
	}

	uc.log.Warn(uc.t.Get("logs cleaned"), slog.String("type", OperationTypePanel), slog.Uint64("operator_id", OperatorID(ctx)), slog.String("log_type", logType), slog.String("date", date))

	return nil
}
