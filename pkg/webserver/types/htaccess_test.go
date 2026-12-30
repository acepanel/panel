package types

import (
	"os"
	"path/filepath"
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
}
