package phpmyadmin

import (
	"context"
	"crypto/tls"
	"errors"
	"fmt"
	"html"
	stdio "io"
	"log/slog"
	"net/http"
	"net/url"
	"os"
	"path/filepath"
	"regexp"
	"slices"
	"strings"
	"time"

	"github.com/go-chi/chi/v5"
	"github.com/leonelquinteros/gotext"
	"github.com/libtnb/utils/str"
	"github.com/samber/lo"
	"github.com/spf13/cast"

	"github.com/acepanel/panel/v3/internal/app"
	"github.com/acepanel/panel/v3/internal/apps/common"
	"github.com/acepanel/panel/v3/internal/biz"
	"github.com/acepanel/panel/v3/internal/service"
	"github.com/acepanel/panel/v3/pkg/config"
	"github.com/acepanel/panel/v3/pkg/firewall"
	"github.com/acepanel/panel/v3/pkg/io"
	"github.com/acepanel/panel/v3/pkg/systemctl"
	"github.com/acepanel/panel/v3/pkg/types"
	"github.com/acepanel/panel/v3/pkg/webserver"
	webservertypes "github.com/acepanel/panel/v3/pkg/webserver/types"
)

type App struct {
	*common.Cert
	t                  *gotext.Locale
	log                *slog.Logger
	conf               *config.Config
	databaseServerRepo biz.DatabaseServerRepo
	settingRepo        biz.SettingRepo
}

func NewApp(
	conf *config.Config,
	t *gotext.Locale,
	log *slog.Logger,
	databaseServerRepo biz.DatabaseServerRepo,
	settingRepo biz.SettingRepo,
) *App {
	s := &App{
		t:                  t,
		log:                log,
		conf:               conf,
		databaseServerRepo: databaseServerRepo,
		settingRepo:        settingRepo,
	}
	s.Cert = common.NewCert(t, log, "phpmyadmin", filepath.Join(app.Root, "sites/phpmyadmin"), s.applyCert)

	return s
}

func (s *App) Route(r chi.Router) {
	r.Get("/info", s.Info)
	r.Post("/port", s.UpdatePort)
	r.Post("/login", s.Login)
	r.Get("/config", s.GetConfig)
	r.Post("/config", s.UpdateConfig)
	r.Get("/cert", s.GetCert)
	r.Post("/cert", s.UpdateCert)
}

// Status 返回承载站点的 Web 服务器状态
func (s *App) Status(ctx context.Context) string {
	d, err := s.dialect()
	if err != nil {
		return types.AggregateAppStatus(false)
	}
	ok, _ := systemctl.Status(ctx, d.Service())
	return types.AggregateAppStatus(ok)
}

func (s *App) Info(w http.ResponseWriter, r *http.Request) {
	// 修改磁盘配置，不跟随请求取消
	s.SyncCert(context.WithoutCancel(r.Context()))

	info, err := s.info()
	if err != nil {
		service.Error(w, http.StatusInternalServerError, "%v", err)
		return
	}

	service.Success(w, info)
}

// Login 代理登录 phpMyAdmin 并转发会话 Cookie
func (s *App) Login(w http.ResponseWriter, r *http.Request) {
	req, err := service.Bind[Login](r)
	if err != nil {
		service.Error(w, http.StatusUnprocessableEntity, "%v", err)
		return
	}

	server, err := s.databaseServerRepo.Find(req.ServerID)
	if err != nil {
		service.Error(w, http.StatusInternalServerError, "%v", err)
		return
	}
	if server.Type != biz.DatabaseTypeMysql {
		service.Error(w, http.StatusUnprocessableEntity, s.t.Get("server %s is not a MySQL server", server.Name))
		return
	}

	if server.TLS {
		service.Error(w, http.StatusUnprocessableEntity, s.t.Get("automatic phpMyAdmin login is unavailable for TLS database connections"))
		return
	}

	// 从数据库页登录时证书可能尚未同步
	s.SyncCert(context.WithoutCancel(r.Context()))

	info, err := s.info()
	if err != nil {
		service.Error(w, http.StatusInternalServerError, "%v", err)
		return
	}

	if err = s.ensureConfig(info.Path); err != nil {
		service.Error(w, http.StatusInternalServerError, "%v", err)
		return
	}

	loginURL := fmt.Sprintf("%s://127.0.0.1:%d/%s/index.php?route=/", lo.Ternary(info.HTTPS, "https", "http"), info.Port, info.Path)
	client := &http.Client{
		Timeout: 30 * time.Second,
		// 回环地址与证书域名不符，无法校验
		Transport: &http.Transport{TLSClientConfig: &tls.Config{InsecureSkipVerify: true}}, //nolint:gosec
		CheckRedirect: func(req *http.Request, via []*http.Request) error {
			return http.ErrUseLastResponse
		},
	}
	defer client.CloseIdleConnections()

	// 转发 Accept-Language，以免语言回落为英文
	pageReq, err := http.NewRequestWithContext(r.Context(), http.MethodGet, loginURL, nil)
	if err != nil {
		service.Error(w, http.StatusInternalServerError, "%v", err)
		return
	}
	pageReq.Header.Set("Accept-Language", r.Header.Get("Accept-Language"))
	pageResp, err := client.Do(pageReq)
	if err != nil {
		service.Error(w, http.StatusInternalServerError, s.t.Get("failed to request phpMyAdmin: %v", err))
		return
	}
	defer func() { _ = pageResp.Body.Close() }()
	page, err := stdio.ReadAll(stdio.LimitReader(pageResp.Body, 4<<20))
	if err != nil {
		service.Error(w, http.StatusInternalServerError, s.t.Get("failed to request phpMyAdmin: %v", err))
		return
	}

	token := regexp.MustCompile(`name="token" value="([^"]+)"`).FindStringSubmatch(string(page))
	session := regexp.MustCompile(`name="set_session" value="([^"]+)"`).FindStringSubmatch(string(page))
	if len(token) < 2 {
		service.Error(w, http.StatusInternalServerError, s.t.Get("failed to parse phpMyAdmin login page"))
		return
	}

	form := url.Values{}
	form.Set("route", "/")
	// lang 在登录时固化进会话
	if lang := s.phpmyadminLanguage(); lang != "" {
		form.Set("lang", lang)
	}
	form.Set("token", html.UnescapeString(token[1]))
	if len(session) >= 2 {
		form.Set("set_session", html.UnescapeString(session[1]))
	}
	form.Set("pma_username", server.Username)
	form.Set("pma_password", server.Password)
	form.Set("server", "1")
	// mysqli 遇 localhost 会忽略端口改走 socket
	isLocal := server.Host == "localhost" || server.Host == "127.0.0.1"
	if !isLocal || server.Port != 3306 {
		host := server.Host
		if host == "localhost" {
			host = "127.0.0.1"
		}
		form.Set("pma_servername", fmt.Sprintf("%s %d", host, server.Port))
	}

	loginReq, err := http.NewRequestWithContext(r.Context(), http.MethodPost, loginURL, strings.NewReader(form.Encode()))
	if err != nil {
		service.Error(w, http.StatusInternalServerError, "%v", err)
		return
	}
	loginReq.Header.Set("Content-Type", "application/x-www-form-urlencoded")
	loginReq.Header.Set("Accept-Language", r.Header.Get("Accept-Language"))
	for _, cookie := range pageResp.Cookies() {
		loginReq.AddCookie(cookie)
	}

	loginResp, err := client.Do(loginReq)
	if err != nil {
		service.Error(w, http.StatusInternalServerError, s.t.Get("failed to request phpMyAdmin: %v", err))
		return
	}
	defer func() { _ = loginResp.Body.Close() }()
	_, _ = stdio.Copy(stdio.Discard, stdio.LimitReader(loginResp.Body, 4<<20))

	// 登录成功返回 302
	if loginResp.StatusCode != http.StatusFound {
		service.Error(w, http.StatusInternalServerError, s.t.Get("failed to login phpMyAdmin, please check the credentials and status of server %s", server.Name))
		return
	}

	// 适配面板与 phpMyAdmin 协议不同的情况
	for _, cookie := range append(pageResp.Cookies(), loginResp.Cookies()...) {
		cookie.SameSite = http.SameSiteLaxMode
		cookie.Secure = info.HTTPS && r.TLS != nil
		http.SetCookie(w, cookie)
	}

	s.log.Info(s.t.Get("app logged in"), slog.String("type", biz.OperationTypeApp), slog.Uint64("operator_id", biz.OperatorID(r.Context())), slog.String("app", "phpmyadmin"), slog.Uint64("server_id", uint64(server.ID)), slog.String("server", server.Name), slog.String("host", server.Host), slog.Uint64("port", uint64(server.Port)), slog.String("username", server.Username))

	service.Success(w, info)
}

func (s *App) UpdatePort(w http.ResponseWriter, r *http.Request) {
	req, err := service.Bind[UpdatePort](r)
	if err != nil {
		service.Error(w, http.StatusUnprocessableEntity, "%v", err)
		return
	}

	d, err := s.dialect()
	if err != nil {
		service.Error(w, http.StatusInternalServerError, "%v", err)
		return
	}
	vhost, err := d.NewPHPVhost(s.configDir())
	if err != nil {
		service.Error(w, http.StatusInternalServerError, "%v", err)
		return
	}
	// 保留原监听参数中的 ssl 标记
	args := []string{}
	if listens := vhost.Listen(); len(listens) > 0 {
		args = listens[0].Args
	}
	if err = vhost.SetListen([]webservertypes.Listen{{Address: cast.ToString(req.Port), Args: args}}); err != nil {
		service.Error(w, http.StatusInternalServerError, "%v", err)
		return
	}
	if err = vhost.Save(); err != nil {
		service.Error(w, http.StatusInternalServerError, "%v", err)
		return
	}

	// 配置已写入，放行与重载不跟随请求取消
	ctx := context.WithoutCancel(r.Context())
	running, err := firewall.OpenPort(ctx, req.Port, "")
	if err != nil {
		service.Error(w, http.StatusInternalServerError, "%v", err)
		return
	}

	if err = d.Reload(ctx); err != nil {
		service.Error(w, http.StatusInternalServerError, "%v", err)
		return
	}

	s.log.Info(s.t.Get("app port updated"), slog.String("type", biz.OperationTypeApp), slog.Uint64("operator_id", biz.OperatorID(r.Context())), slog.String("app", "phpmyadmin"), slog.Uint64("port", uint64(req.Port)), slog.Bool("firewall_opened", running))

	service.Success(w, nil)
}

func (s *App) GetConfig(w http.ResponseWriter, r *http.Request) {
	d, err := s.dialect()
	if err != nil {
		service.Error(w, http.StatusInternalServerError, "%v", err)
		return
	}

	common.ServeConfig(w, r, s.log, s.t, "phpmyadmin", s.configPath(d))
}

func (s *App) UpdateConfig(w http.ResponseWriter, r *http.Request) {
	d, err := s.dialect()
	if err != nil {
		service.Error(w, http.StatusInternalServerError, "%v", err)
		return
	}

	common.SaveConfig(w, r, s.log, s.t, "phpmyadmin", s.configPath(d), 0600, d.Reload)
}

// dialect 取当前 Web 服务器方言
func (s *App) dialect() (webserver.Dialect, error) {
	webServer, err := s.settingRepo.Get(biz.SettingKeyWebserver)
	if err != nil {
		return webserver.Dialect{}, err
	}

	return webserver.Get(webserver.Type(webServer))
}

// info 返回 phpMyAdmin 的访问信息
func (s *App) info() (*access, error) {
	files, err := os.ReadDir(app.Root + "/server/phpmyadmin")
	if err != nil {
		return nil, errors.New(s.t.Get("phpMyAdmin directory not found"))
	}

	var phpmyadmin string
	for _, f := range files {
		if strings.HasPrefix(f.Name(), "phpmyadmin_") {
			phpmyadmin = f.Name()
		}
	}
	if len(phpmyadmin) == 0 {
		return nil, errors.New(s.t.Get("phpMyAdmin directory not found"))
	}

	d, err := s.dialect()
	if err != nil {
		return nil, err
	}
	vhost, err := d.NewPHPVhost(s.configDir())
	if err != nil {
		return nil, err
	}
	listens := vhost.Listen()
	if len(listens) == 0 {
		return nil, errors.New(s.t.Get("phpMyAdmin port not found"))
	}

	return &access{
		Path:  phpmyadmin,
		Port:  cast.ToInt(listens[0].Address[strings.LastIndex(listens[0].Address, ":")+1:]),
		HTTPS: vhost.SSL(),
	}, nil
}

// phpmyadminLanguage 把面板语言映射为 phpMyAdmin 语言代码
func (s *App) phpmyadminLanguage() string {
	switch s.conf.App.Locale {
	case "ru_RU":
		return "ru"
	case "vi_VN":
		return "vi"
	default:
		return s.conf.App.Locale
	}
}

// applyCert 为站点配置证书，cert 为空时关闭 HTTPS
func (s *App) applyCert(ctx context.Context, cert, key string) (bool, error) {
	// 未安装时跳过
	if !io.Exists(s.configDir()) {
		return false, nil
	}
	d, err := s.dialect()
	if err != nil {
		return false, err
	}
	// 站点尚未按新 Web 服务器重建，不能抢先写配置
	if !io.Exists(s.configPath(d)) {
		return false, nil
	}
	vhost, err := d.NewPHPVhost(s.configDir())
	if err != nil {
		return false, err
	}
	if s.certSynced(vhost, cert, key) {
		return false, nil
	}
	if err = s.writeCert(vhost, cert, key); err != nil {
		return false, err
	}

	return true, d.ReloadIfRunning(ctx)
}

// certSynced 判断站点证书与 HTTPS 开关是否已一致
func (s *App) certSynced(vhost webservertypes.PHPVhost, cert, key string) bool {
	certPath, keyPath := s.certPaths()
	currentCert, _ := io.Read(certPath)
	currentKey, _ := io.Read(keyPath)

	return currentCert == cert && currentKey == key && vhost.SSL() == (cert != "")
}

// writeCert 把证书写进站点配置，证书为空时改回明文
func (s *App) writeCert(vhost webservertypes.PHPVhost, cert, key string) error {
	certPath, keyPath := s.certPaths()
	listens := vhost.Listen()
	for i := range listens {
		listens[i].Args = slices.DeleteFunc(listens[i].Args, func(arg string) bool { return arg == "ssl" })
		if cert != "" {
			listens[i].Args = append(listens[i].Args, "ssl")
		}
	}
	if err := vhost.SetListen(listens); err != nil {
		return err
	}

	if cert == "" {
		if err := errors.Join(vhost.ClearSSL(), io.Remove(certPath), io.Remove(keyPath)); err != nil {
			return err
		}
		return vhost.Save()
	}

	tlsVersions, _ := s.settingRepo.GetSlice(biz.SettingKeyWebsiteTLSVersions)
	if err := errors.Join(
		io.Write(certPath, cert, 0600),
		io.Write(keyPath, key, 0600),
		vhost.SetSSLConfig(&webservertypes.SSLConfig{Cert: certPath, Key: keyPath, Protocols: tlsVersions}),
	); err != nil {
		return err
	}

	return vhost.Save()
}

func (s *App) configDir() string {
	return filepath.Join(app.Root, "sites/phpmyadmin/config")
}

// certPaths 返回证书与私钥路径，与普通网站一致
func (s *App) certPaths() (string, string) {
	return filepath.Join(s.configDir(), "fullchain.pem"), filepath.Join(s.configDir(), "private.key")
}

// ensureConfig 补写允许登录任意服务器的 config.inc.php
func (s *App) ensureConfig(path string) error {
	config := fmt.Sprintf("%s/server/phpmyadmin/%s/config.inc.php", app.Root, path)
	if io.Exists(config) {
		return nil
	}

	content := fmt.Sprintf(`<?php
declare(strict_types=1);
$cfg['blowfish_secret'] = '%s';
$cfg['AllowArbitraryServer'] = true;
`, str.Random(32))
	return io.Write(config, content, 0644)
}

// configPath 返回当前 Web 服务器的站点配置文件
func (s *App) configPath(d webserver.Dialect) string {
	return filepath.Join(s.configDir(), d.ConfigFile())
}

// access phpMyAdmin 的访问信息
type access struct {
	Path  string `json:"path"`
	Port  int    `json:"port"`
	HTTPS bool   `json:"https"`
}
