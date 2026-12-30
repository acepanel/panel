package io

import (
	"os"
	"os/exec"
	"path/filepath"
	"strings"
	"testing"

	"github.com/libtnb/assert/check"
	"github.com/libtnb/assert/must"
)

func TestSave(t *testing.T) {
	dir := t.TempDir()
	file, link := filepath.Join(dir, "file"), filepath.Join(dir, "link")
	must.NoError(t, Write(file, "old content", 0640))
	must.NoError(t, os.Symlink(file, link))

	// 同属主的链接照常可用，权限不变
	check.NoError(t, Save(link, "new"))
	data, _ := Read(file)
	check.Equal(t, data, "new")
	info, err := os.Stat(file)
	must.NoError(t, err)
	check.Equal(t, info.Mode().Perm(), os.FileMode(0640))

	check.Error(t, Save(filepath.Join(dir, "missing"), "x"))
	check.False(t, Exists(filepath.Join(dir, "missing")))
}

func TestSaveRejectsForeignLink(t *testing.T) {
	if os.Geteuid() != 0 {
		t.Skip("需要 root")
	}
	dir := t.TempDir()
	file, link := filepath.Join(dir, "file"), filepath.Join(dir, "link")
	must.NoError(t, Write(file, "root", 0600))
	must.NoError(t, os.Symlink(file, link))
	must.NoError(t, os.Lchown(link, 1000, 1000))

	check.Error(t, Save(link, "new"))
	data, _ := Read(file)
	check.Equal(t, data, "root")

	must.NoError(t, os.Chown(file, 1000, 1000))
	check.NoError(t, Save(link, "new"))
}

func TestAsOwner(t *testing.T) {
	if os.Geteuid() != 0 {
		check.Equal(t, AsOwner(t.TempDir(), "id -u", false), "id -u")
		t.Skip("需要 root")
	}
	base := t.TempDir()
	site := filepath.Join(base, "site")
	must.NoError(t, os.MkdirAll(filepath.Join(site, "sub"), 0755))
	check.Equal(t, AsOwner(site, "id -u", false), "id -u")

	must.NoError(t, os.Chown(site, 1000, 1000))
	// 下级目录归 root 也不能信任，上级属主可以把它换掉
	for _, path := range []string{site, filepath.Join(site, "sub"), filepath.Join(site, "missing", "dir")} {
		out, err := exec.CommandContext(t.Context(), "bash", "-c", AsOwner(path, "id -u", false)).Output()
		check.NoError(t, err)
		check.Equal(t, strings.TrimSpace(string(out)), "1000")
	}
}
