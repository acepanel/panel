package job

import (
	"context"
	"log/slog"
	"os"
	"path/filepath"

	"github.com/leonelquinteros/gotext"
	"gorm.io/gorm"

	"github.com/acepanel/panel/v3/internal/app"
	"github.com/acepanel/panel/v3/internal/biz"
	"github.com/acepanel/panel/v3/internal/request"
	pkgcert "github.com/acepanel/panel/v3/pkg/cert"
	"github.com/acepanel/panel/v3/pkg/config"
	"github.com/acepanel/panel/v3/pkg/tools"
)

// CertRekey 重新签发旧算法的自签名证书
type CertRekey struct {
	conf        *config.Config
	db          *gorm.DB
	log         *slog.Logger
	settingRepo *biz.SettingUsecase
	certRepo    *biz.CertUsecase
	t           *gotext.Locale
}

func NewCertRekey(
	certUsecase *biz.CertUsecase,
	settingUsecase *biz.SettingUsecase,
	conf *config.Config,
	db *gorm.DB,
	t *gotext.Locale,
	log *slog.Logger,
) Job {
	return Job{
		// 启动时执行，每日执行仅用于重试
		Spec:      "30 4 * * *",
		Immediate: true,
		Task: &CertRekey{
			conf:        conf,
			db:          db,
			log:         log,
			settingRepo: settingUsecase,
			certRepo:    certUsecase,
			t:           t,
		},
	}
}

func (r *CertRekey) Run(ctx context.Context) error {
	var certs []biz.Cert
	if err := r.db.Find(&certs).Error; err != nil {
		r.log.Warn(r.t.Get("failed to get certs"), slog.String("type", biz.OperationTypeCert), slog.Uint64("operator_id", 0), slog.Any("err", err))
		return nil
	}

	for _, cert := range certs {
		if err := ctx.Err(); err != nil {
			return err
		}
		if !r.outdated([]byte(cert.Cert)) {
			continue
		}
		if err := r.certRepo.ObtainSelfSigned(ctx, cert.ID); err != nil {
			r.log.Warn(r.t.Get("failed to generate self-signed certificate"), slog.String("type", biz.OperationTypeCert), slog.Uint64("operator_id", 0), slog.Uint64("id", uint64(cert.ID)), slog.Any("domains", cert.Domains), slog.Any("err", err))
		}
	}

	// ACME 失败会回退为自签，custom 由用户维护
	if !r.conf.HTTP.IsHTTPS() || r.conf.HTTP.TLS == "custom" {
		return nil
	}
	crt, _ := os.ReadFile(filepath.Join(app.Root, "panel/storage/cert.pem"))
	if !r.outdated(crt) {
		return nil
	}

	newCrt, newKey, err := pkgcert.GenerateSelfSigned(tools.CollectLocalNames()) //nolint:contextcheck
	if err != nil {
		r.log.Warn(r.t.Get("failed to generate self-signed certificate"), slog.String("type", biz.OperationTypeCert), slog.Uint64("operator_id", 0), slog.Any("err", err))
		return nil
	}
	if err = r.settingRepo.UpdateCert(&request.SettingCert{
		Cert: string(newCrt),
		Key:  string(newKey),
	}); err != nil {
		r.log.Warn(r.t.Get("failed to update panel certificate"), slog.String("type", biz.OperationTypeCert), slog.Uint64("operator_id", 0), slog.Any("err", err))
		return nil
	}
	r.log.Info(r.t.Get("panel self-signed certificate renewed"), slog.String("type", biz.OperationTypeCert), slog.Uint64("operator_id", 0))

	return nil
}

// outdated 判断 PEM 证书是否为旧算法自签证书
func (r *CertRekey) outdated(crt []byte) bool {
	parsed, err := pkgcert.ParseCert(crt)
	return err == nil && pkgcert.Outdated(parsed)
}
