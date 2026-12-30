package io

import (
	"errors"
	"os"
	"path/filepath"
	"syscall"
	"testing"

	"github.com/libtnb/assert/check"
	"github.com/libtnb/assert/must"

	"github.com/acepanel/panel/v3/pkg/chattr"
)

// setImmutable 设置 immutable 属性，不支持时返回 false
func setImmutable(path string) bool {
	file, err := os.OpenFile(path, os.O_RDONLY, 0)
	if err != nil {
		return false
	}
	defer func() { _ = file.Close() }()
	if err = chattr.SetAttr(file, chattr.FS_IMMUTABLE_FL); err != nil {
		return false
	}
	ok, _ := chattr.IsAttr(file, chattr.FS_IMMUTABLE_FL)
	return ok
}

func isImmutable(path string) bool {
	file, err := os.OpenFile(path, os.O_RDONLY, 0)
	if err != nil {
		return false
	}
	defer func() { _ = file.Close() }()
	ok, _ := chattr.IsAttr(file, chattr.FS_IMMUTABLE_FL)
	return ok
}

// requireImmutable 不支持时跳过用例
func requireImmutable(t *testing.T, path string) {
	t.Helper()
	if !setImmutable(path) {
		t.Skip("当前环境不支持设置 immutable 属性（需 root 与支持的文件系统）")
	}
	t.Cleanup(func() { unlockTree(filepath.Dir(path)) })
}

func TestChmodROnDir(t *testing.T) {
	tmpDir := t.TempDir()
	file := filepath.Join(tmpDir, "sub", "f.txt")
	must.NoError(t, Write(file, "x", 0644))

	check.NoError(t, ChmodR(t.Context(), tmpDir, 0700))

	info, err := os.Stat(file)
	must.NoError(t, err)
	check.Equal(t, info.Mode().Perm(), os.FileMode(0700))
}

func TestChmodOnlyTouchesItself(t *testing.T) {
	tmpDir := t.TempDir()
	file := filepath.Join(tmpDir, "f.txt")
	must.NoError(t, Write(file, "x", 0644))

	check.NoError(t, Chmod(tmpDir, 0700))

	info, err := os.Stat(file)
	must.NoError(t, err)
	check.Equal(t, info.Mode().Perm(), os.FileMode(0644))
}

func TestChmodFollowsRootSymlink(t *testing.T) {
	dir := t.TempDir()
	target, link := filepath.Join(dir, "real"), filepath.Join(dir, "link")
	must.NoError(t, Write(filepath.Join(target, "f.txt"), "x", 0644))
	must.NoError(t, os.Symlink(target, link))

	check.NoError(t, Chmod(link, 0700))
	info, err := os.Stat(target)
	must.NoError(t, err)
	check.Equal(t, info.Mode().Perm(), os.FileMode(0700))

	// 目录需保留执行位
	check.NoError(t, ChmodR(t.Context(), link, 0750))
	info, err = os.Stat(filepath.Join(target, "f.txt"))
	must.NoError(t, err)
	check.Equal(t, info.Mode().Perm(), os.FileMode(0750))
}

func TestChmodKeepsSpecialBits(t *testing.T) {
	file := filepath.Join(t.TempDir(), "f.txt")
	must.NoError(t, Write(file, "x", 0644))

	check.NoError(t, Chmod(file, 0o4755))

	info, err := os.Stat(file)
	must.NoError(t, err)
	check.Equal(t, info.Mode().Perm(), os.FileMode(0755))
	check.True(t, info.Mode()&os.ModeSetuid != 0, check.Msgf("setuid 位应保留"))
}

func TestLchmodSkipsSymlink(t *testing.T) {
	dir := t.TempDir()
	target, link := filepath.Join(dir, "target"), filepath.Join(dir, "link")
	must.NoError(t, Write(target, "x", 0600))
	must.NoError(t, os.Symlink(target, link))

	check.NoError(t, Lchmod(link, 0755))
	info, err := os.Stat(target)
	must.NoError(t, err)
	check.Equal(t, info.Mode().Perm(), os.FileMode(0600))
}

func TestRecursiveStaysInRoot(t *testing.T) {
	dir := t.TempDir()
	site, outside := filepath.Join(dir, "site"), filepath.Join(dir, "outside")
	must.NoError(t, Write(filepath.Join(site, "sub", "f.txt"), "x", 0644))
	must.NoError(t, Write(filepath.Join(outside, "f.txt"), "x", 0600))

	// 目录处理完、进入之前换成链接
	var visited []string
	swap := applyFunc(func(_ *os.Root, name string, _ os.FileMode) error {
		visited = append(visited, name)
		if name != "sub" {
			return nil
		}
		return errors.Join(
			os.Rename(filepath.Join(site, "sub"), filepath.Join(site, "old")),
			os.Symlink(outside, filepath.Join(site, "sub")),
		)
	})
	check.Error(t, applyPath(site, swap.recursive(t.Context())))
	check.DeepEqual(t, visited, []string{"site", "sub"})
}

func TestUnlockTreeCoversDirsAndFiles(t *testing.T) {
	tmpDir := t.TempDir()
	sub := filepath.Join(tmpDir, "sub")
	locked := filepath.Join(sub, "locked.txt")
	must.NoError(t, Write(locked, "a", 0644))
	must.NoError(t, Write(filepath.Join(sub, "normal.txt"), "b", 0644))
	requireImmutable(t, locked)
	if !setImmutable(sub) {
		t.Skip("目录不支持 immutable")
	}

	files := unlockTree(tmpDir)
	must.Len(t, files, 2)
	check.False(t, isImmutable(locked), check.Msgf("应已解除 immutable: %s", locked))
	check.False(t, isImmutable(sub), check.Msgf("应已解除目录 immutable: %s", sub))

	relockAttr(files)
	check.True(t, isImmutable(locked), check.Msgf("应已恢复 immutable: %s", locked))
	check.True(t, isImmutable(sub), check.Msgf("应已恢复目录 immutable: %s", sub))
}

func TestChmodRWithImmutable(t *testing.T) {
	tmpDir := t.TempDir()
	userIni := filepath.Join(tmpDir, ".user.ini")
	must.NoError(t, Write(userIni, "open_basedir=/tmp/", 0644))
	requireImmutable(t, userIni)

	check.NoError(t, ChmodR(t.Context(), tmpDir, 0700))

	info, err := os.Stat(userIni)
	must.NoError(t, err)
	check.Equal(t, info.Mode().Perm(), os.FileMode(0700))
	check.True(t, isImmutable(userIni), check.Msgf("应已恢复 immutable: %s", userIni))
}

func TestRemoveWithImmutable(t *testing.T) {
	tmpDir := filepath.Join(t.TempDir(), "site")
	userIni := filepath.Join(tmpDir, "public", ".user.ini")
	must.NoError(t, Write(userIni, "x", 0644))
	must.NoError(t, Write(filepath.Join(tmpDir, "index.php"), "x", 0644))
	requireImmutable(t, userIni)

	check.NoError(t, Remove(tmpDir))
	check.False(t, Exists(tmpDir), check.Msgf("目录应已删除: %s", tmpDir))
}

func TestWriteKeepsImmutable(t *testing.T) {
	userIni := filepath.Join(t.TempDir(), ".user.ini")
	must.NoError(t, Write(userIni, "old", 0644))
	requireImmutable(t, userIni)

	check.NoError(t, Write(userIni, "new", 0644))
	data, err := Read(userIni)
	check.NoError(t, err)
	check.Equal(t, data, "new")
	check.True(t, isImmutable(userIni), check.Msgf("写入后应保持 immutable: %s", userIni))
}

func TestMvMergeReplacesImmutable(t *testing.T) {
	dir := t.TempDir()
	src, dst := filepath.Join(dir, "src", "public"), filepath.Join(dir, "dst", "public")
	writeTree(t, src, map[string]string{".user.ini": "new", "index.php": "new"})
	writeTree(t, dst, map[string]string{".user.ini": "old", "index.php": "old"})
	requireImmutable(t, filepath.Join(dst, ".user.ini"))

	check.NoError(t, Mv(t.Context(), src, dst))
	check.False(t, Exists(src), check.Msgf("源目录应已移走: %s", src))
	checkTree(t, dst, map[string]string{".user.ini": "new", "index.php": "new"})
	check.True(t, isImmutable(filepath.Join(dst, ".user.ini")), check.Msgf("覆盖后目标应保持 immutable"))
}

func TestNoFollow(t *testing.T) {
	dir := t.TempDir()
	target, link := filepath.Join(dir, "target"), filepath.Join(dir, "link")
	must.NoError(t, Write(target, "old", 0600))
	must.NoError(t, os.Symlink(target, link))

	_, err := ReadNoFollow(link)
	check.ErrorIs(t, err, errNotRegular)
	check.ErrorIs(t, WriteNoFollow(link, "new", 0644), errNotRegular)
	check.ErrorIs(t, Lock(link), errNotRegular)
	data, _ := Read(target)
	check.Equal(t, data, "old")

	// 悬空链接不能借来新建文件
	must.NoError(t, os.Remove(target))
	check.ErrorIs(t, WriteNoFollow(link, "new", 0644), errNotRegular)
	created, err := WriteNew(link, "new", 0644)
	check.NoError(t, err)
	check.False(t, created)
	check.False(t, Exists(target))

	// 管道不能卡住读取
	fifo := filepath.Join(dir, "fifo")
	must.NoError(t, syscall.Mkfifo(fifo, 0644))
	_, err = ReadNoFollow(fifo)
	check.ErrorIs(t, err, errNotRegular)

	file := filepath.Join(dir, "file")
	created, err = WriteNew(file, "a", 0644)
	check.NoError(t, err)
	check.True(t, created)
	created, err = WriteNew(file, "b", 0644)
	check.NoError(t, err)
	check.False(t, created)
	check.NoError(t, WriteNoFollow(file, "c", 0644))
	data, err = ReadNoFollow(file)
	check.NoError(t, err)
	check.Equal(t, data, "c")
}
