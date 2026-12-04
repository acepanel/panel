package apploader

import (
	"context"
	"testing"

	"github.com/go-chi/chi/v5"
	"github.com/libtnb/assert/check"
)

type plainApp struct{}

func (plainApp) Route(chi.Router)              {}
func (plainApp) Status(context.Context) string { return "" }

type certApp struct {
	plainApp
	synced int
}

func (a *certApp) SyncCert(context.Context) { a.synced++ }

func TestSyncCerts(t *testing.T) {
	withCert := &certApp{}
	apps.Store("with-cert", withCert)
	apps.Store("plain", plainApp{})
	t.Cleanup(func() {
		apps.Delete("with-cert")
		apps.Delete("plain")
	})

	// 没有网页入口证书的应用直接跳过
	SyncCerts(t.Context())
	check.Equal(t, withCert.synced, 1)
}
