package bootstrap

import (
	"os"
	"path/filepath"
	"testing"

	"github.com/libtnb/assert/check"
	"github.com/libtnb/assert/must"

	"github.com/acepanel/panel/v3/pkg/config"
	"github.com/acepanel/panel/v3/pkg/tlscert"
)

func TestEnsurePanelCert(t *testing.T) {
	dir := t.TempDir()
	crt, key := filepath.Join(dir, "cert.pem"), filepath.Join(dir, "cert.key")
	conf := config.HTTPConfig{TLS: "acme", BindDomain: []string{"panel.test"}}
	must.NoError(t, ensurePanelCert(&conf, crt, key))
	first, err := tlscert.LoadPair(crt, key)
	must.NoError(t, err)
	check.NoError(t, first.Leaf.VerifyHostname("panel.test"))

	must.NoError(t, ensurePanelCert(&conf, crt, key))
	second, err := tlscert.LoadPair(crt, key)
	must.NoError(t, err)
	check.True(t, first.Leaf.Equal(second.Leaf))

	must.NoError(t, os.WriteFile(key, []byte("broken"), 0600))
	conf.TLS = "custom"
	check.Error(t, ensurePanelCert(&conf, crt, key))
	got, err := os.ReadFile(key)
	must.NoError(t, err)
	check.Equal(t, string(got), "broken")

	conf.TLS = "self-signed"
	must.NoError(t, ensurePanelCert(&conf, crt, key))
	_, err = tlscert.LoadPair(crt, key)
	check.NoError(t, err)
}
