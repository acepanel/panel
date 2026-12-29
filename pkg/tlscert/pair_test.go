package tlscert

import (
	"os"
	"path/filepath"
	"testing"

	"github.com/libtnb/assert/check"
	"github.com/libtnb/assert/must"

	"github.com/acepanel/panel/v3/pkg/cert"
)

func TestWritePair(t *testing.T) {
	dir := t.TempDir()
	certFile, keyFile := filepath.Join(dir, "cert.pem"), filepath.Join(dir, "cert.key")
	crt, key, err := cert.GenerateSelfSigned([]string{"panel.test"})
	must.NoError(t, err)
	other, otherKey, err := cert.GenerateSelfSigned([]string{"other.test"})
	must.NoError(t, err)
	must.NoError(t, WritePair(certFile, keyFile, crt, key))
	check.Error(t, WritePair(certFile, keyFile, crt, otherKey))
	// 第二个文件不能写时也要保住原始证书
	check.Error(t, WritePair(certFile, dir, other, otherKey))
	pair, err := LoadPair(certFile, keyFile)
	must.NoError(t, err)
	check.NoError(t, pair.Leaf.VerifyHostname("panel.test"))
	for _, file := range []string{certFile, keyFile} {
		stat, err := os.Stat(file)
		must.NoError(t, err)
		check.Equal(t, stat.Mode().Perm(), os.FileMode(0600))
	}
	entries, err := os.ReadDir(dir)
	must.NoError(t, err)
	check.Len(t, entries, 2)
}
