package bootstrap

import (
	"context"
	"errors"
	"fmt"
	"os"
	"path/filepath"
	"time"

	"github.com/leonelquinteros/gotext"
	"gorm.io/gorm"

	"github.com/acepanel/panel/v3/internal/app"
	"github.com/acepanel/panel/v3/internal/biz"
	"github.com/acepanel/panel/v3/pkg/apploader"
	"github.com/acepanel/panel/v3/pkg/cert"
	"github.com/acepanel/panel/v3/pkg/config"
	"github.com/acepanel/panel/v3/pkg/tlscert"
	"github.com/acepanel/panel/v3/pkg/tools"
)

func NewTLSReloader(conf *config.Config, db *gorm.DB, t *gotext.Locale) (*tlscert.Reloader, func() error, error) {
	certFile := filepath.Join(app.Root, "panel/storage/cert.pem")
	keyFile := filepath.Join(app.Root, "panel/storage/cert.key")
	previous := conf.HTTP.TLS
	if err := preparePanelTLS(&conf.HTTP, db, certFile, keyFile); err != nil {
		return nil, nil, fmt.Errorf("%s: %w", t.Get("failed to prepare panel HTTPS"), err)
	}
	if previous != conf.HTTP.TLS || conf.HTTP.LegacyACME != nil {
		conf.HTTP.LegacyACME = nil
		if err := config.Save(conf); err != nil {
			return nil, nil, err
		}
	}

	reloader, err := tlscert.NewReloader(certFile, keyFile, func() {
		apploader.SyncCerts(context.Background())
	})
	if err != nil {
		return nil, nil, err
	}
	return reloader, reloader.Close, nil
}

// preparePanelTLS 只在服务启动时迁移，证书损坏时 CLI 仍可离线修复
func preparePanelTLS(conf *config.HTTPConfig, db *gorm.DB, certFile, keyFile string) error {
	mode := conf.TLSMode()
	pair, err := tlscert.LoadPair(certFile, keyFile)
	switch mode {
	case "":
		// 升级早于数据库迁移，旧版可能还没有会话表
		if db.Migrator().HasTable(&biz.UserSession{}) {
			if clearErr := db.Exec("DELETE FROM user_sessions").Error; clearErr != nil {
				return clearErr
			}
		}
		mode = "self-signed"
	case "custom":
		if err != nil {
			return fmt.Errorf("invalid custom certificate (acepanel https generate --self-signed): %w", err)
		}
		// 旧布尔配置中手动证书和面板自签共用 acme: false
		if conf.TLS == "true" && cert.IsPanelSelfSigned(*pair.Leaf) {
			mode = "self-signed"
		}
	case "acme", "self-signed":
	default:
		return fmt.Errorf("invalid panel certificate mode %q", mode)
	}
	conf.TLS = mode
	var pathErr *os.PathError
	if errors.As(err, &pathErr) && !errors.Is(err, os.ErrNotExist) {
		return err
	}
	now := time.Now()
	if mode == "custom" || (err == nil && !now.Before(pair.Leaf.NotBefore) && now.Before(pair.Leaf.NotAfter)) {
		return nil
	}
	crt, key, err := cert.GenerateSelfSigned(tools.LocalCertNames(conf.BindDomain))
	if err != nil {
		return err
	}
	return tlscert.WritePair(certFile, keyFile, crt, key)
}
