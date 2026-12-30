package config

import (
	"testing"

	"github.com/libtnb/assert/check"
)

func TestNormalizeTLS(t *testing.T) {
	for old, want := range map[string]string{
		"": "self-signed", "off": "self-signed", "false": "self-signed", "true": "acme",
		"acme": "acme", "self-signed": "self-signed", "custom": "custom",
	} {
		conf := HTTPConfig{TLS: old}
		conf.normalizeTLS()
		check.Equal(t, conf.TLS, want, check.Msgf("tls: %q", old))
	}
}
