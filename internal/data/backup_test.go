package data

import (
	"archive/tar"
	"compress/gzip"
	"fmt"
	"os"
	"path/filepath"
	"runtime"
	"testing"
	"time"

	"github.com/leonelquinteros/gotext"
	"github.com/libtnb/assert/check"
	"github.com/libtnb/assert/must"
	"github.com/samber/lo"

	"github.com/acepanel/panel/v3/internal/biz"
	mocks "github.com/acepanel/panel/v3/internal/mocks/biz"
	"github.com/acepanel/panel/v3/pkg/io"
	"github.com/acepanel/panel/v3/pkg/storage"
	"github.com/acepanel/panel/v3/pkg/types"
)

func TestClearExpiredKeepsNewest(t *testing.T) {
	dir := t.TempDir()
	now := time.Now()
	// 文件名时间与修改时间相反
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

	repo := &backupRepo{t: gotext.NewLocale("", "en")}
	must.NoError(t, repo.ClearExpired(dir, "site", 2))
	check.DeepEqual(t, remaining(), []string{
		"site2_20260101000001.tar.gz",
		"site_20260101000001.tar.gz",
		"site_20260101000002.tar.gz",
		"site_20260101000004.txt",
		"site_test_20260101000001.tar.gz",
	})

	must.NoError(t, repo.ClearExpired(dir, "", 1))
	check.DeepEqual(t, remaining(), []string{"site_20260101000001.tar.gz", "site_20260101000004.txt"})
}

func TestCreatePathUploadsArchive(t *testing.T) {
	// systemd-run 替身，记录选项后执行命令
	bin := t.TempDir()
	must.NoError(t, os.WriteFile(filepath.Join(bin, "systemd-run"), []byte(`#!/bin/bash
while [[ $1 == -* ]]; do echo "$1"; shift; done > "${0%/*}/options"
exec "$@"
`), 0755))
	t.Setenv("PATH", bin+":"+os.Getenv("PATH"))
	t.Setenv("TMPDIR", t.TempDir())
	target := t.TempDir()
	must.NoError(t, os.WriteFile(filepath.Join(target, "a.txt"), []byte("a"), 0644))
	storeDir := t.TempDir()
	client, err := storage.NewLocal(storeDir)
	must.NoError(t, err)

	repo := &backupRepo{t: gotext.NewLocale("", "en"), setting: &mocks.SettingRepo{
		GetFunc:    func(biz.SettingKey, ...string) (string, error) { return "tar.gz", nil },
		GetIntFunc: func(biz.SettingKey, ...int) (int, error) { return 60, nil },
	}}
	must.NoError(t, repo.archive(t.Context(), client, biz.BackupTypePath, target, "data_20260101000000"))
	entries, err := os.ReadDir(filepath.Join(storeDir, string(biz.BackupTypePath)))
	must.NoError(t, err)
	check.DeepEqual(t, lo.Map(entries, func(entry os.DirEntry, _ int) string { return entry.Name() }), []string{"data_20260101000000.tar.gz"})
	options, err := os.ReadFile(filepath.Join(bin, "options"))
	must.NoError(t, err)
	check.Contains(t, string(options), fmt.Sprintf("--property=CPUQuota=%d%%\n", 60*runtime.NumCPU()))
}

func TestRestoreWebsiteFromRelativePath(t *testing.T) {
	sitePath := filepath.Join(t.TempDir(), "site")
	must.NoError(t, os.MkdirAll(sitePath, 0755))
	must.NoError(t, os.WriteFile(filepath.Join(sitePath, "old.html"), []byte("old"), 0644))

	backupDir := t.TempDir()
	archive, err := os.Create(filepath.Join(backupDir, "site.tar.gz"))
	must.NoError(t, err)
	gz := gzip.NewWriter(archive)
	tw := tar.NewWriter(gz)
	must.NoError(t, tw.WriteHeader(&tar.Header{Name: "index.html", Mode: 0644, Size: 3}))
	_, err = tw.Write([]byte("new"))
	must.NoError(t, err)
	must.NoError(t, tw.Close())
	must.NoError(t, gz.Close())
	must.NoError(t, archive.Close())
	t.Chdir(backupDir)

	repo := &backupRepo{t: gotext.NewLocale("", "en"), website: &mocks.WebsiteRepo{
		GetByNameFunc: func(string) (*types.WebsiteSetting, error) { return &types.WebsiteSetting{Path: sitePath}, nil },
	}}
	must.NoError(t, repo.Restore(t.Context(), biz.BackupTypeWebsite, "site.tar.gz", "site"))
	content, err := os.ReadFile(filepath.Join(sitePath, "index.html"))
	must.NoError(t, err)
	check.Equal(t, string(content), "new")
	check.False(t, io.Exists(filepath.Join(sitePath, "old.html")))
}

func TestSelectWebsiteBackupKeepsRAR(t *testing.T) {
	dir := t.TempDir()
	must.NoError(t, os.WriteFile(filepath.Join(dir, "release.rar"), []byte("Rar!\x1a\x07\x01\x00"), 0600))

	root, err := new(backupRepo).selectWebsiteBackup(t.Context(), dir)
	must.NoError(t, err)
	check.Equal(t, root, dir)
}

func TestDatabaseArchiveExtDetectsRAR(t *testing.T) {
	path := filepath.Join(t.TempDir(), "dump")
	must.NoError(t, os.WriteFile(path, []byte("Rar!\x1a\x07\x01\x00"), 0600))
	check.Equal(t, (&backupRepo{}).databaseArchiveExt(path), ".7z")
}

func TestAria2Progress(t *testing.T) {
	repo := &backupRepo{}
	for line, want := range map[string]struct {
		percent int
		speed   string
	}{
		"[#666c8f 11MiB/32MiB(34%) CN:16 DL:4.6MiB ETA:4s]": {34, "4.6MiB/s"},
		"[#2089b0 32MiB/32MiB(100%) CN:1 DL:115KiB]":        {100, "115KiB/s"},
		"[#666c8f 0B/0B CN:1 DL:0B]":                        {},
		"FILE: /opt/ace/panel/.update-work/panel.zip":       {},
	} {
		percent, speed := repo.aria2Progress(line)
		check.Equal(t, percent, want.percent)
		check.Equal(t, speed, want.speed)
	}
}
