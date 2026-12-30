package pgadmin

import (
	"context"
	"crypto/tls"
	"database/sql"
	"encoding/json"
	"errors"
	"fmt"
	stdio "io"
	"log/slog"
	"net/http"
	"net/url"
	"os"
	"path/filepath"
	"regexp"
	"strings"
	"time"

	"github.com/go-chi/chi/v5"
	"github.com/leonelquinteros/gotext"
	"github.com/libtnb/chix/v2"
	"github.com/samber/lo"
	"github.com/spf13/cast"

	"github.com/acepanel/panel/v3/internal/app"
	"github.com/acepanel/panel/v3/internal/apps/common"
	"github.com/acepanel/panel/v3/internal/biz"
	"github.com/acepanel/panel/v3/internal/service"
	"github.com/acepanel/panel/v3/pkg/clientip"
	"github.com/acepanel/panel/v3/pkg/config"
	"github.com/acepanel/panel/v3/pkg/db"
	"github.com/acepanel/panel/v3/pkg/firewall"
	"github.com/acepanel/panel/v3/pkg/io"
	"github.com/acepanel/panel/v3/pkg/shell"
	"github.com/acepanel/panel/v3/pkg/systemctl"
	"github.com/acepanel/panel/v3/pkg/types"
)

// certEnv gunicorn 读取附加命令行参数的环境变量
const certEnv = "GUNICORN_CMD_ARGS="

type App struct {
	*common.Cert
	t                  *gotext.Locale
	log                *slog.Logger
	conf               *config.Config
	databaseServerRepo biz.DatabaseServerRepo
}

func NewApp(
	conf *config.Config,
	t *gotext.Locale,
	log *slog.Logger,
	databaseServerRepo biz.DatabaseServerRepo,
) *App {
	s := &App{
		t:                  t,
		log:                log,
		conf:               conf,
		databaseServerRepo: databaseServerRepo,
	}
	s.Cert = common.NewCert(t, log, "pgadmin", s.path(), s.applyCert)

	return s
}

func (s *App) Route(r chi.Router) {
	r.Get("/info", s.Info)
	r.Post("/port", s.UpdatePort)
	r.Post("/login", s.Login)
	r.Post("/update_username", s.UpdateUsername)
	r.Post("/reset_password", s.ResetPassword)
	r.Get("/cert", s.GetCert)
	r.Post("/cert", s.UpdateCert)
}

func (s *App) Status(ctx context.Context) string {
	ok, _ := systemctl.Status(ctx, "pgadmin")
	return types.AggregateAppStatus(ok)
}

func (s *App) Info(w http.ResponseWriter, r *http.Request) {
	// 修改磁盘配置，不跟随请求取消
	s.SyncCert(context.WithoutCancel(r.Context()))

	port, err := s.port()
	if err != nil {
		service.Error(w, http.StatusInternalServerError, "%v", err)
		return
	}
	email, password := s.credential()

	s.log.Info(s.t.Get("app password viewed"), slog.String("type", biz.OperationTypeApp), slog.Uint64("operator_id", biz.OperatorID(r.Context())), slog.String("app", "pgadmin"), slog.String("username", email))

	service.Success(w, chix.M{
		"port":     port,
		"https":    s.https(),
		"email":    email,
		"password": password,
	})
}

func (s *App) UpdatePort(w http.ResponseWriter, r *http.Request) {
	req, err := service.Bind[UpdatePort](r)
	if err != nil {
		service.Error(w, http.StatusUnprocessableEntity, "%v", err)
		return
	}

	conf := s.path() + "/pgadmin.conf"
	content, err := io.Read(conf)
	if err != nil {
		service.Error(w, http.StatusInternalServerError, "%v", err)
		return
	}
	content = regexp.MustCompile(`PGADMIN_LISTEN=(.+):\d+`).ReplaceAllString(content, "PGADMIN_LISTEN=${1}:"+cast.ToString(req.Port))
	if err = io.Write(conf, content, 0600); err != nil {
		service.Error(w, http.StatusInternalServerError, "%v", err)
		return
	}

	// 端口已写入配置，放行与重启不跟随请求取消
	ctx := context.WithoutCancel(r.Context())
	running, err := firewall.OpenPort(ctx, req.Port, "")
	if err != nil {
		service.Error(w, http.StatusInternalServerError, "%v", err)
		return
	}

	if err = systemctl.Restart(ctx, "pgadmin"); err != nil {
		service.Error(w, http.StatusInternalServerError, s.t.Get("failed to restart pgAdmin: %v", err))
		return
	}

	s.log.Info(s.t.Get("app port updated"), slog.String("type", biz.OperationTypeApp), slog.Uint64("operator_id", biz.OperatorID(r.Context())), slog.String("app", "pgadmin"), slog.Uint64("port", uint64(req.Port)), slog.Bool("firewall_opened", running))

	service.Success(w, nil)
}

// Login 同步服务器后代理登录 pgAdmin 并转发会话 Cookie
func (s *App) Login(w http.ResponseWriter, r *http.Request) {
	// 从数据库页登录时证书可能尚未同步
	s.SyncCert(context.WithoutCancel(r.Context()))

	port, err := s.port()
	if err != nil {
		service.Error(w, http.StatusInternalServerError, "%v", err)
		return
	}
	email, password := s.credential()
	if email == "" || password == "" {
		service.Error(w, http.StatusInternalServerError, s.t.Get("pgAdmin credential file not found"))
		return
	}

	if err = s.syncServers(r.Context(), email); err != nil {
		service.Error(w, http.StatusInternalServerError, s.t.Get("failed to sync servers to pgAdmin: %v", err))
		return
	}

	https := s.https()
	baseURL := fmt.Sprintf("%s://127.0.0.1:%d", lo.Ternary(https, "https", "http"), port)
	client := &http.Client{
		Timeout: 30 * time.Second,
		// 回环地址与证书域名不符，无法校验
		Transport: &http.Transport{TLSClientConfig: &tls.Config{InsecureSkipVerify: true}}, //nolint:gosec
		CheckRedirect: func(req *http.Request, via []*http.Request) error {
			return http.ErrUseLastResponse
		},
	}
	defer client.CloseIdleConnections()

	// 透传浏览器 IP 与 UA，pgAdmin 把会话绑定到 sha256(IP|UA)
	clientIP := s.clientIP(r)
	clientUA := r.UserAgent()

	pageReq, err := http.NewRequestWithContext(r.Context(), http.MethodGet, baseURL+"/login", nil)
	if err != nil {
		service.Error(w, http.StatusInternalServerError, "%v", err)
		return
	}
	pageReq.Header.Set("User-Agent", clientUA)
	pageReq.Header.Set("X-Forwarded-For", clientIP)
	pageResp, err := client.Do(pageReq)
	if err != nil {
		service.Error(w, http.StatusInternalServerError, s.t.Get("failed to request pgAdmin: %v", err))
		return
	}
	defer func() { _ = pageResp.Body.Close() }()
	page, err := stdio.ReadAll(stdio.LimitReader(pageResp.Body, 4<<20))
	if err != nil {
		service.Error(w, http.StatusInternalServerError, s.t.Get("failed to request pgAdmin: %v", err))
		return
	}

	// 新版 CSRF token 在内嵌 JSON 中，旧版在 input 中
	csrf := regexp.MustCompile(`"csrfToken":\s*"([^"]+)"`).FindStringSubmatch(string(page))
	if len(csrf) < 2 {
		csrf = regexp.MustCompile(`name="csrf_token"[^>]*value="([^"]+)"`).FindStringSubmatch(string(page))
	}
	if len(csrf) < 2 {
		service.Error(w, http.StatusInternalServerError, s.t.Get("failed to parse pgAdmin login page"))
		return
	}

	form := url.Values{}
	form.Set("csrf_token", csrf[1])
	form.Set("email", email)
	form.Set("password", password)
	// pgAdmin 在登录时把 language 固化进会话
	if lang := s.pgadminLanguage(); lang != "" {
		form.Set("language", lang)
	}

	loginReq, err := http.NewRequestWithContext(r.Context(), http.MethodPost, baseURL+"/authenticate/login", strings.NewReader(form.Encode()))
	if err != nil {
		service.Error(w, http.StatusInternalServerError, "%v", err)
		return
	}
	loginReq.Header.Set("Content-Type", "application/x-www-form-urlencoded")
	loginReq.Header.Set("User-Agent", clientUA)
	loginReq.Header.Set("X-Forwarded-For", clientIP)
	for _, cookie := range pageResp.Cookies() {
		loginReq.AddCookie(cookie)
	}

	loginResp, err := client.Do(loginReq)
	if err != nil {
		service.Error(w, http.StatusInternalServerError, s.t.Get("failed to request pgAdmin: %v", err))
		return
	}
	defer func() { _ = loginResp.Body.Close() }()
	_, _ = stdio.Copy(stdio.Discard, stdio.LimitReader(loginResp.Body, 4<<20))

	// 登录成功返回 302 且不跳回登录页
	location := loginResp.Header.Get("Location")
	if loginResp.StatusCode != http.StatusFound || strings.Contains(location, "/login") {
		service.Error(w, http.StatusInternalServerError, s.t.Get("failed to login pgAdmin, please check the credential of pgAdmin"))
		return
	}

	// 适配面板与 pgAdmin 协议不同的情况
	for _, cookie := range append(pageResp.Cookies(), loginResp.Cookies()...) {
		cookie.SameSite = http.SameSiteLaxMode
		cookie.Secure = https && r.TLS != nil
		http.SetCookie(w, cookie)
	}

	s.log.Info(s.t.Get("app logged in"), slog.String("type", biz.OperationTypeApp), slog.Uint64("operator_id", biz.OperatorID(r.Context())), slog.String("app", "pgadmin"), slog.String("username", email), slog.String("ip", clientIP))

	service.Success(w, chix.M{
		"port":  port,
		"https": https,
	})
}

// UpdateUsername 修改管理员账号并迁移其数据
func (s *App) UpdateUsername(w http.ResponseWriter, r *http.Request) {
	req, err := service.Bind[UpdateUsername](r)
	if err != nil {
		service.Error(w, http.StatusUnprocessableEntity, "%v", err)
		return
	}

	oldEmail, password := s.credential()
	if oldEmail == "" || password == "" {
		service.Error(w, http.StatusInternalServerError, s.t.Get("pgAdmin credential file not found"))
		return
	}
	if req.Username == oldEmail {
		service.Success(w, nil)
		return
	}

	// 迁移须完整执行，不跟随请求取消
	ctx := context.WithoutCancel(r.Context())

	if out, err := shell.ExecfWithEnv(ctx, []string{"NEW_PASSWORD=" + password}, `%s/cli add-user %s "$NEW_PASSWORD" --admin`, s.path(), shell.Quote(req.Username)); err != nil {
		service.Error(w, http.StatusInternalServerError, s.t.Get("failed to create new account: %v", errors.Join(err, errors.New(out))))
		return
	}

	if dump, cleanup, tmpErr := s.tempFile("servers.json"); tmpErr == nil {
		_, _ = shell.Execf(ctx, "%s/cli dump-servers '%s' --user '%s'", s.path(), dump, oldEmail)
		if io.Exists(dump) {
			_, _ = shell.Execf(ctx, "%s/cli load-servers '%s' --user '%s'", s.path(), dump, req.Username)
		}
		cleanup()
	}

	if out, err := shell.Execf(ctx, "%s/cli delete-user '%s' --yes", s.path(), oldEmail); err != nil {
		service.Error(w, http.StatusInternalServerError, s.t.Get("failed to delete old account: %v", errors.Join(err, errors.New(out))))
		return
	}

	oldDir := fmt.Sprintf("%s/data/storage/%s", s.path(), strings.ReplaceAll(oldEmail, "@", "_"))
	newDir := fmt.Sprintf("%s/data/storage/%s", s.path(), strings.ReplaceAll(req.Username, "@", "_"))
	if io.Exists(oldDir) && !io.Exists(newDir) {
		_ = os.Rename(oldDir, newDir)
	}

	// CLI 以 root 运行，需修正数据目录属主
	if _, err = shell.Execf(ctx, "chown -R www:www %s/data", s.path()); err != nil {
		service.Error(w, http.StatusInternalServerError, "%v", err)
		return
	}

	if err = io.Write(s.path()+"/credential", req.Username+"\n"+password+"\n", 0600); err != nil {
		service.Error(w, http.StatusInternalServerError, "%v", err)
		return
	}

	s.log.Info(s.t.Get("pgadmin username updated"), slog.String("type", biz.OperationTypeApp), slog.Uint64("operator_id", biz.OperatorID(r.Context())), slog.String("app", "pgadmin"), slog.String("old_username", oldEmail), slog.String("username", req.Username))

	service.Success(w, nil)
}

// ResetPassword 重置管理员密码并更新凭据文件
func (s *App) ResetPassword(w http.ResponseWriter, r *http.Request) {
	req, err := service.Bind[ResetPassword](r)
	if err != nil {
		service.Error(w, http.StatusUnprocessableEntity, "%v", err)
		return
	}

	email, _ := s.credential()
	if email == "" {
		service.Error(w, http.StatusInternalServerError, s.t.Get("pgAdmin credential file not found"))
		return
	}

	// 改密与回写凭据须完整执行，不跟随请求取消
	ctx := context.WithoutCancel(r.Context())

	// cli 为安装脚本生成的入口，屏蔽上游命令名的变化
	if out, err := shell.ExecfWithEnv(ctx, []string{"NEW_PASSWORD=" + req.Password}, `%s/cli update-user %s --password "$NEW_PASSWORD"`, s.path(), shell.Quote(email)); err != nil {
		service.Error(w, http.StatusInternalServerError, s.t.Get("failed to reset password: %v", errors.Join(err, errors.New(out))))
		return
	}
	// CLI 以 root 运行，需修正数据目录属主
	if _, err = shell.Execf(ctx, "chown -R www:www %s/data", s.path()); err != nil {
		service.Error(w, http.StatusInternalServerError, "%v", err)
		return
	}

	if err = io.Write(s.path()+"/credential", email+"\n"+req.Password+"\n", 0600); err != nil {
		service.Error(w, http.StatusInternalServerError, "%v", err)
		return
	}

	s.log.Info(s.t.Get("app password updated"), slog.String("type", biz.OperationTypeApp), slog.Uint64("operator_id", biz.OperatorID(r.Context())), slog.String("app", "pgadmin"), slog.String("username", email))

	service.Success(w, nil)
}

// port 从 systemd 环境文件中解析监听端口
func (s *App) port() (uint, error) {
	conf, err := io.Read(s.path() + "/pgadmin.conf")
	if err != nil {
		return 0, err
	}
	match := regexp.MustCompile(`PGADMIN_LISTEN=.+:(\d+)`).FindStringSubmatch(conf)
	if len(match) < 2 {
		return 0, errors.New(s.t.Get("pgAdmin port not found"))
	}

	return cast.ToUint(match[1]), nil
}

// credential 返回凭据文件中的邮箱与密码
func (s *App) credential() (string, string) {
	raw, err := io.Read(s.path() + "/credential")
	if err != nil {
		return "", ""
	}
	lines := strings.Split(strings.TrimSpace(raw), "\n")
	if len(lines) < 2 {
		return strings.TrimSpace(lines[0]), ""
	}

	return strings.TrimSpace(lines[0]), strings.TrimSpace(lines[1])
}

func (s *App) path() string {
	return app.Root + "/server/pgadmin"
}

// https 判断 pgAdmin 是否启用 HTTPS
func (s *App) https() bool {
	conf, _ := io.Read(s.path() + "/pgadmin.conf")
	return strings.Contains(conf, certEnv)
}

// applyCert 为 gunicorn 配置证书，cert 为空时关闭 HTTPS
func (s *App) applyCert(ctx context.Context, cert, key string) (bool, error) {
	// 环境文件不存在表示未安装
	confPath := s.path() + "/pgadmin.conf"
	if !io.Exists(confPath) {
		return false, nil
	}
	conf, err := io.Read(confPath)
	if err != nil {
		return false, err
	}
	certPath, keyPath := s.path()+"/cert.pem", s.path()+"/cert.key"
	currentCert, _ := io.Read(certPath)
	currentKey, _ := io.Read(keyPath)
	want := s.certConf(conf, certPath, keyPath, cert != "")
	if currentCert == cert && currentKey == key && want == conf {
		return false, nil
	}

	if cert == "" {
		err = errors.Join(io.Remove(certPath), io.Remove(keyPath))
	} else {
		// gunicorn 以 www 身份运行
		err = errors.Join(
			io.Write(certPath, cert, 0600),
			io.Write(keyPath, key, 0600),
			io.Chown(certPath, "www", "www"),
			io.Chown(keyPath, "www", "www"),
		)
	}
	if err != nil {
		return false, err
	}
	if err = io.Write(confPath, want, 0600); err != nil {
		return false, err
	}

	// 不拉起用户已停止的服务
	if running, _ := systemctl.Status(ctx, "pgadmin"); !running {
		return true, nil
	}

	return true, systemctl.Restart(ctx, "pgadmin")
}

// certConf 返回环境文件在开启或关闭证书后的内容
func (s *App) certConf(conf, certPath, keyPath string, enabled bool) string {
	lines := lo.Filter(strings.Split(strings.TrimSpace(conf), "\n"), func(line string, _ int) bool {
		return !strings.HasPrefix(line, certEnv)
	})
	if enabled {
		lines = append(lines, fmt.Sprintf("%s--certfile=%s --keyfile=%s", certEnv, certPath, keyPath))
	}

	return strings.Join(lines, "\n") + "\n"
}

// syncServers 向 pgAdmin 补齐面板的 PostgreSQL 服务器
func (s *App) syncServers(ctx context.Context, email string) error {
	servers, err := s.databaseServerRepo.All(string(biz.DatabaseTypePostgresql))
	if err != nil {
		return err
	}
	if len(servers) == 0 {
		return nil
	}

	// server 模式下 PassFile 以用户 storage 目录为根
	storageDir := fmt.Sprintf("%s/data/storage/%s", s.path(), strings.ReplaceAll(email, "@", "_"))
	pgpass := filepath.Join(storageDir, "pgpass")

	// 只替换面板服务器的凭据行
	prefixes := make([]string, 0, len(servers))
	entries := make([]string, 0, len(servers))
	for _, server := range servers {
		prefix := fmt.Sprintf("%s:%d:*:%s:", escapePgpass(server.Host), server.Port, escapePgpass(server.Username))
		prefixes = append(prefixes, prefix)
		// pgAdmin 不能按面板的要求校验证书时不提供密码
		if server.TLSMode() != db.TLSVerify {
			entries = append(entries, prefix+escapePgpass(server.Password))
		}
	}
	var lines []string
	if raw, err := io.Read(pgpass); err == nil {
		for line := range strings.SplitSeq(strings.TrimSpace(raw), "\n") {
			if line == "" {
				continue
			}
			var panelOwned bool
			for _, prefix := range prefixes {
				if strings.HasPrefix(line, prefix) {
					panelOwned = true
					break
				}
			}
			if !panelOwned {
				lines = append(lines, line)
			}
		}
	}
	lines = append(lines, entries...)
	if err = os.MkdirAll(storageDir, 0700); err != nil {
		return err
	}
	if err = io.Write(pgpass, strings.Join(lines, "\n")+"\n", 0600); err != nil {
		return err
	}

	existing, err := s.existingServers(ctx, email)
	if err != nil {
		existing = s.dumpExistingServers(ctx, email)
	}

	missing := make(map[string]serverEntry)
	for i, server := range servers {
		if server.TLSMode() == db.TLSVerify {
			continue
		}
		if _, ok := existing[fmt.Sprintf("%s:%d:%s", server.Host, server.Port, server.Username)]; ok {
			continue
		}
		missing[cast.ToString(i+1)] = serverEntry{
			Name:          server.Name,
			Group:         "Servers",
			Host:          server.Host,
			Port:          int(server.Port),
			MaintenanceDB: "postgres",
			Username:      server.Username,
			SSLMode:       lo.Ternary(server.TLS, "require", "prefer"),
			PassFile:      "/pgpass",
		}
	}
	if len(missing) > 0 {
		load, cleanup, err := s.tempFile("servers.json")
		if err != nil {
			return err
		}
		defer cleanup()
		payload, err := json.Marshal(serversFile{Servers: missing})
		if err != nil {
			return err
		}
		if err = io.Write(load, string(payload), 0600); err != nil {
			return err
		}
		// 导入与 chown 须成对完成，不跟随请求取消
		loadCtx := context.WithoutCancel(ctx)
		if out, err := shell.Execf(loadCtx, "%s/cli load-servers '%s' --user '%s'", s.path(), load, email); err != nil {
			return errors.Join(err, errors.New(out))
		}
		// CLI 以 root 运行，需修正数据目录属主
		if _, err = shell.Execf(loadCtx, "chown -R www:www %s/data", s.path()); err != nil {
			return err
		}
		return nil
	}

	return io.ChownR(ctx, storageDir, "www", "www")
}

// existingServers 从配置库查询 Servers 组的服务器
func (s *App) existingServers(ctx context.Context, email string) (map[string]struct{}, error) {
	db, err := sql.Open("sqlite", fmt.Sprintf("file:%s/data/pgadmin.db?mode=ro", s.path()))
	if err != nil {
		return nil, err
	}
	defer func() { _ = db.Close() }()

	rows, err := db.QueryContext(ctx, `SELECT s.host, s.port, s.username FROM server s
		JOIN servergroup g ON s.servergroup_id = g.id
		JOIN "user" u ON s.user_id = u.id
		WHERE u.email = ? AND g.name = 'Servers'`, email)
	if err != nil {
		return nil, err
	}
	defer func() { _ = rows.Close() }()

	existing := make(map[string]struct{})
	for rows.Next() {
		var host, username sql.NullString
		var port sql.NullInt64
		if err = rows.Scan(&host, &port, &username); err != nil {
			return nil, err
		}
		existing[fmt.Sprintf("%s:%d:%s", host.String, port.Int64, username.String)] = struct{}{}
	}
	return existing, rows.Err()
}

// dumpExistingServers 通过 CLI 导出查询 Servers 组的服务器
func (s *App) dumpExistingServers(ctx context.Context, email string) map[string]struct{} {
	existing := make(map[string]struct{})
	dump, cleanup, err := s.tempFile("servers.json")
	if err != nil {
		return existing
	}
	defer cleanup()
	_, _ = shell.Execf(ctx, "%s/cli dump-servers '%s' --user '%s'", s.path(), dump, email)

	if raw, err := io.Read(dump); err == nil {
		var dumped serversFile
		if err = json.Unmarshal([]byte(raw), &dumped); err == nil {
			for _, item := range dumped.Servers {
				if item.Group != "Servers" {
					continue
				}
				existing[fmt.Sprintf("%s:%d:%s", item.Host, item.Port, item.Username)] = struct{}{}
			}
		}
	}
	return existing
}

// tempFile 返回随机临时目录下的文件路径，cleanup 删除该目录
func (s *App) tempFile(name string) (string, func(), error) {
	dir, err := os.MkdirTemp("", "pgadmin-*")
	if err != nil {
		return "", nil, err
	}
	return filepath.Join(dir, name), func() { _ = io.Remove(dir) }, nil
}

func (s *App) clientIP(r *http.Request) string {
	return clientip.FromRequest(r, s.conf.HTTP.IPHeader, s.conf.HTTP.TrustedProxies)
}

// pgadminLanguage 把面板语言映射为 pgAdmin 语言代码
func (s *App) pgadminLanguage() string {
	switch s.conf.App.Locale {
	case "":
		return ""
	case "zh_CN":
		return "zh_Hans_CN"
	case "zh_TW":
		return "zh_Hant_TW"
	case "ru_RU":
		return "ru"
	default:
		return "en"
	}
}

// serversFile dump-servers 的 JSON 格式
type serversFile struct {
	Servers map[string]serverEntry `json:"Servers"`
}

type serverEntry struct {
	Name          string `json:"Name"`
	Group         string `json:"Group"`
	Host          string `json:"Host"`
	Port          int    `json:"Port"`
	MaintenanceDB string `json:"MaintenanceDB"`
	Username      string `json:"Username"`
	SSLMode       string `json:"SSLMode,omitempty"`
	PassFile      string `json:"PassFile,omitempty"`
}

// escapePgpass 转义 pgpass 字段中的反斜杠与冒号
func escapePgpass(s string) string {
	return strings.NewReplacer(`\`, `\\`, `:`, `\:`).Replace(s)
}
