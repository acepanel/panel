package data

import (
	"os"
	"path/filepath"
	"testing"
	"time"

	"github.com/leonelquinteros/gotext"
	"github.com/libtnb/assert/check"
	"github.com/libtnb/assert/must"
	"github.com/samber/lo"
)

func TestClearExpiredKeepsNewest(t *testing.T) {
	dir := t.TempDir()
	now := time.Now()
	// 文件名里的时间与新旧相反，确认取舍看的是修改时间
	for i, name := range []string{
		"site_20260101000001.tar.gz",
		"site_20260101000002.tar.gz",
		"site_20260101000003.tar.gz",
		"site_test_20260101000001.tar.gz",
		"site2_20260101000001.tar.gz",
		"site_20260101000004.txt",
	} {
		path := filepath.Join(dir, name)
		must.NoError(t, os.WriteFile(path, []byte("x"), 0644))
		modTime := now.Add(-time.Duration(i) * time.Hour)
		must.NoError(t, os.Chtimes(path, modTime, modTime))
	}
	remaining := func() []string {
		entries, err := os.ReadDir(dir)
		must.NoError(t, err)
		return lo.Map(entries, func(entry os.DirEntry, _ int) string { return entry.Name() })
	}

	// 备份名称整段相等才算同一份，site_test 和 site2 不受 site 的清理影响
	repo := &backupRepo{t: gotext.NewLocale("", "en")}
	must.NoError(t, repo.ClearExpired(dir, "site", 2))
	check.DeepEqual(t, remaining(), []string{
		"site2_20260101000001.tar.gz",
		"site_20260101000001.tar.gz",
		"site_20260101000002.tar.gz",
		"site_20260101000004.txt",
		"site_test_20260101000001.tar.gz",
	})

	// 备份名称为空时目录内所有备份一起计份
	must.NoError(t, repo.ClearExpired(dir, "", 1))
	check.DeepEqual(t, remaining(), []string{"site_20260101000001.tar.gz", "site_20260101000004.txt"})
}
