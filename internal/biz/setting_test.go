package biz

import (
	"testing"

	"github.com/leonelquinteros/gotext"
	"github.com/libtnb/assert/check"
	"github.com/libtnb/assert/must"

	"github.com/acepanel/panel/v3/internal/app"
	"github.com/acepanel/panel/v3/internal/request"
	"github.com/acepanel/panel/v3/pkg/cert"
	"github.com/acepanel/panel/v3/pkg/tlscert"
)

func TestSettingPanelCert(t *testing.T) {
	root := app.Root
	app.Root = t.TempDir()
	t.Cleanup(func() { app.Root = root })

	uc := NewSettingUsecase(gotext.NewLocale("", "en"), nil, nil, nil)
	currentCert, currentKey, err := cert.GenerateSelfSigned([]string{"current.test"})
	must.NoError(t, err)
	otherCert, otherKey, err := cert.GenerateSelfSigned([]string{"other.test"})
	must.NoError(t, err)
	must.NoError(t, uc.writePanelCert(string(currentCert), string(currentKey)))

	req := &request.SettingPanel{TLS: "custom", Cert: string(otherCert), Key: string(currentKey)}
	_, err = uc.preparePanelCert(req, "custom")
	check.Error(t, err)
	check.Error(t, uc.writePanelCert(req.Cert, req.Key))
	req.Key = string(otherKey)
	changed, err := uc.preparePanelCert(req, "custom")
	must.NoError(t, err)
	check.True(t, changed)

	for _, mode := range []string{"acme", "self-signed"} {
		req.TLS = mode
		changed, err = uc.preparePanelCert(req, mode)
		must.NoError(t, err)
		check.False(t, changed)
	}

	req = &request.SettingPanel{TLS: "self-signed", BindDomain: []string{"panel.test"}}
	changed, err = uc.preparePanelCert(req, "custom")
	must.NoError(t, err)
	check.True(t, changed)
	pair, err := tlscert.ParsePair([]byte(req.Cert), []byte(req.Key))
	must.NoError(t, err)
	check.NoError(t, pair.Leaf.VerifyHostname("panel.test"))
}
