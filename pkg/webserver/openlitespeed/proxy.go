package openlitespeed

import (
	"cmp"
	"fmt"
	"maps"
	"net"
	"net/url"
	"regexp"
	"slices"
	"sort"
	"strings"

	"github.com/acepanel/panel/v3/pkg/webserver/conf"
	"github.com/acepanel/panel/v3/pkg/webserver/types"
)

// 无法从配置推导的字段存于 ace: 注释

// initTimeout 不控制后端响应等待，不能用作读超时
const initTimeout = "60"

// allAddresses 访问控制里表示全部地址的写法
const allAddresses = "ALL"

var (
	headerOpPattern = regexp.MustCompile(`^(RequestHeader|Header)\s+(set|unset)\s+(\S+)\s*(.*)$`)
	// forwardRulePattern 提取转发规则的外部应用名与 Host
	forwardRulePattern = regexp.MustCompile(`^\S+\s+https?://([^/%\s]+)\S*\s+\[P,L,NE(?:,E=Proxy-Host:([^\]]+))?]$`)
)

// forward 代理规则的转发方式
type forward struct {
	handler string // 外部应用名
	address string // 走上游时为空
	pass    string // 实际生效的代理目标
	host    string // 空为透传访客的 Host
	prefix  string // 规则匹配的路径前缀
	path    string // 目标路径，空为原样转发
}

// attach 改 Host 或路径时只能用上下文内的重写规则转发
func (f forward) attach(ctx *conf.Directive, uri string) {
	switch {
	case f.address == "":
		ctx.Add("type", "loadbalancer")
		ctx.Add("handler", f.handler)
	case f.host == "" && f.path == "":
		ctx.Add("type", "proxy")
		ctx.Add("handler", f.handler)
	default:
		ctx.Add("location", "$DOC_ROOT/")
		ctx.Add("allowBrowse", "0")
		rw := ctx.AddBlock("rewrite", "")
		rw.Add("enable", "1")
		rw.Add("RewriteRule", f.rule(uri))
	}
}

// rule 生成转发规则，上下文内匹配的是去掉 uri 后的部分
func (f forward) rule(uri string) string {
	scheme := "http"
	if strings.HasPrefix(f.address, "https://") {
		scheme = "https"
	}
	pattern, target := "^", "%{ORG_REQ_URI}"
	if f.path != "" {
		target = f.path
		if !strings.HasPrefix(uri, "exp:") {
			var rest string
			if strings.HasPrefix(uri, f.prefix) {
				rest = uri[len(f.prefix):]
			}
			pattern, target = "^(.*)$", f.path+rest+"$1"
		}
	}
	flags := "P,L,NE"
	if f.host != "" {
		flags += ",E=Proxy-Host:" + f.host
	}

	return fmt.Sprintf("%s %s://%s%s [%s]", pattern, scheme, f.handler, target, flags)
}

// websocket 为原样转发的规则生成 websocket 块
func (f forward) websocket(cfg *conf.Config, uri string) {
	if f.address != "" && f.path == "" && !strings.HasPrefix(f.address, "https://") && !strings.HasPrefix(uri, "exp:") {
		cfg.AddBlock("websocket", uri).Add("address", f.address)
	}
}

func (v *baseVhost) loadUpstreams(cfg *conf.Config) {
	for _, lb := range cfg.Blocks("extprocessor") {
		if !strings.EqualFold(lb.Value("type"), "loadbalancer") {
			continue
		}
		// 外部应用名经过 safeName，原名存于注释
		up := types.Upstream{
			Name:     cmp.Or(lb.Meta("upstream"), v.legacyUpstreamName(cfg, lb.Arg(0))),
			Servers:  make(map[string]string),
			Resolver: []string{},
		}
		for worker := range strings.SplitSeq(lb.Value("workers"), ",") {
			_, name, _ := strings.Cut(strings.TrimSpace(worker), "::")
			if member := cfg.GetBlock("extprocessor", name); member != nil {
				up.Servers[addrFromOLS(strings.TrimPrefix(member.Value("address"), "https://"))] = ""
			}
		}
		v.UpstreamList = append(v.UpstreamList, up)
	}
}

// legacyUpstreamName 从代理目标还原无原名注释的上游名
func (v *baseVhost) legacyUpstreamName(cfg *conf.Config, lbName string) string {
	for _, ctx := range cfg.Blocks("context") {
		if !strings.EqualFold(ctx.Value("type"), "loadbalancer") || ctx.Value("handler") != lbName {
			continue
		}
		if u, err := url.Parse(ctx.Meta("pass")); err == nil && u.Hostname() != "" {
			return u.Hostname()
		}
	}
	return strings.TrimPrefix(lbName, v.safeName+"_up_")
}

// loadProxies 只加载带 ace:location 的上下文
func (v *baseVhost) loadProxies(cfg *conf.Config) {
	for _, raw := range cfg.Blocks("context") {
		ctx, custom := raw.SplitCustom()
		location := ctx.Meta("location")
		if location == "" {
			continue
		}
		// 对上游固定用 HTTP/1.1
		p := types.Proxy{
			Location:    location,
			Pass:        ctx.Meta("pass"),
			HTTPVersion: "1.1",
			Resolver:    []string{},
			Headers:     make(map[string]string),
			Replaces:    make(map[string]string),
			Custom:      strings.TrimSpace(Export(&conf.Config{Nodes: custom})),
		}
		handler, host := ctx.Value("handler"), ""
		if rw := ctx.GetBlock("rewrite"); rw != nil {
			if m := forwardRulePattern.FindStringSubmatch(rw.Value("RewriteRule")); m != nil {
				handler, host = m[1], m[2]
			}
		}
		if ext := cfg.GetBlock("extprocessor", handler); ext != nil {
			p.Buffering = ext.Value("respBuffer") == "1"
		}

		if d := ctx.Get("extraHeaders"); d != nil {
			for line := range strings.SplitSeq(d.Arg(0), "\n") {
				m := headerOpPattern.FindStringSubmatch(strings.TrimSpace(line))
				if m == nil || m[3] == types.HSTSHeader {
					continue
				}
				switch {
				// 兼容旧版用 RequestHeader 改 Host
				case m[1] == "RequestHeader" && m[3] == "Host":
					host = strings.TrimPrefix(m[4], "expr=")
				case m[1] == "RequestHeader":
					p.Headers[m[3]] = m[4]
				case m[2] == "set":
					if p.ResponseHeaders == nil {
						p.ResponseHeaders = &types.ResponseHeaderConfig{Add: make(map[string]string)}
					}
					p.ResponseHeaders.Add[m[3]] = m[4]
				default:
					if p.ResponseHeaders == nil {
						p.ResponseHeaders = &types.ResponseHeaderConfig{Add: make(map[string]string)}
					}
					p.ResponseHeaders.Hide = append(p.ResponseHeaders.Hide, m[3])
				}
			}
		}
		p.Host = nginxHost(host, p.Pass)

		if ac := ctx.GetBlock("accessControl"); ac != nil {
			p.AccessControl = &types.AccessControlConfig{Allow: splitList(ac.Value("allow"))}
			for _, ip := range splitList(ac.Value("deny")) {
				switch {
				case ip != allAddresses:
					p.AccessControl.Deny = append(p.AccessControl.Deny, ip)
				// 允许列表后的全部拒绝由写入时补充
				case len(p.AccessControl.Allow) == 0:
					p.AccessControl.Deny = append(p.AccessControl.Deny, "all")
				}
			}
		}

		v.ProxyRules = append(v.ProxyRules, p)
	}
}

func (v *baseVhost) buildUpstreams(cfg *conf.Config) {
	for _, up := range v.UpstreamList {
		lbName := v.upstreamName(up.Name)
		servers := make([]string, 0, len(up.Servers))
		for addr := range up.Servers {
			servers = append(servers, addr)
		}
		sort.Strings(servers)
		// 成员是否走 TLS 取决于代理目标的协议
		secure := slices.ContainsFunc(v.ProxyRules, func(p types.Proxy) bool {
			u, err := url.Parse(p.Pass)
			return err == nil && u.Scheme == "https" && u.Hostname() == up.Name
		})

		var workers []string
		for i, addr := range servers {
			name := fmt.Sprintf("%s_%d", lbName, i)
			address := olsAddress(addr)
			if secure && !strings.HasPrefix(address, "uds:") {
				address = "https://" + address
			}
			addProxyApp(cfg.AddBlock("extprocessor", name), address, false)
			workers = append(workers, "proxy::"+name)
		}

		lb := cfg.AddBlock("extprocessor", lbName)
		lb.Add("type", "loadbalancer")
		lb.Add("workers", strings.Join(workers, ", "))
		lb.AddMeta("upstream", up.Name)
	}
}

func (v *baseVhost) buildProxies(cfg *conf.Config) {
	for i, p := range v.ProxyRules {
		f := v.forwardOf(p, i)
		if f.address != "" {
			addProxyApp(cfg.AddBlock("extprocessor", f.handler), f.address, p.Buffering)
		}
		ctx := v.proxyContext(cfg, locationToURI(p.Location), rulePath(p.Location), p, f)
		ctx.AddMeta("location", p.Location)
		ctx.AddMeta("pass", f.pass)
		custom, _ := customNodes(p)
		ctx.AppendCustom(custom)
	}
}

func (v *baseVhost) forwardOf(p types.Proxy, i int) forward {
	f := forward{pass: p.Pass}
	f.handler, f.address = v.proxyHandler(p, i)
	if f.address != "" {
		f.host = proxyHost(p)
	}
	u, err := url.Parse(p.Pass)
	if err != nil || u.Path == "" {
		return f
	}
	// 负载均衡与正则规则不支持替换路径
	kind, prefix := types.ParseLocation(p.Location)
	if f.address == "" || kind == types.LocationRegex || kind == types.LocationRegexAny {
		u.Path, u.RawPath = "", ""
		f.pass = u.String()
		return f
	}
	// 路径与前缀相同视为原样转发，WebSocket 依赖于此
	if f.prefix, f.path = types.NormalizePath(prefix), u.EscapedPath(); f.path == f.prefix {
		f.path = ""
	}

	return f
}

// proxyHandler 返回外部应用名，直连时附带后端地址
func (v *baseVhost) proxyHandler(p types.Proxy, i int) (string, string) {
	u, err := url.Parse(p.Pass)
	if err != nil || u.Host == "" {
		return fmt.Sprintf("%s_proxy_%d", v.safeName, i), p.Pass
	}
	for _, up := range v.UpstreamList {
		if up.Name == u.Hostname() {
			return v.upstreamName(up.Name), ""
		}
	}

	host, port := u.Hostname(), u.Port()
	address := net.JoinHostPort(host, port)
	if u.Scheme == "https" {
		if port == "" {
			address = net.JoinHostPort(host, "443")
		}
		address = "https://" + address
	} else if port == "" {
		address = net.JoinHostPort(host, "80")
	}

	return fmt.Sprintf("%s_proxy_%d", v.safeName, i), address
}

// proxyContext 生成代理上下文，path 为其覆盖的路径
func (v *baseVhost) proxyContext(cfg *conf.Config, uri, path string, p types.Proxy, f forward) *conf.Directive {
	ctx := cfg.AddBlock("context", uri)
	f.attach(ctx, uri)

	headers := v.contextHeaders()
	// 负载均衡上下文不执行 RequestHeader
	if f.address != "" {
		for _, name := range literalHeaders(p.Headers) {
			headers = append(headers, fmt.Sprintf("RequestHeader set %s %s", name, p.Headers[name]))
		}
	}
	if p.ResponseHeaders != nil {
		for _, name := range literalHeaders(p.ResponseHeaders.Add) {
			headers = append(headers, fmt.Sprintf("Header set %s %s", name, p.ResponseHeaders.Add[name]))
		}
		for _, name := range p.ResponseHeaders.Hide {
			headers = append(headers, "Header unset "+name)
		}
	}
	setHeaders(ctx, headers)

	if p.AccessControl != nil {
		allow, deny := p.AccessControl.Lists()
		// 白名单须以全部拒绝收尾
		denyAll := len(allow) > 0 || slices.Contains(deny, "all")
		deny = slices.DeleteFunc(deny, func(ip string) bool { return ip == "all" })
		if denyAll {
			deny = append(deny, allAddresses)
		}
		if len(allow) > 0 || len(deny) > 0 {
			ac := ctx.AddBlock("accessControl", "")
			if len(allow) > 0 {
				ac.Add("allow", strings.Join(allow, ", "))
			}
			if len(deny) > 0 {
				ac.Add("deny", strings.Join(deny, ", "))
			}
		}
	}

	v.protect(ctx, path)
	f.websocket(cfg, uri)

	return ctx
}

// forwardFor 返回覆盖该路径的最长前缀代理规则
func (v *baseVhost) forwardFor(path string) (types.Proxy, forward, bool) {
	best, match := -1, -1
	for i, p := range v.ProxyRules {
		if kind, _ := types.ParseLocation(p.Location); kind != types.LocationPrefix {
			continue
		}
		if prefix := rulePath(p.Location); covers(prefix, path) && len(prefix) > best {
			best, match = len(prefix), i
		}
	}
	if match < 0 {
		return types.Proxy{}, forward{}, false
	}

	return v.ProxyRules[match], v.forwardOf(v.ProxyRules[match], match), true
}

func (v *baseVhost) upstreamName(name string) string {
	return fmt.Sprintf("%s_up_%s", v.safeName, safeName(name))
}

// literalHeaders 返回值为字面量的头名
func literalHeaders(headers map[string]string) []string {
	return slices.DeleteFunc(slices.Sorted(maps.Keys(headers)), func(name string) bool {
		return types.ApacheVars.ToNative(headers[name]) != headers[name]
	})
}

// customNodes 解析自定义指令，语法已在 SetProxies 校验
func customNodes(p types.Proxy) ([]conf.Node, error) {
	cfg, err := Parse(p.Custom)
	if err != nil {
		return nil, fmt.Errorf("invalid custom directives of proxy %s: %w", p.Location, err)
	}
	return cfg.Nodes, nil
}

func addProxyApp(ext *conf.Directive, address string, buffering bool) {
	ext.Add("type", "proxy")
	ext.Add("address", address)
	ext.Add("maxConns", "100")
	ext.Add("initTimeout", initTimeout)
	ext.Add("retryTimeout", "0")
	ext.Add("persistConn", "1")
	ext.Add("pcKeepAliveTimeout", "60")
	ext.Add("respBuffer", map[bool]string{true: "1", false: "0"}[buffering])
}

// proxyHost 返回发给后端的 Host，空为透传
func proxyHost(p types.Proxy) string {
	switch host := strings.TrimSpace(p.Host); host {
	case "$host", "$http_host":
		return ""
	case "", "$proxy_host":
		return upstreamHost(p.Pass)
	default:
		return types.ApacheVars.ToNative(host)
	}
}

// nginxHost 把配置里的 Host 还原为 nginx 写法
func nginxHost(host, pass string) string {
	switch host {
	case "":
		return "$host"
	case upstreamHost(pass):
		return "$proxy_host"
	default:
		return types.ApacheVars.ToNginx(host)
	}
}

// upstreamHost 返回与 nginx $proxy_host 相同的值
func upstreamHost(pass string) string {
	u, err := url.Parse(pass)
	if err != nil {
		return ""
	}
	return u.Host
}

// locationToURI 转为上下文 uri，前缀须以 / 结尾
func locationToURI(location string) string {
	kind, rest := types.ParseLocation(location)
	switch kind {
	case types.LocationRegexAny:
		return "exp:(?i)" + rest
	case types.LocationRegex:
		return "exp:" + rest
	case types.LocationExact:
		return "exp:^" + regexp.QuoteMeta(types.NormalizePath(rest)) + "$"
	case types.LocationPrefix:
	}
	if rest = strings.Trim(rest, "/"); rest == "" {
		return "/"
	}
	return "/" + rest + "/"
}

// rulePath 返回规则覆盖的路径，正则规则按根路径
func rulePath(location string) string {
	kind, rest := types.ParseLocation(location)
	if kind == types.LocationRegex || kind == types.LocationRegexAny {
		return "/"
	}
	return "/" + strings.Trim(rest, "/")
}

// covers 判断 prefix 是否覆盖 path，两者不带结尾的 /
func covers(prefix, path string) bool {
	return prefix == "/" || path == prefix || strings.HasPrefix(path, prefix+"/")
}

// proxyPassthrough 生成跳过后续 rewrite 的规则，根路径返回空
func proxyPassthrough(location string) string {
	uri := locationToURI(location)
	if uri == "/" {
		return ""
	}
	if exp, ok := strings.CutPrefix(uri, "exp:"); ok {
		return exp + " - [L]"
	}
	return "^" + regexp.QuoteMeta(uri) + " - [L]"
}

// olsAddress 把 nginx 风格的地址转为 OLS 地址
func olsAddress(addr string) string {
	if path, ok := strings.CutPrefix(addr, "unix:"); ok {
		return "uds:/" + path
	}
	return addr
}

// addrFromOLS 把 OLS 地址还原为 nginx 风格
func addrFromOLS(addr string) string {
	if path, ok := strings.CutPrefix(strings.ToLower(addr[:min(len(addr), 5)]), "uds:/"); ok {
		return "unix:" + path + addr[5:]
	}
	return addr
}
