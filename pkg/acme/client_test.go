package acme

import (
	"context"
	"log/slog"
	"testing"

	"github.com/libtnb/assert/check"
	"github.com/libtnb/assert/must"
)

func TestObtainSSL(t *testing.T) {
	ctx := context.Background()
	client, err := NewRegisterAccount(ctx, "ci@haozi.net", CALetsEncryptStaging, nil, KeyP384, slog.Default())
	must.NoError(t, err)

	client.UseDns(AliYun, DNSParam{
		AK: "123456",
		SK: "654321",
	}, nil, nil)

	ssl, err := client.ObtainCertificate(ctx, []string{"*.haozi.net", "haozi.net"}, KeyP384)
	check.Error(t, err)
	check.Zero(t, ssl)
}
