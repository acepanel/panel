package biz_test

import (
	"log/slog"
	"testing"

	"github.com/leonelquinteros/gotext"
	"github.com/libtnb/assert/check"
	"github.com/libtnb/assert/must"
	"github.com/samber/lo"

	"github.com/acepanel/panel/v3/internal/biz"
	mocks "github.com/acepanel/panel/v3/internal/mocks/biz"
)

func TestBackupStorageListPaging(t *testing.T) {
	stored := []*biz.BackupStorage{{ID: 1}, {ID: 2}, {ID: 3}, {ID: 4}}
	repo := &mocks.BackupAccountRepo{
		ListPagedFunc: func(offset, limit int) ([]*biz.BackupStorage, int64, error) {
			return lo.Slice(stored, offset, offset+limit), int64(len(stored)), nil
		},
	}
	setting := &mocks.SettingRepo{
		GetFunc: func(key biz.SettingKey, defaultValue ...string) (string, error) { return "/backup", nil },
	}
	usecase := biz.NewBackupAccountUsecase(gotext.NewLocale("", "en"), slog.New(slog.DiscardHandler), repo, setting)

	for page, want := range map[uint][]uint{1: {0, 1}, 2: {2, 3}, 3: {4}, 4: {}} {
		items, total, err := usecase.List(page, 2)
		must.NoError(t, err)
		check.Equal(t, total, int64(5))
		check.DeepEqual(t, lo.Map(items, func(item *biz.BackupStorage, _ int) uint { return item.ID }), want)
	}
}

func TestCertAccountEAB(t *testing.T) {
	check.Nil(t, (&biz.CertAccount{CA: "letsencrypt"}).EAB())
	for _, ca := range []string{"googlecn", "google", "litessl", "zerossl", "sslcom"} {
		eab := (&biz.CertAccount{CA: ca, Kid: "kid", HmacEncoded: "mac"}).EAB()
		must.NotNil(t, eab)
		check.Equal(t, eab.KeyID, "kid")
	}
}
