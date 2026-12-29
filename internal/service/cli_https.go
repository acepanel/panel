package service

import (
	"context"
	"fmt"
	"path/filepath"

	"github.com/urfave/cli/v3"

	"github.com/acepanel/panel/v3/internal/app"
	"github.com/acepanel/panel/v3/pkg/cert"
	"github.com/acepanel/panel/v3/pkg/config"
	"github.com/acepanel/panel/v3/pkg/tlscert"
	"github.com/acepanel/panel/v3/pkg/tools"
)

func (s *CliService) HTTPSGenerate(ctx context.Context, cmd *cli.Command) error {
	var crt, key []byte
	var err error
	mode := s.conf.HTTP.TLSMode()
	selfSigned := cmd.Bool("self-signed") || mode != "acme"
	if !selfSigned {
		crt, key, err = obtainPanelACME(ctx, s.t, s.userRepo, s.certAccountRepo, s.certRepo, s.conf.HTTP.BindDomain)
		if err == nil {
			fmt.Println(s.t.Get("Successfully obtained panel certificate via ACME"))
		} else {
			fmt.Println(s.t.Get("Failed to obtain panel certificate via ACME, using self-signed certificate: %v", err))
		}
	}

	if selfSigned || err != nil {
		crt, key, err = cert.GenerateSelfSigned(tools.LocalCertNames(s.conf.HTTP.BindDomain))
		if err != nil {
			return err
		}
	}

	certFile := filepath.Join(app.Root, "panel/storage/cert.pem")
	keyFile := filepath.Join(app.Root, "panel/storage/cert.key")
	if err = tlscert.WritePair(certFile, keyFile, crt, key); err != nil {
		return err
	}
	// 保留旧 HTTP 标记供首次启动时清理会话，ACME 失败也保留原模式
	if selfSigned && mode != "" && mode != "self-signed" {
		if err = s.updateConfig(func(conf *config.Config) {
			conf.HTTP.TLS = "self-signed"
			conf.HTTP.LegacyACME = nil
		}); err != nil {
			return err
		}
	}

	fmt.Println(s.t.Get("HTTPS certificate generated"))
	return s.Restart(ctx, cmd)
}
