package bootstrap

import (
	"context"
	"fmt"
	"path/filepath"
	"time"

	"github.com/leonelquinteros/gotext"

	"github.com/acepanel/panel/v3/internal/app"
	"github.com/acepanel/panel/v3/pkg/apploader"
	"github.com/acepanel/panel/v3/pkg/cert"
	"github.com/acepanel/panel/v3/pkg/config"
	"github.com/acepanel/panel/v3/pkg/tlscert"
	"github.com/acepanel/panel/v3/pkg/tools"
)

func NewTLSReloader(conf *config.Config, t *gotext.Locale) (*tlscert.Reloader, func() error, error) {
	certFile := filepath.Join(app.Root, "panel/storage/cert.pem")
	keyFile := filepath.Join(app.Root, "panel/storage/cert.key")
	if err := ensurePanelCert(&conf.HTTP, certFile, keyFile); err != nil {
		return nil, nil, fmt.Errorf("%s: %w", t.Get("failed to prepare panel HTTPS"), err)
	}

	reloader, err := tlscert.NewReloader(certFile, keyFile, func() {
		apploader.SyncCerts(context.Background())
	})
	if err != nil {
		return nil, nil, err
	}
	return reloader, reloader.Close, nil
}

// ensurePanelCert 证书缺失、损坏或过期时改用自签证书，自定义证书除外
func ensurePanelCert(conf *config.HTTPConfig, certFile, keyFile string) error {
	pair, err := tlscert.LoadPair(certFile, keyFile)
	if conf.TLS == "custom" {
		if err != nil {
			return fmt.Errorf("invalid custom certificate (acepanel https generate --self-signed): %w", err)
		}
		return nil
	}
	if err == nil && time.Now().Before(pair.Leaf.NotAfter) {
		return nil
	}

	crt, key, err := cert.GenerateSelfSigned(tools.LocalCertNames(conf.BindDomain))
	if err != nil {
		return err
	}
	return tlscert.WritePair(certFile, keyFile, crt, key)
}
