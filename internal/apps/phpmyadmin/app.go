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
	"github.com/acepanel/panel/v3/pkg/io"
	"github.com/acepanel/panel/v3/pkg/systemctl"
	"github.com/acepanel/panel/v3/pkg/types"
	"github.com/acepanel/panel/v3/pkg/webserver"
	webservertypes "github.com/acepanel/panel/v3/pkg/webserver/types"
)

type App struct {
	t                  *gotext.Locale
	log                *slog.Logger
	conf               *config.Config
	databaseServerRepo biz.DatabaseServerRepo
	settingRepo        biz.SettingRepo
	cert               *common.Cert
}

// access phpMyAdmin 的访问目录、端口与是否走 HTTPS
type access struct {
	Path  string `json:"path"`
	Port  int    `json:"port"`
	HTTPS bool   `json:"https"`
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
	s.cert = common.NewCert(t, log, conf, "phpmyadmin", filepath.Join(app.Root, "sites/phpmyadmin"), s.certReady, s.applyCert)

	return s
}

func (s *App) Route(r chi.Router) {
	r.Get("/info", s.Info)
	r.Post("/port", s.UpdatePort)
	r.Post("/login", s.Login)
	r.Get("/config", s.GetConfig)
	r.Post("/config", s.UpdateConfig)
	r.Get("/cert", s.cert.Get)
	r.Post("/cert", s.cert.Update)
}

// Status phpMyAdmin 由 Web 服务器站点承载，运行状态与 Web 服务器一致
func (s *App) Status(ctx context.Context) string {
	d, err := s.dialect()
	if err != nil {
		return types.AggregateAppStatus(false)
	}
	ok, _ := systemctl.Status(ctx, d.Service())
	return types.AggregateAppStatus(ok)
}

func (s *App) Info(w http.ResponseWriter, r *http.Request) {
	info, err := s.info()
	if err != nil {
		service.Error(w, http.StatusInternalServerError, "%v", err)
		return
	}

	service.Success(w, info)
}

// Login 代理登录 phpMyAdmin 并将会话 Cookie 转发给浏览器
// 面板与 phpMyAdmin 同主机不同端口,Cookie 按主机共享,浏览器凭转发的 Cookie 即为已登录态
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
		// 走回环直连本机的 phpMyAdmin，证书是签给对外地址的，校验必然不过
		Transport: &http.Transport{TLSClientConfig: &tls.Config{InsecureSkipVerify: true}}, //nolint:gosec
		CheckRedirect: func(req *http.Request, via []*http.Request) error {
			return http.ErrUseLastResponse
		},
	}
	defer client.CloseIdleConnections()

	// 获取登录页以取得会话 Cookie 与 CSRF token
	// 转发浏览器语言,避免语言协商落空后回落英文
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
	// 语言跟随面板设置,登录后固化进 phpMyAdmin 会话
	if s.conf.App.Locale != "" {
		form.Set("lang", s.conf.App.Locale)
	}
	form.Set("token", html.UnescapeString(token[1]))
	if len(session) >= 2 {
		form.Set("set_session", html.UnescapeString(session[1]))
	}
	form.Set("pma_username", server.Username)
	form.Set("pma_password", server.Password)
	form.Set("server", "1")
	// 本地默认端口走 phpMyAdmin 默认配置(socket 连接),其余场景显式指定目标服务器
	// host 为 localhost 但端口非默认时须用 127.0.0.1 强制走 TCP,否则 mysqli 会忽略端口走 socket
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

	// 登录成功时 phpMyAdmin 返回 302 并携带会话 Cookie
	if loginResp.StatusCode != http.StatusFound {
		service.Error(w, http.StatusInternalServerError, s.t.Get("failed to login phpMyAdmin, please check the credentials and status of server %s", server.Name))
		return
	}

	// 改写 SameSite 以兼容面板 https 跳转 http 的场景；面板自身是明文时浏览器不收 Secure 的 Cookie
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
	// 沿用原监听的参数，HTTPS 标记不能随改端口丢掉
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

	// 站点配置已落盘，放行与重载不跟随请求取消，否则新端口不通
	ctx := context.WithoutCancel(r.Context())
	running, err := common.OpenPort(ctx, req.Port, "")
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

	s.log.Info(s.t.Get("app config viewed"), slog.String("type", biz.OperationTypeApp), slog.Uint64("operator_id", biz.OperatorID(r.Context())), slog.String("app", "phpmyadmin"), slog.String("path", s.configPath(d)))
	common.ServeConfig(w, s.configPath(d))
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

// info 获取 phpMyAdmin 的访问目录、端口与是否走 HTTPS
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

// SyncCert 让站点的 HTTPS 配置跟上证书设置并返回是否有改动
func (s *App) SyncCert(ctx context.Context) (bool, error) {
	return s.cert.Sync(ctx)
}

// certReady 未安装时不动；刚换 Web 服务器、站点还没重建时也不动，凭空写出新服务器的配置会让重建误以为已经建好而跳过
func (s *App) certReady() bool {
	d, err := s.dialect()
	return err == nil && io.Exists(s.configPath(d))
}

// applyCert 把证书用到站点上，证书为空表示关闭 HTTPS
func (s *App) applyCert(ctx context.Context, cert, key string) (bool, error) {
	d, err := s.dialect()
	if err != nil {
		return false, err
	}
	vhost, err := d.NewPHPVhost(s.configDir())
	if err != nil {
		return false, err
	}
	if s.certSynced(vhost, cert, key) {
		return false, nil
	}

	// 配置检查不过的站点留在盘上，Web 服务器下次启动会连同所有网站一起起不来，所以留底
	backup := s.configDir() + ".bak"
	if err = errors.Join(io.Remove(backup), io.Cp(ctx, s.configDir(), backup)); err != nil {
		return false, err
	}
	defer func() { _ = io.Remove(backup) }()

	if err = s.writeCert(vhost, cert, key); err == nil {
		err = d.ReloadIfRunning(ctx)
	}
	if err != nil {
		return false, errors.Join(err, io.Remove(s.configDir()), io.Mv(ctx, backup, s.configDir()), d.ReloadIfRunning(ctx))
	}

	return true, nil
}

// certSynced 站点现有的证书文件与 HTTPS 开关是否已和给定证书一致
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

// configDir phpMyAdmin 站点的配置目录
func (s *App) configDir() string {
	return filepath.Join(app.Root, "sites/phpmyadmin/config")
}

// certPaths 站点实际加载的证书与私钥，位置与普通网站一致
func (s *App) certPaths() (string, string) {
	return filepath.Join(s.configDir(), "fullchain.pem"), filepath.Join(s.configDir(), "private.key")
}

// ensureConfig 为存量安装补写 config.inc.php,允许登录到任意 MySQL 服务器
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

// configPath phpMyAdmin 站点在当前 Web 服务器下的配置文件
func (s *App) configPath(d webserver.Dialect) string {
	return filepath.Join(s.configDir(), d.ConfigFile())
}
