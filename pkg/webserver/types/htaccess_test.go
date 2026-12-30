package types

import (
	"os"
	"path/filepath"
	"syscall"
	"testing"
	"time"

	"github.com/libtnb/assert/check"
	"github.com/libtnb/assert/must"
)

func TestHtaccess(t *testing.T) {
	root := t.TempDir()
	path := filepath.Join(root, ".htaccess")
	h := Htaccess(root)

	check.Equal(t, h.Read(), "")
	must.NoError(t, h.Write(""))
	_, err := os.Stat(path)
	check.True(t, os.IsNotExist(err))

	rules := "RewriteEngine On\nRewriteRule ^ /index.php [L]\n"
	must.NoError(t, h.Write(rules))
	check.Equal(t, h.Read(), rules)
	info, err := os.Stat(path)
	must.NoError(t, err)
	check.Equal(t, info.Mode().Perm(), os.FileMode(0644))

	old := time.Now().Add(-time.Hour)
	must.NoError(t, os.Chtimes(path, old, old))
	must.NoError(t, h.Write(rules))
	info, err = os.Stat(path)
	must.NoError(t, err)
	check.True(t, info.ModTime().Equal(old))

	must.NoError(t, h.Write(""))
	_, err = os.Stat(path)
	check.True(t, os.IsNotExist(err))
}

func TestHtaccessSymlink(t *testing.T) {
	dir := t.TempDir()
	root, target := filepath.Join(dir, "public"), filepath.Join(dir, "target")
	must.NoError(t, os.Mkdir(root, 0755))
	must.NoError(t, os.Symlink(target, filepath.Join(root, ".htaccess")))
	h := Htaccess(root)

	check.Error(t, h.Write("new"))
	_, err := os.Lstat(target)
	check.True(t, os.IsNotExist(err))

	must.NoError(t, os.WriteFile(target, []byte("secret"), 0600))
	check.Equal(t, h.Read(), "")
	check.Error(t, h.Write("new"))
	data, err := os.ReadFile(target)
	must.NoError(t, err)
	check.Equal(t, string(data), "secret")

	// 未修改时保存不动链接
	must.NoError(t, h.Write(""))
	info, err := os.Lstat(filepath.Join(root, ".htaccess"))
	must.NoError(t, err)
	check.True(t, info.Mode()&os.ModeSymlink != 0)
}

func TestHtaccessOwner(t *testing.T) {
	if os.Geteuid() != 0 {
		t.Skip("需要 root")
	}
	root := t.TempDir()
	path := filepath.Join(root, ".htaccess")
	must.NoError(t, os.Chown(root, 1000, 1000))
	uid := func() uint32 {
		info, err := os.Stat(path)
		must.NoError(t, err)
		stat, ok := info.Sys().(*syscall.Stat_t)
		must.True(t, ok)
		return stat.Uid
	}

	must.NoError(t, Htaccess(root).Write("a"))
	check.Equal(t, uid(), uint32(1000))
	// 改写时保留原属主
	must.NoError(t, os.Chown(path, 0, 0))
	must.NoError(t, Htaccess(root).Write("b"))
	check.Equal(t, uid(), uint32(0))
}
