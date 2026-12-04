package biz_test

import (
	"context"
	"log/slog"
	"testing"

	"github.com/leonelquinteros/gotext"
	"github.com/libtnb/assert/check"
	"github.com/libtnb/assert/must"

	"github.com/acepanel/panel/v3/internal/biz"
	mocks "github.com/acepanel/panel/v3/internal/mocks/biz"
	"github.com/acepanel/panel/v3/internal/request"
	"github.com/acepanel/panel/v3/pkg/types"
)

func TestCronCreatePathBackupNames(t *testing.T) {
	req := &request.CronCreate{
		Name:    "backup",
		Type:    "backup",
		SubType: "path",
		Time:    "0 2 * * *",
		Targets: []string{"/opt/blog/data", "/opt/shop/data"},
		Keep:    3,
	}

	// 多个目录得到同一个备份名称时拒绝创建：repo 没有桩，被调到就会 panic
	usecase := biz.NewCronUsecase(&mocks.CronRepo{}, gotext.NewLocale("", "en"), slog.New(slog.DiscardHandler))
	check.ErrorContains(t, usecase.Create(t.Context(), req), "backup name data")

	var created *biz.Cron
	usecase = biz.NewCronUsecase(&mocks.CronRepo{
		GenerateScriptFunc: func(string, types.CronConfig, string) string { return "" },
		WriteNewScriptFunc: func(context.Context, string) (string, string, error) { return "a.sh", "a.log", nil },
		CreateFunc: func(cron *biz.Cron) error {
			created = cron
			return nil
		},
		AddToSystemFunc: func(context.Context, *biz.Cron) error { return nil },
	}, gotext.NewLocale("", "en"), slog.New(slog.DiscardHandler))
	req.BackupName = "{parent}_{name}"
	must.NoError(t, usecase.Create(t.Context(), req))
	check.Equal(t, created.Config.BackupName, req.BackupName)
}
