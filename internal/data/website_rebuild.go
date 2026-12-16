package data

import (
	"context"
	"errors"
	"fmt"
	"net"
	"os"
	"path/filepath"
	"slices"
	"strings"
	"time"

	"github.com/samber/lo"
	"github.com/spf13/cast"

	"github.com/acepanel/panel/v3/internal/app"
	"github.com/acepanel/panel/v3/internal/biz"
	"github.com/acepanel/panel/v3/internal/request"
	"github.com/acepanel/panel/v3/pkg/io"
	"github.com/acepanel/panel/v3/pkg/shell"
	"github.com/acepanel/panel/v3/pkg/types"
	"github.com/acepanel/panel/v3/pkg/webserver"
	webservertypes "github.com/acepanel/panel/v3/pkg/webserver/types"
)

// configBackup 重建前的配置快照
type configBackup struct {
	website       biz.Website
	configDir     string
	backupDir     string
	userIni       string
	userIniData   []byte
	userIniExists bool
	openBasedir   bool
}

func (r *websiteRepo) SwitchType(ctx context.Context, req *request.WebsiteSwitchType) (*biz.Website, error) {
	website := new(biz.Website)
	if err := r.db.Where("id", req.ID).First(website).Error; err != nil {
		return nil, err
	}

	targetType := biz.WebsiteType(req.Type)
	if targetType == website.Type {
		return nil, errors.New(r.t.Get("website type is unchanged"))
	}

	setting, err := r.Get(req.ID)
	if err != nil {
		return nil, err
	}
	d, err := r.dialect()
	if err != nil {
		return nil, err
	}

	update := r.switchTypeUpdate(d, website.Type, targetType, req, setting)

	backup, err := r.backupConfig(website, setting, "switch")
	if err != nil {
		return nil, err
	}
	// 回滚不随请求取消，避免配置停在中间态
	restoreCtx := context.WithoutCancel(ctx)

	oldType := website.Type
	website.Type = targetType
	if err = r.rebuildVhost(ctx, d, website, update); err != nil {
		return nil, r.restoreConfig(restoreCtx, backup, err)
	}

	if oldType == biz.WebsiteTypePHP && targetType != biz.WebsiteTypePHP && setting.OpenBasedir {
		if err = io.Remove(backup.userIni); err != nil {
			return nil, r.restoreConfig(restoreCtx, backup, err)
		}
	}
	if err = r.ReloadWebServer(ctx); err != nil {
		err = r.restoreConfig(restoreCtx, backup, err)
		return nil, errors.Join(err, r.ReloadWebServer(restoreCtx))
	}

	_ = io.Remove(backup.backupDir)
	return website, nil
}

func (r *websiteRepo) ResetConfig(ctx context.Context, id uint) error {
	website := new(biz.Website)
	if err := r.db.Where("id", id).First(&website).Error; err != nil {
		return err
	}

	d, err := r.dialect()
	if err != nil {
		return err
	}

	setting, err := r.Get(id)
	if err != nil {
		return err
	}
	listens := lo.Filter(setting.Listens, func(listen webservertypes.Listen, _ int) bool {
		if slices.Contains(listen.Args, "ssl") || slices.Contains(listen.Args, "quic") {
			return false
		}
		port := listen.Address
		if strings.Contains(listen.Address, ":") {
			if _, parsedPort, splitErr := net.SplitHostPort(listen.Address); splitErr == nil {
				port = parsedPort
			}
		}
		return !website.SSL || port != "443"
	})
	if len(listens) == 0 {
		listens = []webservertypes.Listen{{Address: "80"}}
	}

	update := &request.WebsiteUpdate{
		ID:          website.ID,
		Listens:     listens,
		Domains:     setting.Domains,
		Path:        website.Path,
		Root:        setting.Root,
		Index:       []string{"index.html"},
		SSL:         false,
		StatEnabled: d.Features().Stat,
		AccessLog:   filepath.Join(app.Root, "sites", website.Name, "log", "access.log"),
		ErrorLog:    filepath.Join(app.Root, "sites", website.Name, "log", "error.log"),
	}
	switch website.Type {
	case biz.WebsiteTypePHP:
		update.Index = []string{"index.php", "index.html"}
		update.PHP = setting.PHP
		update.OpenBasedir = true
	case biz.WebsiteTypeProxy:
		update.Upstreams = setting.Upstreams
		if len(setting.Proxies) > 0 && setting.Proxies[0].Pass != "" {
			update.Proxies = []webservertypes.Proxy{{
				Location: "^~ /",
				Pass:     setting.Proxies[0].Pass,
				Host:     webservertypes.DefaultProxyHost(setting.Proxies[0].Pass, setting.Upstreams),
			}}
		}
	default:
	}

	// 配置目录被删除重建，这段不可取消
	resetCtx := context.WithoutCancel(ctx)
	backup, err := r.backupConfig(website, setting, "reset")
	if err != nil {
		return err
	}
	if website.Type == biz.WebsiteTypePHP {
		if err = io.Remove(backup.userIni); err != nil {
			return r.restoreConfig(resetCtx, backup, err)
		}
	}

	website.Status = true
	if err = r.rebuildVhost(resetCtx, d, website, update); err != nil {
		return r.restoreConfig(resetCtx, backup, err)
	}
	if err = io.ChmodR(resetCtx, backup.configDir, 0600); err != nil {
		return r.restoreConfig(resetCtx, backup, err)
	}
	_ = io.Remove(backup.backupDir)

	return r.ReloadWebServer(resetCtx)
}

// Rebuild 为当前 Web 服务器重建站点配置
func (r *websiteRepo) Rebuild(ctx context.Context, website *biz.Website) (bool, []string, error) {
	d, err := r.dialect()
	if err != nil {
		return false, nil, err
	}
	configDir := filepath.Join(app.Root, "sites", website.Name, "config")
	source, ok := r.sourceDialect(configDir)
	if !ok || source.Type == d.Type {
		return false, nil, nil
	}

	oldVhost, err := newVhost(source, website)
	if err != nil {
		return false, nil, err
	}
	setting, err := r.loadSetting(website, oldVhost)
	if err != nil {
		return false, nil, err
	}

	// 目标不支持的 IPv6 监听直接丢弃
	listens := setting.Listens
	if !d.Features().IPv6Listen {
		listens = lo.Filter(listens, func(listen webservertypes.Listen, _ int) bool {
			return !strings.HasPrefix(listen.Address, "[")
		})
	}
	if len(listens) == 0 {
		listens = []webservertypes.Listen{{Address: "80"}}
	}
	customProxy := false
	for i := range setting.Proxies {
		customProxy = customProxy || setting.Proxies[i].Custom != ""
		setting.Proxies[i].Custom = ""
	}
	index := setting.Index
	if len(index) == 0 {
		index = []string{"index.html"}
		if website.Type == biz.WebsiteTypePHP {
			index = []string{"index.php", "index.html"}
		}
	}
	update := r.carryOverUpdate(setting)
	update.Listens = listens
	update.Index = index
	update.PHP = setting.PHP
	update.OpenBasedir = setting.OpenBasedir
	update.Proxies = setting.Proxies
	update.StatEnabled = d.Features().Stat

	// 伪静态、自定义配置、限流与真实 IP 不跨服务器迁移
	var notes []string
	// 两边都把伪静态写在 .htaccess 时规则原样可用
	rewriteLost := setting.Rewrite != "" && (!source.Features().Htaccess || !d.Features().Htaccess)
	if rewriteLost || len(setting.CustomConfigs) > 0 || customProxy || setting.RateLimit != nil || setting.RealIP != nil {
		notes = append(notes, r.t.Get("rewrite rules, custom configs, rate limit and real IP settings are not migrated"))
	}

	backup, err := r.backupConfig(website, setting, "rebuild")
	if err != nil {
		return false, nil, err
	}
	if err = r.rebuildVhost(ctx, d, website, update); err != nil {
		return false, nil, r.restoreConfig(context.WithoutCancel(ctx), backup, err)
	}

	_ = io.Remove(backup.backupDir)
	return true, notes, nil
}

// RebuildPHPMyAdmin 沿用原端口重建 phpMyAdmin 站点
func (r *websiteRepo) RebuildPHPMyAdmin() (bool, error) {
	d, err := r.dialect()
	if err != nil {
		return false, err
	}
	configDir := filepath.Join(app.Root, "sites", "phpmyadmin", "config")
	source, ok := r.sourceDialect(configDir)
	if !ok || source.Type == d.Type {
		return false, nil
	}

	// 无 PHP 时站点会把源码当静态文件输出
	php := r.latestPHP()
	if php == 0 {
		return false, errors.New(r.t.Get("PHP is not installed"))
	}
	oldVhost, err := source.NewPHPVhost(configDir)
	if err != nil {
		return false, err
	}
	listens := lo.Map(r.listenPorts(oldVhost.Listen()), func(port string, _ int) webservertypes.Listen {
		return webservertypes.Listen{Address: port}
	})

	if err = io.Remove(configDir); err != nil {
		return false, err
	}
	if err = r.makeConfigDirs(configDir); err != nil {
		return false, err
	}
	vhost, err := d.NewPHPVhost(configDir)
	if err != nil {
		return false, err
	}
	// 站点无域名，以默认站点接收请求，路径须与安装脚本一致
	logFile := filepath.Join(filepath.Dir(configDir), "log", "phpmyadmin.log")
	if err = errors.Join(
		vhost.SetListen(listens),
		vhost.SetDefault(true),
		vhost.SetRoot(filepath.Join(app.Root, "server", "phpmyadmin")),
		vhost.SetIndex([]string{"index.php"}),
		vhost.SetPHP(php),
		vhost.SetAccessLog(logFile),
		vhost.SetErrorLog(logFile),
	); err != nil {
		return false, err
	}
	if err = vhost.Save(); err != nil {
		return false, err
	}

	return true, nil
}

// sourceDialect 按最新的主配置文件识别原 Web 服务器
func (r *websiteRepo) sourceDialect(configDir string) (webserver.Dialect, bool) {
	var latest webserver.Dialect
	var modTime time.Time
	for _, t := range webserver.Types() {
		d, err := webserver.Get(t)
		if err != nil {
			continue
		}
		info, err := os.Stat(filepath.Join(configDir, d.ConfigFile()))
		if err != nil || (!modTime.IsZero() && !info.ModTime().After(modTime)) {
			continue
		}
		latest, modTime = d, info.ModTime()
	}

	return latest, !modTime.IsZero()
}

// latestPHP 返回已安装的最高 PHP 版本，无则为 0
func (r *websiteRepo) latestPHP() uint {
	bins, _ := filepath.Glob(filepath.Join(app.Root, "server", "php", "*", "bin", "php"))
	return lo.Max(lo.Map(bins, func(bin string, _ int) uint {
		return cast.ToUint(filepath.Base(filepath.Dir(filepath.Dir(bin))))
	}))
}

// switchTypeUpdate 组装类型切换后的更新请求
func (r *websiteRepo) switchTypeUpdate(
	d webserver.Dialect,
	oldType, targetType biz.WebsiteType,
	req *request.WebsiteSwitchType,
	setting *types.WebsiteSetting,
) *request.WebsiteUpdate {
	update := r.carryOverUpdate(setting)
	update.Listens = setting.Listens
	update.Index = []string{"index.html"}
	update.StatEnabled = setting.StatEnabled
	update.AccessLog = setting.AccessLog
	update.ErrorLog = setting.ErrorLog
	update.RateLimit = setting.RateLimit
	update.RealIP = setting.RealIP
	defaultSPA := strings.TrimSpace(d.SPAConf())
	update.CustomConfigs = lo.FilterMap(setting.CustomConfigs, func(config types.WebsiteCustomConfig, _ int) (request.WebsiteCustomConfig, bool) {
		// 丢弃静态专属的 site/spa 和遗留的默认 SPA
		if isSiteSPAConfig(config.Scope, config.Name) &&
			(oldType == biz.WebsiteTypeStatic || (targetType == biz.WebsiteTypeProxy && strings.TrimSpace(config.Content) == defaultSPA)) {
			return request.WebsiteCustomConfig{}, false
		}
		return request.WebsiteCustomConfig{
			Name:    config.Name,
			Scope:   config.Scope,
			Content: config.Content,
		}, true
	})
	switch targetType {
	case biz.WebsiteTypePHP:
		update.Index = []string{"index.php", "index.html"}
		update.PHP = req.PHP
		update.OpenBasedir = true
	case biz.WebsiteTypeProxy:
		update.Proxies = []webservertypes.Proxy{{
			Location: "^~ /",
			Pass:     req.Proxy,
			Host:     webservertypes.DefaultProxyHost(req.Proxy, setting.Upstreams),
		}}
	default:
		// 静态站点沿用默认配置
	}
	// 静态与 PHP 互切时保留原有反代规则
	if oldType != biz.WebsiteTypeProxy && targetType != biz.WebsiteTypeProxy {
		update.Proxies = setting.Proxies
	}
	return update
}

// carryOverUpdate 返回切换与重建共用的设置
func (r *websiteRepo) carryOverUpdate(setting *types.WebsiteSetting) *request.WebsiteUpdate {
	return &request.WebsiteUpdate{
		ID:           setting.ID,
		Domains:      setting.Domains,
		Path:         setting.Path,
		Root:         setting.Root,
		SSL:          setting.SSL,
		SSLCert:      setting.SSLCert,
		SSLKey:       setting.SSLKey,
		HSTS:         setting.HSTS,
		OCSP:         setting.OCSP,
		HTTPRedirect: setting.HTTPRedirect,
		SSLProtocols: setting.SSLProtocols,
		Upstreams:    setting.Upstreams,
		Redirects:    setting.Redirects,
		BasicAuth:    setting.BasicAuth,
	}
}

// backupConfig 备份并清空配置目录，须先读出 setting
func (r *websiteRepo) backupConfig(
	website *biz.Website,
	setting *types.WebsiteSetting,
	tag string,
) (*configBackup, error) {
	configDir := filepath.Join(app.Root, "sites", website.Name, "config")
	backup := &configBackup{
		website:     *website,
		configDir:   configDir,
		backupDir:   fmt.Sprintf("%s.%s-backup-%d", configDir, tag, time.Now().UnixNano()),
		userIni:     filepath.Join(setting.Root, ".user.ini"),
		openBasedir: setting.OpenBasedir,
	}

	data, err := os.ReadFile(backup.userIni)
	if err != nil && !os.IsNotExist(err) {
		return nil, err
	}
	backup.userIniData, backup.userIniExists = data, err == nil

	if err = os.Rename(configDir, backup.backupDir); err != nil {
		return nil, err
	}
	if err = r.makeConfigDirs(configDir); err != nil {
		return nil, errors.Join(err, io.Remove(configDir), os.Rename(backup.backupDir, configDir))
	}

	return backup, nil
}

// restoreConfig 按快照还原，返回合并后的错误
func (r *websiteRepo) restoreConfig(ctx context.Context, backup *configBackup, cause error) error {
	err := errors.Join(
		cause,
		io.Remove(backup.configDir),
		os.Rename(backup.backupDir, backup.configDir),
		r.db.Model(&biz.Website{}).Where("id = ?", backup.website.ID).UpdateColumns(map[string]any{
			"type":       backup.website.Type,
			"status":     backup.website.Status,
			"path":       backup.website.Path,
			"ssl":        backup.website.SSL,
			"cert_id":    backup.website.CertID,
			"updated_at": backup.website.UpdatedAt,
		}).Error,
		io.Remove(backup.userIni),
	)
	if backup.userIniExists {
		err = errors.Join(err, io.Write(backup.userIni, string(backup.userIniData), 0644))
		if backup.openBasedir {
			_, attrErr := shell.Execf(ctx, `chattr +i '%s'`, backup.userIni)
			err = errors.Join(err, attrErr)
		}
	}

	return err
}

// rebuildVhost 在空配置目录中重建 vhost
func (r *websiteRepo) rebuildVhost(
	ctx context.Context,
	d webserver.Dialect,
	website *biz.Website,
	update *request.WebsiteUpdate,
) error {
	// 默认 SPA 回退并入自定义配置统一编号，避免撞号
	if website.Type == biz.WebsiteTypeStatic && !slices.ContainsFunc(update.CustomConfigs, func(cfg request.WebsiteCustomConfig) bool {
		return isSiteSPAConfig(cfg.Scope, cfg.Name)
	}) {
		update.CustomConfigs = append([]request.WebsiteCustomConfig{{
			Name:    spaCustomConfigName,
			Scope:   string(webservertypes.ScopeSite),
			Content: d.SPAConf(),
		}}, update.CustomConfigs...)
	}
	if err := r.applyUpdate(ctx, update, website); err != nil {
		return err
	}

	vhost, err := newVhost(d, website)
	if err != nil {
		return err
	}
	if err = vhost.SetConfig("001-acme.conf", webservertypes.ScopeSite, ""); err != nil {
		return err
	}
	if err = r.writeTypeConfigs(d, vhost, website); err != nil {
		return err
	}
	if err = vhost.SetEnable(website.Status); err != nil {
		return err
	}

	return vhost.Save()
}
