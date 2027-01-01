package request_test

import (
	"testing"

	"github.com/leonelquinteros/gotext"
	"github.com/libtnb/assert/check"
	"github.com/libtnb/assert/must"
	"github.com/libtnb/validator"

	"github.com/acepanel/panel/v3/internal/request"
	"github.com/acepanel/panel/v3/internal/rule"
)

func TestSettingPanelTLS(t *testing.T) {
	v := validator.MustNew(validator.WithStrictRequired(), validator.WithRules(rule.Rules(gotext.NewLocale("", "en"))...))
	validate := func(mode, crt, key string) error {
		req := &request.SettingPanel{
			Name: "AcePanel", Channel: "stable", Locale: "en", Entrance: "/", Lifetime: 120,
			WebsitePath: "/sites", BackupPath: "/backup", BackupCPULimit: 80, ProjectPath: "/projects", Port: 8888,
			TLS: mode, Cert: crt, Key: key,
		}
		vd, err := v.Struct(req)
		must.NoError(t, err)
		return vd.Validate(t.Context())
	}

	for _, mode := range []string{"", "off", "false", "true", "http"} {
		check.Error(t, validate(mode, "cert", "key"), mode)
	}
	check.NoError(t, validate("acme", "", ""))
	check.NoError(t, validate("self-signed", "", ""))
	check.Error(t, validate("custom", "", "key"))
	check.Error(t, validate("custom", "cert", ""))
	check.NoError(t, validate("custom", "cert", "key"))
}
