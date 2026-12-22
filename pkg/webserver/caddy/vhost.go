package caddy

import (
	"errors"
	"fmt"
	"net"
	"os"
	"path/filepath"
	"slices"
	"strconv"
	"strings"

	"github.com/samber/lo"

	"github.com/acepanel/panel/v3/pkg/tools"
	"github.com/acepanel/panel/v3/pkg/webserver/conf"
	"github.com/acepanel/panel/v3/pkg/webserver/internal/memvhost"
	"github.com/acepanel/panel/v3/pkg/webserver/types"
)

const (
	httpMatcher = "@ace_http"
	acmeMatcher = "@ace_acme"
	stopMatcher = "@ace_stop"
)

// acmeExpression 按原始 URI 匹配验证路径
const acmeExpression = `{http.request.orig_uri.path}.startsWith("` + acmeURI + `")`

// userFileSuffix bcrypt 用户文件的后缀
const userFileSuffix = ".caddy"

// authVar 记录改写前命中的认证规则
const authVar = "ace_auth"

// accessLogFormat combined 日志格式
const accessLogFormat = `{request>remote_ip} - {user_id} [{ts}] "{request>method} {request>uri} {request>proto}" {status} {size} "{request>headers>Referer>[0]}" "{request>headers>User-Agent>[0]}"`

const accessLogTimeFormat = "02/Jan/2006:15:04:05 -0700"

var caddyProtocols = map[string]string{"TLSv1.2": "tls1.2", "TLSv1.3": "tls1.3"}

type phpVhost struct {
	*baseVhost
}

func newPHPVhost(configDir string) (*phpVhost, error) {
	base, err := newBaseVhost(configDir)
	if err != nil {
		return nil, err
	}
	return &phpVhost{baseVhost: base}, nil
}

func (v *phpVhost) PHP() uint {
	return v.PHPVersion
}

func (v *phpVhost) SetPHP(version uint) error {
	v.PHPVersion = version
	return nil
}

func (v *phpVhost) Rewrite() string {
	return v.Config("010-rewrite.conf", types.ScopeSite)
}

func (v *phpVhost) SetRewrite(content string) error {
	return v.SetRawConfig("010-rewrite.conf", types.ScopeSite, content)
}

// baseVhost 站点文件由内存状态整体生成
type baseVhost struct {
	memvhost.State
	safeName  string
	isDefault bool // 站点块额外带无主机名地址
}

func newBaseVhost(configDir string) (*baseVhost, error) {
	if configDir == "" {
		return nil, errors.New("config directory is required")
	}

	v := &baseVhost{State: memvhost.New(configDir)}
	v.safeName = types.SafeName(v.SiteName)

	path := filepath.Join(configDir, confName)
	if _, err := os.Stat(path); err == nil {
		cfg, err := ParseFile(path)
		if err != nil {
			return nil, fmt.Errorf("failed to parse caddy config: %w", err)
		}
		v.load(cfg)
	}

	return v, nil
}

// SetEnable 停用片段仅作标记
func (v *baseVhost) SetEnable(enable bool) error {
	return v.SetEnableWith(enable, "")
}

func (v *baseVhost) Default() bool {
	return v.isDefault
}

func (v *baseVhost) SetDefault(enable bool) error {
	v.isDefault = enable
	return nil
}

// SetListen 监听地址须全部带 IP 或全部不带
func (v *baseVhost) SetListen(listens []types.Listen) error {
	var withHost, withoutHost int
	for _, l := range listens {
		if host, _ := splitHostPort(l.Address); host != "" {
			withHost++
		} else {
			withoutHost++
		}
	}
	if withHost > 0 && withoutHost > 0 {
		return errors.New("caddy binds addresses per site: listens must either all specify an IP or none")
	}
	// 非法端口会导致整份主配置拒载
	for _, l := range listens {
		_, port := splitHostPort(l.Address)
		if value, err := strconv.ParseUint(port, 10, 16); err != nil || value == 0 {
			return fmt.Errorf("invalid listen address %q: caddy requires a port", l.Address)
		}
	}

	return v.State.SetListen(listens)
}

// ErrorLog 返回全局错误日志
func (v *baseVhost) ErrorLog() string {
	return ErrorLogPath
}

func (v *baseVhost) SetErrorLog(string) error {
	return nil
}

func (v *baseVhost) Save() error {
	users, err := v.writeUserFiles()
	if err != nil {
		return err
	}
	if err = os.WriteFile(filepath.Join(v.ConfigDir, confName), []byte(Export(v.build(users))), 0600); err != nil {
		return fmt.Errorf("failed to save config file: %w", err)
	}
	return nil
}

func (v *baseVhost) SetProxies(proxies []types.Proxy) error {
	for _, p := range proxies {
		if _, err := customNodes(p); err != nil {
			return err
		}
	}
	v.ProxyRules = slices.Clone(proxies)
	return nil
}

func (v *baseVhost) load(cfg *conf.Config) {
	v.loadUpstreams(cfg)
	sites := sites(cfg)
	if len(sites) == 0 {
		return
	}
	v.loadListen(sites)
	v.loadSSL(sites)

	// 手写的简单配置没有片段，直接取站点块
	body := sites[0].Block
	if snippet := cfg.Get("(" + v.siteSnippet() + ")"); snippet != nil {
		body = snippet.Block
	}
	if d := body.Get("root"); d != nil {
		v.DocRoot = d.Arg(len(d.Values()) - 1)
	}
	v.IndexFiles = []string{}
	if fs := body.Get("file_server"); fs != nil {
		if idx := fs.Get("index"); idx != nil {
			v.IndexFiles = idx.Values()
		}
	}
	v.AccessLogFile = ""
	if l := body.Get("log"); l != nil {
		if out := l.Get("output"); out != nil && out.Arg(0) == "file" {
			v.AccessLogFile = out.Arg(1)
		}
	}
	for _, d := range body.GetAll("import") {
		if !strings.HasPrefix(d.Arg(0), v.ConfigDir+"/") {
			v.Includes = append(v.Includes, d.Arg(0))
		}
	}
	if d := body.Get("php_fastcgi"); d != nil {
		v.PHPVersion = types.PHPVersionFromSocket(d.Arg(0))
	}
	v.loadAuths(body)
	v.loadProxies(body)
	v.loadRedirects(body)
}

// loadListen 按 Caddy 规则推断 HTTPS
func (v *baseVhost) loadListen(sites []*conf.Directive) {
	var hosts, ports, binds []string
	ssl := map[string]bool{}
	var hostless bool
	for _, site := range sites {
		hasTLS := site.Get("tls") != nil
		for _, key := range addresses(site) {
			scheme, rest, found := strings.Cut(key, "://")
			if !found {
				scheme, rest = "", key
			}
			host, port := splitHostPort(rest)
			if port == "" {
				port = map[bool]string{true: "80", false: "443"}[scheme == "http"]
			}
			secure := scheme == "https" || (scheme == "" && port != "80" && (host != "" || hasTLS))
			if host == "" {
				hostless = true
			} else if !slices.Contains(hosts, host) {
				hosts = append(hosts, host)
			}
			if !slices.Contains(ports, port) {
				ports = append(ports, port)
			}
			ssl[port] = ssl[port] || secure
		}
		if d := site.Get("bind"); d != nil {
			for _, bind := range d.Values() {
				if !slices.Contains(binds, bind) {
					binds = append(binds, bind)
				}
			}
		}
	}
	if hosts == nil {
		hosts = []string{}
	}
	v.Domains = hosts
	// 无域名站点不算默认站点
	v.isDefault = hostless && len(hosts) > 0

	if len(binds) == 0 {
		binds = []string{""}
	}
	v.Listens = []types.Listen{}
	for _, port := range ports {
		args := []string{}
		if ssl[port] {
			args = []string{"ssl"}
		}
		for _, bind := range binds {
			address := port
			if bind != "" {
				address = net.JoinHostPort(bind, port)
			}
			v.Listens = append(v.Listens, types.Listen{Address: address, Args: slices.Clone(args)})
		}
	}
}

func (v *baseVhost) loadSSL(sites []*conf.Directive) {
	for _, site := range sites {
		tls := site.Get("tls")
		if tls == nil {
			continue
		}
		v.TLS = &types.SSLConfig{
			Cert:      tls.Arg(0),
			Key:       tls.Arg(1),
			Protocols: protocolsFromCaddy(nil),
			OCSP:      true,
		}
		if p := tls.Get("protocols"); p != nil {
			v.TLS.Protocols = protocolsFromCaddy(p.Values())
		}
		for _, d := range site.GetAll("header") {
			if slices.Contains(d.Values(), types.HSTSHeader) {
				v.TLS.HSTS = true
			}
		}
	}
	if v.TLS == nil {
		return
	}
	for _, site := range sites {
		for _, d := range site.GetAll("redir") {
			if d.Arg(0) == httpMatcher {
				v.TLS.HTTPRedirect = true
			}
		}
	}
}

func (v *baseVhost) loadAuths(body *conf.Block) {
	for _, d := range body.GetAll("vars") {
		m := body.Get(d.Arg(0))
		if d.Arg(1) != authVar || m == nil {
			continue
		}
		v.Auths = append(v.Auths, types.BasicAuth{Path: m.Meta("path"), UserFile: m.Meta("userfile")})
	}
}

// writeUserFiles 转写用户文件并返回是否有用户
func (v *baseVhost) writeUserFiles() (map[string]bool, error) {
	users := make(map[string]bool, len(v.Auths))
	for _, auth := range v.Auths {
		hasUsers, err := types.WriteUserFile(auth.UserFile, userFileSuffix, " ")
		if err != nil {
			return nil, err
		}
		users[auth.UserFile] = hasUsers
	}
	return users, nil
}

// build HTTP 与 HTTPS 须分块引用主体片段
func (v *baseVhost) build(users map[string]bool) *conf.Config {
	cfg := conf.NewGenerated()
	// 空通配会在重载时告警
	if matches, _ := filepath.Glob(filepath.Join(v.ConfigDir, "shared", "*.conf")); len(matches) > 0 {
		cfg.Add("import", filepath.Join(v.ConfigDir, "shared", "*.conf"))
	}
	v.buildUpstreams(cfg)

	body := cfg.AddBlock("(" + v.siteSnippet() + ")")
	v.buildHead(body)
	body.Append(&conf.Blank{})
	body.Add("import", filepath.Join(v.ConfigDir, "site", "*.conf"))
	for _, path := range v.Includes {
		body.Add("import", path)
	}

	// 重定向须在片段之后，后写的 handle_errors 生效
	v.buildRedirects(body.Block)
	v.buildAuths(body.Block, users)
	v.buildProxies(body.Block)

	body.Append(&conf.Blank{})
	if v.PHPVersion > 0 {
		body.Add("php_fastcgi", phpSocket(v.PHPVersion))
	}
	if len(v.IndexFiles) > 0 {
		body.AddBlock("file_server").Add("index", v.IndexFiles...)
	} else {
		body.Add("file_server")
	}

	// 停用时改引独立片段，主体片段保留供重新启用
	snippet := v.siteSnippet()
	if !v.Enable() {
		snippet += "_stop"
		stop := cfg.AddBlock("(" + snippet + ")")
		v.buildHead(stop)
		stop.Append(&conf.Comment{Text: " ace:stop"})
		stop.Add(stopMatcher, "expression", "true")
		h := stop.AddBlock("handle", stopMatcher)
		h.Add("rewrite", "*", "/stop.html")
		h.AddBlock("file_server").Add("root", htmlDir)
	}

	httpKeys, httpsKeys := v.siteKeys()
	binds := v.bindHosts()
	if len(httpKeys) > 0 {
		site := addSite(cfg, httpKeys...)
		if len(binds) > 0 {
			site.Add("bind", binds...)
		}
		if v.TLS != nil && v.TLS.HTTPRedirect && len(httpsKeys) > 0 {
			site.Add(httpMatcher, "not", "path", acmeURI+"*")
			site.Add("redir", httpMatcher, "https://{host}{uri}", "308")
		}
		site.Add("import", snippet)
	}
	if len(httpsKeys) > 0 {
		site := addSite(cfg, httpsKeys...)
		if len(binds) > 0 {
			site.Add("bind", binds...)
		}
		v.buildTLS(site)
		if v.TLS != nil && v.TLS.HSTS {
			site.Add("header", types.HSTSHeader, types.HSTSValue)
		}
		site.Add("import", snippet)
	}

	return cfg
}

// buildHead 生成日志、根目录与 ACME 验证配置
func (v *baseVhost) buildHead(body *conf.Directive) {
	if v.AccessLogFile != "" {
		l := body.AddBlock("log")
		l.Add("output", "file", v.AccessLogFile)
		f := l.AddBlock("format", "transform", accessLogFormat)
		f.Add("time_format", accessLogTimeFormat)
	}
	body.Add("root", "*", v.DocRoot)
	body.Add("encode", "br", "zstd", "gzip")

	// 匹配原始 URI，root 仅用于 file_server
	body.Append(&conf.Blank{})
	body.Add(acmeMatcher, "expression", acmeExpression)
	acme := body.AddBlock("handle", acmeMatcher)
	acme.Add("rewrite", "*", "{http.request.orig_uri.path}")
	acme.AddBlock("file_server").Add("root", acmeDir)
}

// buildAuths 按改写后的路径认证，未命中目录时取改写前命中的规则
func (v *baseVhost) buildAuths(body *conf.Block, users map[string]bool) {
	var dirs []string
	for _, auth := range v.Auths {
		if auth.Path != "/" {
			dirs = append(dirs, auth.Path+"*")
		}
	}
	for i, auth := range v.Auths {
		id := strconv.Itoa(i)
		name := "@" + authVar + "_" + id
		m := body.AddBlock(name)
		m.AddMeta("path", auth.Path)
		m.AddMeta("userfile", auth.UserFile)
		m.Add("path", auth.Path+"*")
		// 让位给更具体的目录，Caddy 路径匹配不区分大小写
		excludePaths(m, lo.Filter(dirs, func(dir string, _ int) bool {
			return len(dir) > len(auth.Path+"*") && strings.HasPrefix(strings.ToLower(dir), strings.ToLower(auth.Path))
		}))
		body.Add("vars", name, authVar, id)

		orig := body.AddBlock(name + "_orig")
		orig.Add("vars", authVar, id)
		excludePaths(orig, dirs)

		matchers := []string{name, name + "_orig"}
		if auth.Path == "/" {
			// 只在改写前放行验证路径，归一化前后须一致
			acme := m.AddBlock("not")
			acme.Add("path", acmeURI+"*")
			acme.Add("expression", acmeExpression)
			matchers = matchers[1:]
		}
		for _, matcher := range matchers {
			// 没有用户时一律返回 401
			d := body.AddBlock("basic_auth", matcher)
			if users[auth.UserFile] {
				d.Add("import", caddyUserFile(auth.UserFile))
			}
		}
	}
}

func excludePaths(m *conf.Directive, paths []string) {
	if len(paths) > 0 {
		m.Add("not", append([]string{"path"}, paths...)...)
	}
}

// siteKeys 无域名或默认站点时加入无主机名地址
func (v *baseVhost) siteKeys() ([]string, []string) {
	var httpKeys, httpsKeys []string
	for _, l := range v.Listens {
		_, port := splitHostPort(l.Address)
		if port == "" {
			port = l.Address
		}
		keys, scheme := &httpKeys, "http"
		if slices.Contains(l.Args, "ssl") {
			keys, scheme = &httpsKeys, "https"
		}
		for _, host := range v.Domains {
			*keys = append(*keys, scheme+"://"+host+":"+port)
		}
		if len(v.Domains) == 0 || v.isDefault {
			*keys = append(*keys, scheme+"://:"+port)
		}
	}
	return slices.Compact(httpKeys), slices.Compact(httpsKeys)
}

func (v *baseVhost) bindHosts() []string {
	var hosts []string
	for _, l := range v.Listens {
		// bind 需要不带方括号的 IP
		if host, _ := splitHostPort(l.Address); host != "" {
			if host = tools.UnwrapIPv6(host); !slices.Contains(hosts, host) {
				hosts = append(hosts, host)
			}
		}
	}
	return hosts
}

func (v *baseVhost) buildTLS(site *conf.Directive) {
	if v.TLS == nil {
		return
	}
	protocols := protocolsToCaddy(v.TLS.Protocols)
	if len(protocols) == 0 {
		site.Add("tls", v.TLS.Cert, v.TLS.Key)
		return
	}
	site.AddBlock("tls", v.TLS.Cert, v.TLS.Key).Add("protocols", protocols...)
}

func (v *baseVhost) siteSnippet() string {
	return "ace_site_" + v.safeName
}

func caddyUserFile(userFile string) string {
	return userFile + userFileSuffix
}

func phpSocket(version uint) string {
	return fmt.Sprintf("unix//tmp/php-cgi-%d.sock", version)
}

// splitHostPort 拆分地址，IPv6 保留方括号
func splitHostPort(address string) (string, string) {
	if !strings.Contains(address, ":") {
		return "", address
	}
	_, port, err := net.SplitHostPort(address)
	if err != nil {
		return "", address
	}
	return strings.TrimSuffix(address, ":"+port), port
}

// protocolsToCaddy 选择默认组合时返回 nil
func protocolsToCaddy(protocols []string) []string {
	var has12, has13 bool
	for _, p := range protocols {
		switch caddyProtocols[p] {
		case "tls1.2":
			has12 = true
		case "tls1.3":
			has13 = true
		}
	}
	switch {
	case has12 && !has13:
		return []string{"tls1.2", "tls1.2"}
	case has13 && !has12:
		return []string{"tls1.3"}
	}
	return nil
}

func protocolsFromCaddy(args []string) []string {
	switch {
	case len(args) == 0:
		return types.DefaultSSLProtocols()
	case len(args) == 2 && args[0] == "tls1.2" && args[1] == "tls1.2":
		return []string{"TLSv1.2"}
	case args[0] == "tls1.3":
		return []string{"TLSv1.3"}
	}
	return types.DefaultSSLProtocols()
}
