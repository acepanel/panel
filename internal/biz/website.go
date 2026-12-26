package biz

import (
	"context"
	"errors"
	"log/slog"
	"path/filepath"
	"slices"
	"strings"
	"time"

	"github.com/leonelquinteros/gotext"
	"github.com/samber/lo"
	"github.com/spf13/cast"
	"gorm.io/gorm"

	"github.com/acepanel/panel/v3/internal/request"
	"github.com/acepanel/panel/v3/pkg/acme"
	"github.com/acepanel/panel/v3/pkg/types"
)

type WebsiteType string

const (
	WebsiteTypeProxy  WebsiteType = "proxy"
	WebsiteTypePHP    WebsiteType = "php"
	WebsiteTypeStatic WebsiteType = "static"
)

type Website struct {
	ID        uint        `gorm:"primaryKey" json:"id"`
	Name      string      `gorm:"not null;default:'';unique" json:"name"`
	Type      WebsiteType `gorm:"not null;index;default:'static'" json:"type"`
	Status    bool        `gorm:"not null;default:true" json:"status"`
	Path      string      `gorm:"not null;default:''" json:"path"`
	SSL       bool        `gorm:"not null;default:false" json:"ssl"`
	CertID    uint        `gorm:"not null;index;default:0" json:"cert_id"`
	ProjectID uint        `gorm:"not null;index;default:0" json:"project_id"` // 0 为未绑定
	Remark    string      `gorm:"not null;default:''" json:"remark"`
	ExpireAt  *time.Time  `json:"expire_at"` // nil 为不限时
	CreatedAt time.Time   `json:"created_at"`
	UpdatedAt time.Time   `json:"updated_at"`

	CertExpire string   `gorm:"-:all" json:"cert_expire"`
	PHP        uint     `gorm:"-:all" json:"php"`
	Domains    []string `gorm:"-:all" json:"domains"`

	Cert *Cert `gorm:"foreignKey:CertID" json:"cert"`
}

type WebsiteRepo interface {
	GetRewrites() (map[string]string, error)
	GetDefaultConfig() (*request.WebsiteDefaultConfig, error)
	UpdateDefaultConfig(ctx context.Context, req *request.WebsiteDefaultConfig) error
	// GetDefaultSite 返回 0 表示内置默认页
	GetDefaultSite() (uint, error)
	// UpdateDefaultSite id 为 0 时返回 nil
	UpdateDefaultSite(ctx context.Context, id uint) (*Website, error)
	Count() (int64, error)
	Get(id uint) (*types.WebsiteSetting, error)
	GetByName(name string) (*types.WebsiteSetting, error)
	List(typ, keyword string, projectID, page, limit uint) ([]*Website, int64, error)
	// All 只查库，不读证书和 vhost 配置
	All() ([]*Website, error)
	Create(ctx context.Context, req *request.WebsiteCreate) (*Website, error)
	Update(ctx context.Context, req *request.WebsiteUpdate) (*Website, error)
	SwitchType(ctx context.Context, req *request.WebsiteSwitchType) (*Website, error)
	GetForDelete(id uint) (*Website, error)
	RemoveFiles(ctx context.Context, name string, removePath bool) error
	Delete(website *Website) error
	ReloadWebServer(ctx context.Context) error
	UpdateRemark(id uint, remark string) error
	ResetConfig(ctx context.Context, id uint) error
	Rebuild(ctx context.Context, website *Website) (bool, []string, error)
	RebuildPHPMyAdmin() (bool, error)
	UpdateStatus(ctx context.Context, id uint, status bool) error
	UpdateExpireAt(id uint, expireAt *time.Time) error
	UpdateCert(ctx context.Context, req *request.WebsiteUpdateCert) error
	UpdateProject(id, projectID uint) error
	UnbindProject(projectID uint) error
}

type WebsiteUsecase struct {
	repo           WebsiteRepo
	log            *slog.Logger
	t              *gotext.Locale
	cert           *CertUsecase
	certAccount    *CertAccountUsecase
	database       *DatabaseUsecase
	databaseUser   *DatabaseUserUsecase
	databaseServer DatabaseServerRepo
	tamper         *TamperUsecase
	stat           *WebsiteStatUsecase
}

func NewWebsiteUsecase(
	certAccountUsecase *CertAccountUsecase,
	certUsecase *CertUsecase,
	databaseUsecase *DatabaseUsecase,
	databaseUserUsecase *DatabaseUserUsecase,
	tamperUsecase *TamperUsecase,
	websiteStatUsecase *WebsiteStatUsecase,
	t *gotext.Locale,
	log *slog.Logger,
	databaseServerRepo DatabaseServerRepo,
	websiteRepo WebsiteRepo,
) *WebsiteUsecase {
	return &WebsiteUsecase{
		repo:           websiteRepo,
		log:            log,
		t:              t,
		cert:           certUsecase,
		certAccount:    certAccountUsecase,
		database:       databaseUsecase,
		databaseUser:   databaseUserUsecase,
		databaseServer: databaseServerRepo,
		tamper:         tamperUsecase,
		stat:           websiteStatUsecase,
	}
}

func (uc *WebsiteUsecase) GetRewrites() (map[string]string, error) {
	return uc.repo.GetRewrites()
}

func (uc *WebsiteUsecase) GetDefaultConfig() (*request.WebsiteDefaultConfig, error) {
	return uc.repo.GetDefaultConfig()
}

func (uc *WebsiteUsecase) UpdateDefaultConfig(ctx context.Context, req *request.WebsiteDefaultConfig) error {
	if err := uc.repo.UpdateDefaultConfig(ctx, req); err != nil {
		return err
	}

	uc.log.Info(uc.t.Get("website default config saved"), slog.String("type", OperationTypeWebsite), slog.Uint64("operator_id", OperatorID(ctx)), slog.Any("tls_versions", req.TLSVersions), slog.Bool("listen_ipv6", req.ListenIPv6), slog.Bool("custom_not_found", req.NotFound != ""))

	return nil
}

// GetDefaultSite 返回 0 表示内置默认页
func (uc *WebsiteUsecase) GetDefaultSite() (uint, error) {
	return uc.repo.GetDefaultSite()
}

// UpdateDefaultSite 切换默认站点，0 为内置页
func (uc *WebsiteUsecase) UpdateDefaultSite(ctx context.Context, id uint) error {
	website, err := uc.repo.UpdateDefaultSite(ctx, id)
	if err != nil {
		return err
	}

	uc.log.Info(uc.t.Get("website default site updated"), slog.String("type", OperationTypeWebsite), slog.Uint64("operator_id", OperatorID(ctx)), slog.Uint64("id", uint64(id)), slog.String("name", lo.FromPtr(website).Name))

	return nil
}

func (uc *WebsiteUsecase) Count() (int64, error) {
	return uc.repo.Count()
}

func (uc *WebsiteUsecase) Get(id uint) (*types.WebsiteSetting, error) {
	return uc.repo.Get(id)
}

func (uc *WebsiteUsecase) GetByName(name string) (*types.WebsiteSetting, error) {
	return uc.repo.GetByName(name)
}

func (uc *WebsiteUsecase) List(typ, keyword string, projectID, page, limit uint) ([]*Website, int64, error) {
	return uc.repo.List(typ, keyword, projectID, page, limit)
}

func (uc *WebsiteUsecase) All() ([]*Website, error) {
	return uc.repo.All()
}

func (uc *WebsiteUsecase) Create(ctx context.Context, req *request.WebsiteCreate) (*Website, []string, error) {
	w, err := uc.repo.Create(ctx, req)
	if err != nil {
		return nil, nil, err
	}

	var warnings []string
	if err = uc.repo.ReloadWebServer(ctx); err != nil {
		warnings = append(warnings, uc.t.Get("failed to reload web server: %v", err))
	}
	if req.DB {
		if err = uc.createDatabase(ctx, req); err != nil {
			warnings = append(warnings, uc.t.Get("failed to create database: %v", err))
		}
	}

	uc.log.Info(uc.t.Get("website created"), slog.String("type", OperationTypeWebsite), slog.Uint64("operator_id", OperatorID(ctx)), slog.Uint64("id", uint64(w.ID)), slog.String("name", req.Name), slog.String("website_type", req.Type), slog.Any("domains", req.Domains), slog.String("path", req.Path), slog.Bool("db", req.DB), slog.String("db_name", lo.Ternary(req.DB, req.DBName, "")))

	return w, warnings, nil
}

func (uc *WebsiteUsecase) Update(ctx context.Context, req *request.WebsiteUpdate) error {
	website, err := uc.repo.Update(ctx, req)
	if err != nil {
		return err
	}

	uc.log.Info(uc.t.Get("website updated"), slog.String("type", OperationTypeWebsite), slog.Uint64("operator_id", OperatorID(ctx)), slog.Uint64("id", uint64(req.ID)), slog.String("name", website.Name), slog.Any("domains", req.Domains), slog.String("path", req.Path), slog.String("root", req.Root), slog.Bool("ssl", req.SSL), slog.Uint64("php", uint64(req.PHP)))

	return uc.repo.ReloadWebServer(ctx)
}

func (uc *WebsiteUsecase) SwitchType(ctx context.Context, req *request.WebsiteSwitchType) error {
	website, err := uc.repo.SwitchType(ctx, req)
	if err != nil {
		return err
	}

	uc.log.Info(uc.t.Get("website type switched"), slog.String("type", OperationTypeWebsite), slog.Uint64("operator_id", OperatorID(ctx)), slog.Uint64("id", uint64(req.ID)), slog.String("name", website.Name), slog.String("website_type", req.Type), slog.Uint64("php", uint64(req.PHP)), slog.String("proxy", req.Proxy))

	return nil
}

func (uc *WebsiteUsecase) Delete(ctx context.Context, req *request.WebsiteDelete) error {
	website, err := uc.repo.GetForDelete(req.ID)
	if err != nil {
		return err
	}

	// 删除过程不随请求取消而中断
	ctx = context.WithoutCancel(ctx)

	if req.Path && website.Path != "" {
		if rules, listErr := uc.tamper.ListRules(); listErr == nil {
			cleaned := filepath.Clean(website.Path)
			for _, rule := range rules {
				if rule.Path != "" && filepath.Clean(rule.Path) == cleaned {
					_ = uc.tamper.deleteRule(rule.ID)
				}
			}
		}
	}

	_ = uc.repo.RemoveFiles(ctx, website.Name, req.Path)
	if req.DB {
		for _, server := range []string{"local_mysql", "local_postgresql"} {
			target, err := uc.databaseServer.FindByName(server)
			if err != nil {
				continue
			}
			databases, _ := uc.database.databasesOf(ctx, target)
			for _, name := range uc.databaseNames(website.Name) {
				if lo.ContainsBy(databases, func(database *Database) bool { return database.Name == name }) {
					_ = uc.database.Delete(ctx, target.ID, name)
				}
				_ = uc.databaseUser.DeleteByName(ctx, target.ID, name)
			}
		}
	}

	if err = uc.repo.Delete(website); err != nil {
		return err
	}

	uc.log.Warn(uc.t.Get("website deleted"), slog.String("type", OperationTypeWebsite), slog.Uint64("operator_id", OperatorID(ctx)), slog.Uint64("id", uint64(req.ID)), slog.String("name", website.Name), slog.String("path", website.Path), slog.Bool("remove_path", req.Path), slog.Bool("remove_db", req.DB))

	// 统计须在 reload 之后清理
	err = uc.repo.ReloadWebServer(ctx)
	_ = uc.stat.DeleteBySite(website.Name)

	return err
}

func (uc *WebsiteUsecase) UpdateRemark(ctx context.Context, id uint, remark string) error {
	website, err := uc.repo.GetForDelete(id)
	if err != nil {
		return err
	}
	if err = uc.repo.UpdateRemark(id, remark); err != nil {
		return err
	}

	uc.log.Info(uc.t.Get("website remark updated"), slog.String("type", OperationTypeWebsite), slog.Uint64("operator_id", OperatorID(ctx)), slog.Uint64("id", uint64(id)), slog.String("name", website.Name), slog.String("remark", remark))

	return nil
}

func (uc *WebsiteUsecase) ResetConfig(ctx context.Context, id uint) error {
	website, err := uc.repo.GetForDelete(id)
	if err != nil {
		return err
	}
	if err = uc.repo.ResetConfig(ctx, id); err != nil {
		return err
	}

	uc.log.Info(uc.t.Get("website config reset"), slog.String("type", OperationTypeWebsite), slog.Uint64("operator_id", OperatorID(ctx)), slog.Uint64("id", uint64(id)), slog.String("name", website.Name))

	return nil
}

// Rebuild 按当前 Web 服务器重建站点配置
func (uc *WebsiteUsecase) Rebuild(ctx context.Context, website *Website) (bool, []string, error) {
	return uc.repo.Rebuild(ctx, website)
}

// RebuildPHPMyAdmin 按当前 Web 服务器重建配置
func (uc *WebsiteUsecase) RebuildPHPMyAdmin() (bool, error) {
	return uc.repo.RebuildPHPMyAdmin()
}

func (uc *WebsiteUsecase) UpdateStatus(ctx context.Context, id uint, status bool) error {
	website, err := uc.repo.GetForDelete(id)
	if err != nil {
		return err
	}
	if err = uc.repo.UpdateStatus(ctx, id, status); err != nil {
		return err
	}

	uc.log.Info(uc.t.Get("website status updated"), slog.String("type", OperationTypeWebsite), slog.Uint64("operator_id", OperatorID(ctx)), slog.Uint64("id", uint64(id)), slog.String("name", website.Name), slog.Bool("status", status))

	return nil
}

func (uc *WebsiteUsecase) UpdateExpireAt(ctx context.Context, id uint, expireAt *time.Time) error {
	website, err := uc.repo.GetForDelete(id)
	if err != nil {
		return err
	}
	if err = uc.repo.UpdateExpireAt(id, expireAt); err != nil {
		return err
	}

	var expire string
	if expireAt != nil {
		expire = expireAt.Format(time.DateTime)
	}
	uc.log.Info(uc.t.Get("website expire time updated"), slog.String("type", OperationTypeWebsite), slog.Uint64("operator_id", OperatorID(ctx)), slog.Uint64("id", uint64(id)), slog.String("name", website.Name), slog.String("expire_at", expire))

	return nil
}

func (uc *WebsiteUsecase) UpdateCert(ctx context.Context, req *request.WebsiteUpdateCert) error {
	if err := uc.repo.UpdateCert(ctx, req); err != nil {
		return err
	}

	uc.log.Info(uc.t.Get("website cert updated"), slog.String("type", OperationTypeWebsite), slog.Uint64("operator_id", OperatorID(ctx)), slog.String("name", req.Name))

	return nil
}

// UpdateProject projectID 为 0 时解绑
func (uc *WebsiteUsecase) UpdateProject(ctx context.Context, id, projectID uint) error {
	website, err := uc.repo.GetForDelete(id)
	if err != nil {
		return err
	}
	if err = uc.repo.UpdateProject(id, projectID); err != nil {
		return err
	}

	uc.log.Info(uc.t.Get("website project updated"), slog.String("type", OperationTypeWebsite), slog.Uint64("operator_id", OperatorID(ctx)), slog.Uint64("id", uint64(id)), slog.String("name", website.Name), slog.Uint64("project_id", uint64(projectID)))

	return nil
}

// ReleaseProject 删除或解绑项目下的网站
func (uc *WebsiteUsecase) ReleaseProject(ctx context.Context, projectID uint, remove bool) error {
	if !remove {
		return uc.repo.UnbindProject(projectID)
	}

	websites, _, err := uc.repo.List("all", "", projectID, 1, 10000)
	if err != nil {
		return err
	}
	for _, website := range websites {
		if err = uc.Delete(ctx, &request.WebsiteDelete{ID: website.ID, Path: true}); err != nil {
			return err
		}
	}

	return nil
}

func (uc *WebsiteUsecase) ObtainCert(ctx context.Context, id uint, dnsID uint) error {
	website, err := uc.repo.Get(id)
	if err != nil {
		return err
	}

	// 泛域名必须使用 DNS 验证
	hasWildcard := slices.ContainsFunc(website.Domains, func(d string) bool {
		return strings.Contains(d, "*")
	})
	if hasWildcard && dnsID == 0 {
		return errors.New(uc.t.Get("wildcard domains require DNS verification, please select a DNS provider"))
	}

	cert, err := uc.cert.GetByWebsite(website.ID)
	if err != nil && !errors.Is(err, gorm.ErrRecordNotFound) {
		return err
	}
	var prevID uint
	if err == nil {
		prevID = cert.ID
	}
	// 只复用本站专属且可签发的证书
	reuse := err == nil && cert.Type != "upload" && cert.Account != nil && len(cert.Websites) == 1
	if reuse {
		cert.Domains = website.Domains
		// 前端不传 DNS 时沿用原验证方式
		if dnsID != 0 {
			cert.DNSID = dnsID
		}
		if err = uc.cert.Save(cert); err != nil {
			return err
		}
	} else {
		var account *CertAccount
		if account, err = uc.certAccount.GetDefault(ctx, cast.ToUint(ctx.Value("user_id"))); err != nil {
			return err
		}
		// HTTP 验证需要证书先绑定本站
		cert, err = uc.cert.repo.Create(&request.CertCreate{
			Type:        string(acme.KeyP384),
			Domains:     website.Domains,
			AutoRenewal: true,
			AccountID:   account.ID,
			DNSID:       dnsID,
			WebsiteIDs:  []uint{website.ID},
		})
		if err != nil {
			return err
		}
	}

	if _, err = uc.cert.ObtainAutoWithProgressCallback(ctx, cert.ID, nil); err != nil {
		if !reuse {
			if discardErr := uc.discardCert(website.ID, cert.ID, prevID); discardErr != nil {
				uc.log.Warn(uc.t.Get("failed to discard unissued website cert"), slog.String("type", OperationTypeWebsite), slog.Uint64("operator_id", OperatorID(ctx)), slog.Uint64("id", uint64(website.ID)), slog.Uint64("cert_id", uint64(cert.ID)), slog.Any("err", discardErr))
			}
		}
		return err
	}

	_, _, err = uc.cert.deploy(ctx, cert.ID, []uint{website.ID}, true)
	return err
}

// discardCert 删除未签出的新证书并把网站绑回原证书
func (uc *WebsiteUsecase) discardCert(websiteID, certID, prevID uint) error {
	cert, err := uc.cert.repo.Get(certID)
	if err != nil {
		return err
	}
	// 已签出的证书不能撤销
	if cert.Cert != "" {
		return nil
	}
	// 只还原仍绑定新证书的网站
	if err = uc.cert.repo.RebindWebsite(websiteID, certID, prevID); err != nil {
		return err
	}
	return uc.cert.repo.Delete(certID)
}

// databaseNames 返回网站的同名数据库，创建网站时默认把点和连字符换成下划线
func (uc *WebsiteUsecase) databaseNames(website string) []string {
	name := strings.NewReplacer(".", "_", "-", "_").Replace(website)
	return lo.Uniq([]string{website, lo.Substring(name, 0, 32)})
}

func (uc *WebsiteUsecase) createDatabase(ctx context.Context, req *request.WebsiteCreate) error {
	name := "local_" + req.DBType
	server, err := uc.databaseServer.FindByName(name)
	if err != nil {
		return errors.New(uc.t.Get("can't find %s database server, add it with the acepanel database add-server command", name))
	}
	return uc.database.Create(ctx, &request.DatabaseCreate{
		ServerID:   server.ID,
		Name:       req.DBName,
		CreateUser: true,
		Username:   req.DBUser,
		Password:   req.DBPassword,
		Host:       "localhost",
		Comment:    "website " + req.Name,
	})
}
