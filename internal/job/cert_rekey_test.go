package job

import (
	"context"
	"crypto/ecdsa"
	"crypto/elliptic"
	"crypto/rand"
	"crypto/x509"
	"crypto/x509/pkix"
	"encoding/pem"
	"log/slog"
	"math/big"
	"os"
	"path/filepath"
	"testing"
	"time"

	"github.com/leonelquinteros/gotext"
	"github.com/libtnb/assert/check"
	"github.com/libtnb/assert/must"
	"github.com/libtnb/sqlite"
	"gorm.io/gorm"

	"github.com/acepanel/panel/v3/internal/app"
	"github.com/acepanel/panel/v3/internal/biz"
	mocks "github.com/acepanel/panel/v3/internal/mocks/biz"
	pkgcert "github.com/acepanel/panel/v3/pkg/cert"
	"github.com/acepanel/panel/v3/pkg/config"
)

// selfSignedP256 仿旧版本签发一张 P-256 自签名证书，cn 不是 AcePanel 时充当用户自己的证书
func selfSignedP256(t *testing.T, cn string) string {
	t.Helper()
	key, err := ecdsa.GenerateKey(elliptic.P256(), rand.Reader)
	must.NoError(t, err)
	tmpl := &x509.Certificate{
		SerialNumber: big.NewInt(1),
		Subject:      pkix.Name{CommonName: cn},
		NotBefore:    time.Now().Add(-time.Minute),
		NotAfter:     time.Now().Add(time.Hour),
		DNSNames:     []string{"haozi.dev"},
	}
	der, err := x509.CreateCertificate(rand.Reader, tmpl, tmpl, &key.PublicKey, key)
	must.NoError(t, err)
	return string(pem.EncodeToMemory(&pem.Block{Type: "CERTIFICATE", Bytes: der}))
}

// newCertRekeyForTest 面板根目录指向临时目录，证书表放在内存库里
func newCertRekeyForTest(t *testing.T, tls string) (*CertRekey, *mocks.CertRepo) {
	t.Helper()
	root := app.Root
	app.Root = t.TempDir()
	t.Cleanup(func() { app.Root = root })

	db, err := gorm.Open(sqlite.Open("file::memory:"), &gorm.Config{SkipDefaultTransaction: true})
	must.NoError(t, err)
	must.NoError(t, db.AutoMigrate(&biz.Cert{}))

	certRepo := &mocks.CertRepo{
		GetFunc: func(id uint) (*biz.Cert, error) {
			cert := new(biz.Cert)
			return cert, db.First(cert, id).Error
		},
		GenerateSelfSignedFunc: pkgcert.GenerateSelfSigned,
		SaveFunc:               func(cert *biz.Cert) error { return db.Save(cert).Error },
		RunScriptFunc:          func(context.Context, *biz.Cert) error { return nil },
	}
	taskRepo := &mocks.TaskRepo{HasRunningTaskFunc: func() bool { return false }}

	locale := gotext.NewLocale("", "en")
	log := slog.New(slog.DiscardHandler)
	conf := &config.Config{}
	conf.HTTP.TLS = tls

	return &CertRekey{
		conf:        conf,
		db:          db,
		log:         log,
		settingRepo: biz.NewSettingUsecase(locale, log, nil, taskRepo),
		certRepo:    biz.NewCertUsecase(locale, log, certRepo, nil),
		t:           locale,
	}, certRepo
}

// 证书管理里只有旧算法签发的自签名证书会被重新签发
func TestCertRekeyCerts(t *testing.T) {
	task, certRepo := newCertRekeyForTest(t, "off")

	current, _, err := pkgcert.GenerateSelfSigned([]string{"haozi.dev"})
	must.NoError(t, err)
	legacy := &biz.Cert{Type: "P384", Domains: []string{"legacy.haozi.dev"}, Cert: selfSignedP256(t, "AcePanel")}
	kept := &biz.Cert{Type: "P384", Domains: []string{"haozi.dev"}, Cert: string(current)}
	foreign := &biz.Cert{Type: "upload", Domains: []string{"haozi.dev"}, Cert: selfSignedP256(t, "haozi.dev")}
	for _, cert := range []*biz.Cert{legacy, kept, foreign} {
		must.NoError(t, task.db.Create(cert).Error)
	}

	must.NoError(t, task.Run(t.Context()))

	must.Len(t, certRepo.GenerateSelfSignedCalls(), 1)
	check.DeepEqual(t, certRepo.GenerateSelfSignedCalls()[0].Domains, []string{"legacy.haozi.dev"})

	var rekeyed, untouched biz.Cert
	must.NoError(t, task.db.First(&rekeyed, legacy.ID).Error)
	check.NotEqual(t, rekeyed.Cert, legacy.Cert)
	check.False(t, task.outdated([]byte(rekeyed.Cert)))
	must.NoError(t, task.db.First(&untouched, foreign.ID).Error)
	check.Equal(t, untouched.Cert, foreign.Cert)

	// 换完之后再跑是空操作
	must.NoError(t, task.Run(t.Context()))
	check.Len(t, certRepo.GenerateSelfSignedCalls(), 1)
}

// 面板证书只在由面板自己维护时才换，ACME 失败回退的自签证书也算
func TestCertRekeyPanel(t *testing.T) {
	current, _, err := pkgcert.GenerateSelfSigned([]string{"haozi.dev"})
	must.NoError(t, err)

	tests := []struct {
		name    string
		tls     string
		cert    string
		rekeyed bool
	}{
		{name: "self-signed", tls: "self-signed", cert: selfSignedP256(t, "AcePanel"), rekeyed: true},
		{name: "acme fallback", tls: "acme", cert: selfSignedP256(t, "AcePanel"), rekeyed: true},
		{name: "custom", tls: "custom", cert: selfSignedP256(t, "AcePanel")},
		{name: "off", tls: "off", cert: selfSignedP256(t, "AcePanel")},
		{name: "already current", tls: "self-signed", cert: string(current)},
		{name: "issued by CA", tls: "acme", cert: selfSignedP256(t, "haozi.dev")},
	}
	for _, tt := range tests {
		t.Run(tt.name, func(t *testing.T) {
			task, _ := newCertRekeyForTest(t, tt.tls)
			certFile := filepath.Join(app.Root, "panel/storage/cert.pem")
			must.NoError(t, os.MkdirAll(filepath.Dir(certFile), 0700))
			must.NoError(t, os.WriteFile(certFile, []byte(tt.cert), 0600))

			must.NoError(t, task.Run(t.Context()))

			got, err := os.ReadFile(certFile)
			must.NoError(t, err)
			check.Equal(t, string(got) != tt.cert, tt.rekeyed)
			check.False(t, tt.rekeyed && task.outdated(got))
		})
	}
}
