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
		Keep:    3,
	}

	usecase := biz.NewCronUsecase(&mocks.CronRepo{}, gotext.NewLocale("", "en"), slog.New(slog.DiscardHandler))
	req.Targets = []string{"/data"}
	req.BackupName = "{parent}"
	check.ErrorContains(t, usecase.Create(t.Context(), req), "must not be empty")
	req.Targets = []string{"/opt/blog/data", "/opt/shop/data"}
	req.BackupName = "{parent}/{name}"
	check.ErrorContains(t, usecase.Create(t.Context(), req), "contain a slash")
	req.BackupName = ""
	check.ErrorContains(t, usecase.Create(t.Context(), req), "backup name data")

	var created *biz.Cron
	usecase = biz.NewCronUsecase(&mocks.CronRepo{
		GenerateScriptFunc: func(string, types.CronConfig, string) string { return "" },
		WriteNewScriptFunc: func(string) (string, string, error) { return "a.sh", "a.log", nil },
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

// 改成已有的名称时直接拒绝，不能先覆盖脚本
func TestCronUpdateDuplicateName(t *testing.T) {
	usecase := biz.NewCronUsecase(&mocks.CronRepo{
		GetFunc:        func(id uint) (*biz.Cron, error) { return &biz.Cron{ID: id, Name: "a", Type: "shell"}, nil },
		NameExistsFunc: func(name string) (bool, error) { return name == "b", nil },
	}, gotext.NewLocale("", "en"), slog.New(slog.DiscardHandler))

	check.ErrorContains(t, usecase.Update(t.Context(), &request.CronUpdate{ID: 1, Name: "b"}), "already exists")
}
