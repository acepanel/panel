package biz

import (
	"context"
	"crypto/x509"
	"errors"
	"log/slog"
	"path/filepath"
	"slices"
	"strings"
	"time"

	"github.com/leonelquinteros/gotext"
	mholtacme "github.com/mholt/acmez/v3/acme"
	"github.com/samber/lo"

	"github.com/acepanel/panel/v3/internal/app"
	"github.com/acepanel/panel/v3/internal/request"
	"github.com/acepanel/panel/v3/pkg/acme"
	pkgcert "github.com/acepanel/panel/v3/pkg/cert"
	"github.com/acepanel/panel/v3/pkg/types"
	"github.com/acepanel/panel/v3/pkg/webserver"
)

type Cert struct {
	ID          uint                  `gorm:"primaryKey" json:"id"`
	AccountID   uint                  `gorm:"not null;default:0" json:"account_id"`
	DNSID       uint                  `gorm:"not null;default:0" json:"dns_id"`
	Type        string                `gorm:"not null;default:''" json:"type"` // P384、3072、4096、upload
	Domains     []string              `gorm:"not null;default:'[]';serializer:json" json:"domains"`
	Alias       map[string]string     `gorm:"not null;default:'{}';serializer:json" json:"alias"` // DNS 验证别名
	AutoRenewal bool                  `gorm:"not null;default:false" json:"auto_renewal"`
	RenewalInfo mholtacme.RenewalInfo `gorm:"not null;default:'{}';serializer:json" json:"renewal_info"`
	CertURL     string                `gorm:"not null;default:''" json:"cert_url"` // 续签时使用
	Cert        string                `gorm:"not null;default:''" json:"cert"`
	Key         string                `gorm:"not null;default:''" json:"key"`
	CertPath    string                `gorm:"not null;default:''" json:"cert_path"` // 从路径导入时使用
	KeyPath     string                `gorm:"not null;default:''" json:"key_path"`  // 从路径导入时使用
	Script      string                `gorm:"not null;default:''" json:"script"`    // 部署脚本
	CreatedAt   time.Time             `json:"created_at"`
	UpdatedAt   time.Time             `json:"updated_at"`

	Websites []*Website   `gorm:"foreignKey:CertID" json:"websites"`
	Account  *CertAccount `gorm:"foreignKey:AccountID" json:"account"`
	DNS      *CertDNS     `gorm:"foreignKey:DNSID" json:"dns"`
}

// WebsiteIDs 取证书关联的网站 ID 列表
func (r *Cert) WebsiteIDs() []uint {
	return lo.Map(r.Websites, func(website *Website, _ int) uint {
		return website.ID
	})
}

type CertRepo interface {
	List(page, limit uint) ([]*types.CertList, int64, error)
	Get(id uint) (*Cert, error)
	GetByWebsite(WebsiteID uint) (*Cert, error)
	Create(req *request.CertCreate) (*Cert, error)
	CreateUploaded(cert *Cert) error
	Update(req *request.CertUpdate) error
	Delete(id uint) error
	Save(cert *Cert) error
	GetClient(ctx context.Context, cert *Cert) (*acme.Client, error)
	GenerateSelfSigned(domains []string) ([]byte, []byte, error)
	RunScript(ctx context.Context, cert *Cert) error
	ObtainPanel(ctx context.Context, account *CertAccount, names []string, webServer string) ([]byte, []byte, error)
	LoadWebsites(websiteIDs []uint) ([]*Website, error)
	BindWebsites(certID uint, websiteIDs []uint) error
	RebindWebsite(websiteID, fromCertID, toCertID uint) error
	HTTPConfs(cert *Cert, webServer string) (map[string]string, []string)
	ReadCertFiles(certPath, keyPath string) (string, string, error)
	WriteCertFiles(cert *Cert, certPath, keyPath string) error
	EnableWebsiteSSL(website *Website, certPath, keyPath, webServer string, tlsVersions []string, listenIPv6 bool) error
	ReloadWebserver(ctx context.Context, webServer string) error
}

type CertUsecase struct {
	repo    CertRepo
	setting SettingRepo
	summary *DailySummaryUsecase
	t       *gotext.Locale
	log     *slog.Logger
}

func NewCertUsecase(
	dailySummaryUsecase *DailySummaryUsecase,
	t *gotext.Locale,
	log *slog.Logger,
	certRepo CertRepo,
	settingRepo SettingRepo,
) *CertUsecase {
	return &CertUsecase{
		repo:    certRepo,
		setting: settingRepo,
		summary: dailySummaryUsecase,
		t:       t,
		log:     log,
	}
}

func (uc *CertUsecase) List(page, limit uint) ([]*types.CertList, int64, error) {
	return uc.repo.List(page, limit)
}

func (uc *CertUsecase) Get(id uint) (*Cert, error) {
	return uc.repo.Get(id)
}

func (uc *CertUsecase) GetByWebsite(websiteID uint) (*Cert, error) {
	return uc.repo.GetByWebsite(websiteID)
}

func (uc *CertUsecase) Create(ctx context.Context, req *request.CertCreate) (*Cert, error) {
	cert, err := uc.repo.Create(req)
	if err != nil {
		return nil, err
	}

	uc.log.Info(uc.t.Get("cert created"), slog.String("type", OperationTypeCert), slog.Uint64("operator_id", OperatorID(ctx)), slog.Uint64("id", uint64(cert.ID)), slog.Any("domains", req.Domains), slog.String("cert_type", req.Type), slog.Bool("auto_renewal", req.AutoRenewal), slog.Any("website_ids", req.WebsiteIDs))

	return cert, nil
}

func (uc *CertUsecase) Upload(ctx context.Context, req *request.CertUpload) (*Cert, error) {
	cert := &Cert{
		Type:     "upload",
		Cert:     req.Cert,
		Key:      req.Key,
		CertPath: req.CertPath,
		KeyPath:  req.KeyPath,
		// 从路径导入的证书自动跟随文件更新
		AutoRenewal: req.CertPath != "",
	}
	info, err := uc.loadUploaded(cert)
	if err != nil {
		return nil, err
	}
	if err = uc.repo.CreateUploaded(cert); err != nil {
		return nil, err
	}

	uc.log.Info(uc.t.Get("cert uploaded"), slog.String("type", OperationTypeCert), slog.Uint64("operator_id", OperatorID(ctx)), slog.Uint64("id", uint64(cert.ID)), slog.Any("domains", cert.Domains), slog.Time("not_after", info.NotAfter), slog.String("cert_path", cert.CertPath), slog.String("key_path", cert.KeyPath))

	return cert, nil
}

func (uc *CertUsecase) Update(ctx context.Context, req *request.CertUpdate) error {
	if req.Type == "upload" {
		cert := &Cert{Cert: req.Cert, Key: req.Key}
		if req.CertPath != "" {
			// 内容以文件为准，保存前先读取校验
			var err error
			if cert, err = uc.repo.Get(req.ID); err != nil {
				return err
			}
			cert.CertPath, cert.KeyPath = req.CertPath, req.KeyPath
			if err = uc.reload(ctx, cert, uc.progressReporter(nil)); err != nil {
				return err
			}
		} else {
			if req.AutoRenewal {
				return errors.New(uc.t.Get("upload certificate cannot be set to auto renewal"))
			}
			if _, err := uc.loadUploaded(cert); err != nil {
				return err
			}
		}
		req.Cert, req.Key, req.Domains = cert.Cert, cert.Key, cert.Domains
	}

	if err := uc.repo.Update(req); err != nil {
		return err
	}

	uc.log.Info(uc.t.Get("cert updated"), slog.String("type", OperationTypeCert), slog.Uint64("operator_id", OperatorID(ctx)), slog.Uint64("id", uint64(req.ID)), slog.Any("domains", req.Domains), slog.String("cert_type", req.Type), slog.Bool("auto_renewal", req.AutoRenewal), slog.Any("website_ids", req.WebsiteIDs), slog.String("cert_path", req.CertPath), slog.String("key_path", req.KeyPath))

	return nil
}

func (uc *CertUsecase) Delete(ctx context.Context, id uint) error {
	cert, err := uc.repo.Get(id)
	if err != nil {
		return err
	}

	if err = uc.repo.Delete(id); err != nil {
		return err
	}

	uc.log.Warn(uc.t.Get("cert deleted"), slog.String("type", OperationTypeCert), slog.Uint64("operator_id", OperatorID(ctx)), slog.Uint64("id", uint64(id)), slog.Any("domains", cert.Domains), slog.String("cert_type", cert.Type))

	return nil
}

func (uc *CertUsecase) Save(cert *Cert) error {
	return uc.repo.Save(cert)
}

func (uc *CertUsecase) ObtainAutoWithProgressCallback(
	ctx context.Context,
	id uint,
	progressCallback func(string),
) (*acme.Certificate, error) {
	report := uc.progressReporter(progressCallback)

	report(uc.t.Get("initializing ACME client"))
	cert, err := uc.repo.Get(id)
	if err != nil {
		return nil, err
	}

	client, err := uc.repo.GetClient(ctx, cert)
	if err != nil {
		return nil, err
	}

	if err = uc.prepareChallenge(client, cert, report); err != nil {
		return nil, err
	}

	report(uc.t.Get("issuing certificate, domains: %s", strings.Join(cert.Domains, ", ")))
	ssl, err := uc.issue(ctx, client, cert, report)
	if err != nil {
		return nil, err
	}

	uc.log.Info(uc.t.Get("cert obtained"), slog.String("type", OperationTypeCert), slog.Uint64("operator_id", OperatorID(ctx)), slog.Uint64("id", uint64(cert.ID)), slog.Any("domains", cert.Domains), slog.String("cert_type", cert.Type), slog.String("challenge", lo.Ternary(cert.DNS != nil, "dns", "http")), slog.Any("website_ids", cert.WebsiteIDs()))

	return ssl, nil
}

func (uc *CertUsecase) RenewWithProgressCallback(
	ctx context.Context,
	id uint,
	progressCallback func(string),
) (*acme.Certificate, error) {
	report := uc.progressReporter(progressCallback)

	cert, err := uc.repo.Get(id)
	if err != nil {
		return nil, err
	}

	// 上传的证书续签即重新读取文件
	if cert.Type == "upload" {
		return nil, uc.reload(ctx, cert, report)
	}

	report(uc.t.Get("preparing renewal"))
	client, err := uc.repo.GetClient(ctx, cert)
	if err != nil {
		return nil, err
	}

	if cert.CertURL == "" {
		return nil, errors.New(uc.t.Get("this certificate has not been obtained successfully and cannot be renewed"))
	}

	if err = uc.prepareChallenge(client, cert, report); err != nil {
		return nil, err
	}

	report(uc.t.Get("renewing certificate, domains: %s", strings.Join(cert.Domains, ", ")))
	ssl, err := uc.issue(ctx, client, cert, report)
	if err != nil {
		return nil, err
	}

	uc.summary.Count(DailyMetricCertRenew, "", 1)
	uc.log.Info(uc.t.Get("cert renewed"), slog.String("type", OperationTypeCert), slog.Uint64("operator_id", OperatorID(ctx)), slog.Uint64("id", uint64(cert.ID)), slog.Any("domains", cert.Domains), slog.Any("website_ids", cert.WebsiteIDs()))

	return ssl, nil
}

func (uc *CertUsecase) RefreshRenewalInfo(ctx context.Context, id uint) (mholtacme.RenewalInfo, error) {
	cert, err := uc.repo.Get(id)
	if err != nil {
		return mholtacme.RenewalInfo{}, err
	}
	client, err := uc.repo.GetClient(ctx, cert)
	if err != nil {
		return mholtacme.RenewalInfo{}, err
	}

	crt, err := pkgcert.ParseCert([]byte(cert.Cert))
	if err != nil {
		return mholtacme.RenewalInfo{}, err
	}

	infoCtx, cancel := context.WithTimeout(ctx, 1*time.Minute)
	defer cancel()
	renewInfo, err := client.GetRenewalInfo(infoCtx, crt)
	if err != nil {
		return mholtacme.RenewalInfo{}, err
	}

	cert.RenewalInfo = renewInfo
	if err = uc.repo.Save(cert); err != nil {
		return mholtacme.RenewalInfo{}, err
	}

	return renewInfo, nil
}

func (uc *CertUsecase) ObtainSelfSigned(ctx context.Context, id uint) error {
	cert, err := uc.repo.Get(id)
	if err != nil {
		return err
	}

	crt, key, err := uc.repo.GenerateSelfSigned(cert.Domains)
	if err != nil {
		return err
	}

	cert.Cert = string(crt)
	cert.Key = string(key)
	if err = uc.afterIssue(ctx, cert, uc.progressReporter(nil)); err != nil {
		return err
	}

	uc.log.Info(uc.t.Get("self-signed cert generated"), slog.String("type", OperationTypeCert), slog.Uint64("operator_id", OperatorID(ctx)), slog.Uint64("id", uint64(cert.ID)), slog.Any("domains", cert.Domains), slog.Any("website_ids", cert.WebsiteIDs()))

	return nil
}

func (uc *CertUsecase) ObtainPanel(
	ctx context.Context,
	account *CertAccount,
	domains []string,
) ([]byte, []byte, error) {
	names := domains
	if len(names) == 0 {
		var err error
		names, err = uc.setting.GetSlice(SettingKeyPublicIPs)
		if err != nil {
			return nil, nil, err
		}
		if len(names) == 0 {
			return nil, nil, errors.New(uc.t.Get("Please set the panel IP in settings first for ACME certificate generation"))
		}
	}

	webServer, _ := uc.setting.Get(SettingKeyWebserver)
	return uc.repo.ObtainPanel(ctx, account, names, webServer)
}

func (uc *CertUsecase) Deploy(ctx context.Context, id uint, websiteIDs []uint, enableHTTPS bool) error {
	cert, websites, err := uc.deploy(ctx, id, websiteIDs, enableHTTPS)
	if err != nil {
		return err
	}

	names := lo.Map(websites, func(website *Website, _ int) string {
		return website.Name
	})
	uc.log.Info(uc.t.Get("cert deployed"), slog.String("type", OperationTypeCert), slog.Uint64("operator_id", OperatorID(ctx)), slog.Uint64("id", uint64(cert.ID)), slog.Any("domains", cert.Domains), slog.Any("websites", names), slog.Any("website_ids", websiteIDs), slog.Bool("enable_https", enableHTTPS))

	return nil
}

// progressReporter 为 nil 回调返回空函数
func (uc *CertUsecase) progressReporter(callback func(string)) func(string) {
	if callback == nil {
		return func(string) {}
	}
	return callback
}

// loadUploaded 校验上传的证书并回填域名
func (uc *CertUsecase) loadUploaded(cert *Cert) (x509.Certificate, error) {
	if cert.CertPath != "" {
		crt, key, err := uc.repo.ReadCertFiles(cert.CertPath, cert.KeyPath)
		if err != nil {
			return x509.Certificate{}, errors.New(uc.t.Get("failed to read certificate files: %v", err))
		}
		cert.Cert, cert.Key = crt, key
	}

	info, err := pkgcert.ParseCert([]byte(cert.Cert))
	if err != nil {
		return x509.Certificate{}, errors.New(uc.t.Get("failed to parse certificate: %v", err))
	}
	key, err := pkgcert.ParseKey([]byte(cert.Key))
	if err != nil {
		return x509.Certificate{}, errors.New(uc.t.Get("failed to parse private key: %v", err))
	}
	// 不成对的证书部署后 Web 服务器会重载失败
	if !pkgcert.Match(info, key) {
		return x509.Certificate{}, errors.New(uc.t.Get("the private key does not match the certificate"))
	}
	cert.Domains = pkgcert.SANs(info)

	return info, nil
}

// reload 重新读取路径导入的证书，有变化才分发
func (uc *CertUsecase) reload(ctx context.Context, cert *Cert, report func(string)) error {
	if cert.CertPath == "" {
		return errors.New(uc.t.Get("this certificate was not imported from a path and cannot be renewed"))
	}

	report(uc.t.Get("reading certificate files"))
	oldCert, oldKey := cert.Cert, cert.Key
	info, err := uc.loadUploaded(cert)
	if err != nil {
		return err
	}
	if cert.Cert == oldCert && cert.Key == oldKey {
		report(uc.t.Get("certificate files have not changed"))
		return nil
	}
	if err = uc.afterIssue(ctx, cert, report); err != nil {
		return err
	}

	uc.log.Info(uc.t.Get("cert reloaded from files"), slog.String("type", OperationTypeCert), slog.Uint64("operator_id", OperatorID(ctx)), slog.Uint64("id", uint64(cert.ID)), slog.Any("domains", cert.Domains), slog.Time("not_after", info.NotAfter), slog.Any("website_ids", cert.WebsiteIDs()))

	return nil
}

// prepareChallenge 配置 ACME 验证方式
func (uc *CertUsecase) prepareChallenge(client *acme.Client, cert *Cert, report func(string)) error {
	if cert.DNS != nil {
		client.UseDns(cert.DNS.Type, cert.DNS.Data, cert.Alias, report)
		return nil
	}

	if len(cert.Websites) == 0 {
		return errors.New(uc.t.Get("this certificate is not associated with a website and cannot be obtained. You can try to obtain it manually"))
	}
	hasWildcard := slices.ContainsFunc(cert.Domains, func(d string) bool {
		return strings.Contains(d, "*")
	})
	if hasWildcard {
		return errors.New(uc.t.Get("wildcard domains cannot use HTTP verification"))
	}

	webServer, _ := uc.setting.Get(SettingKeyWebserver)
	d, err := webserver.Get(webserver.Type(webServer))
	if err != nil {
		return err
	}
	confs, fallback := uc.repo.HTTPConfs(cert, webServer)
	client.UseHTTP(confs, fallback, d)

	return nil
}

// issue 执行 ACME 签发并保存新证书
func (uc *CertUsecase) issue(
	ctx context.Context,
	client *acme.Client,
	cert *Cert,
	report func(string),
) (*acme.Certificate, error) {
	ssl, err := uc.obtain(ctx, client, cert)
	if err != nil {
		return nil, err
	}

	report(uc.t.Get("obtaining and saving certificate"))
	cert.RenewalInfo = *ssl.RenewalInfo
	cert.CertURL = ssl.URL
	cert.Cert = string(ssl.ChainPEM)
	cert.Key = string(ssl.PrivateKey)
	if err = uc.afterIssue(ctx, cert, report); err != nil {
		return nil, err
	}

	return &ssl, nil
}

// obtain 超时只覆盖 ACME 交互，不含部署与脚本
func (uc *CertUsecase) obtain(ctx context.Context, client *acme.Client, cert *Cert) (acme.Certificate, error) {
	obtainCtx, cancel := context.WithTimeout(ctx, 10*time.Minute)
	defer cancel()

	return client.ObtainCertificate(obtainCtx, cert.Domains, acme.KeyType(cert.Type))
}

// afterIssue 保存并分发新证书
func (uc *CertUsecase) afterIssue(ctx context.Context, cert *Cert, report func(string)) error {
	if err := uc.repo.Save(cert); err != nil {
		return err
	}

	if len(cert.Websites) > 0 {
		report(uc.t.Get("deploying certificate to website"))
		if _, _, err := uc.deploy(ctx, cert.ID, cert.WebsiteIDs(), false); err != nil {
			return err
		}
	}

	// 部署脚本与网站部署相互独立
	if err := uc.repo.RunScript(ctx, cert); err != nil {
		return err
	}
	uc.runCertHooks(ctx, cert)

	return nil
}

// deploy 部署证书到网站，不记操作日志
func (uc *CertUsecase) deploy(
	ctx context.Context,
	id uint,
	websiteIDs []uint,
	enableHTTPS bool,
) (*Cert, []*Website, error) {
	cert, err := uc.repo.Get(id)
	if err != nil {
		return nil, nil, err
	}

	if cert.Cert == "" || cert.Key == "" {
		return nil, nil, errors.New(uc.t.Get("this certificate has not been obtained successfully and cannot be deployed"))
	}

	websites, err := uc.repo.LoadWebsites(websiteIDs)
	if err != nil {
		return nil, nil, err
	}

	// 绑定后续签会自动部署到这些网站
	if err = uc.repo.BindWebsites(cert.ID, websiteIDs); err != nil {
		return nil, nil, err
	}

	webServer, webServerErr := uc.setting.Get(SettingKeyWebserver)
	tlsVersions, _ := uc.setting.GetSlice(SettingKeyWebsiteTLSVersions)
	listenIPv6, err := uc.setting.GetBool(SettingKeyWebsiteListenIPv6, false)
	if err != nil {
		return nil, nil, err
	}

	for _, website := range websites {
		configDir := filepath.Join(app.Root, "sites", website.Name, "config")
		certPath := filepath.Join(configDir, "fullchain.pem")
		keyPath := filepath.Join(configDir, "private.key")
		if err = uc.repo.WriteCertFiles(cert, certPath, keyPath); err != nil {
			return nil, nil, err
		}

		if enableHTTPS && !website.SSL {
			if webServerErr != nil {
				return nil, nil, webServerErr
			}
			if err = uc.repo.EnableWebsiteSSL(website, certPath, keyPath, webServer, tlsVersions, listenIPv6); err != nil {
				return nil, nil, err
			}
		}
	}

	// 配置已落盘，reload 不随请求取消
	if err = uc.repo.ReloadWebserver(context.WithoutCancel(ctx), webServer); err != nil {
		return nil, nil, err
	}

	return cert, websites, nil
}
