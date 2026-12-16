package apache

import (
	"fmt"
	"hash/crc32"
	"maps"
	"net/url"
	"os"
	"path/filepath"
	"regexp"
	"slices"
	"strconv"
	"strings"
	"time"

	"github.com/acepanel/panel/v3/pkg/webserver/conf"
	"github.com/acepanel/panel/v3/pkg/webserver/types"
)

// 代理规则按 location 优先级写入同一文件

const (
	// proxyIndexMeta 规则在用户列表中的序号
	proxyIndexMeta = "proxy"
	acmeAhead      = `/\.well-known/acme-challenge/`
	acmePattern    = "^" + acmeAhead
)

var proxyFilePattern = regexp.MustCompile(`^(\d{3})-proxy\.conf$`)

var bodyLimitPattern = regexp.MustCompile(`^%\{HTTP:Content-Length\} -gt (\d+)$`)

// builtinHeaders mod_proxy 不自带的头
var builtinHeaders = []struct{ name, value string }{
	{"X-Real-IP", "$remote_addr"},
	{"X-Forwarded-Proto", "$scheme"},
}

var ttlUnits = map[byte]int{'s': 1, 'm': 60, 'h': 3600, 'd': 86400, 'w': 604800, 'M': 2592000, 'y': 31536000}

// route 一条规则在 Apache 下的匹配与目标
type route struct {
	pattern string // ProxyPassMatch 与 <If> 共用的路径正则
	ahead   string // 从路径开头起的前瞻断言体
	target  string // ProxyPassMatch 的目标
	worker  string // 目标去掉反向引用后的地址，需单独定义 worker
	origin  string // 到端口为止
	front   string // ProxyPassReverse 的前端路径
	back    string // ProxyPassReverse 的后端地址
}

// newRoute 按 proxy_pass 语义生成路由
func newRoute(location, pass string) route {
	socket, origin, path := splitPass(pass)
	kind, rest := types.ParseLocation(location)
	r := route{target: socket + origin, origin: origin, front: "/", back: origin + "/"}
	if kind == types.LocationRegex || kind == types.LocationRegexAny {
		r.pattern = rest
		if kind == types.LocationRegexAny {
			// PCRE 内联标志，ProxyPassMatch 区分大小写
			r.pattern = "(?i)" + rest
		}
		// 用户正则可能未锚定开头或含顶层 |，需整体包裹
		r.ahead = ".*(?:" + r.pattern + ")"
		return r
	}

	prefix := types.NormalizePath(rest)
	quoted, end, tail := regexp.QuoteMeta(prefix), "", "(.*)$"
	if kind == types.LocationExact {
		end, tail = "$", "()$" // 空捕获组阻止 ProxyPassMatch 追加 URI
	}
	r.pattern, r.ahead = "^"+quoted+end, quoted+end
	if path != "" {
		r.worker = r.target + path
		r.pattern, r.target, r.front, r.back = "^"+quoted+tail, r.worker+"$1", prefix, origin+path
	}
	return r
}

func parseProxyFiles(siteDir string) []types.Proxy {
	type indexed struct {
		index int
		proxy types.Proxy
	}
	var found []indexed
	for _, file := range conf.ListFiles(siteDir, proxyFilePattern, proxyStartNum, proxyEndNum) {
		cfg, err := ParseFile(file)
		if err != nil {
			continue
		}
		for _, blk := range cfg.Blocks("IfModule") {
			index, parse := len(found), parseLegacyProxy
			if meta := blk.Meta(proxyIndexMeta); meta != "" {
				index, _ = strconv.Atoi(meta)
				parse = parseProxy
			} else if blk.Meta("location") == "" && !blk.Has("ProxyPass") {
				continue
			}
			found = append(found, indexed{index: index, proxy: parse(blk)})
		}
	}
	slices.SortStableFunc(found, func(a, b indexed) int { return a.index - b.index })

	proxies := make([]types.Proxy, 0, len(found))
	for _, item := range found {
		proxies = append(proxies, item.proxy)
	}
	return proxies
}

// newProxy 按 mod_proxy 默认行为填充
func newProxy(blk *conf.Directive) types.Proxy {
	return types.Proxy{
		Location:    blk.Meta("location"),
		Pass:        blk.Meta("pass"),
		Host:        "$proxy_host",
		HTTPVersion: "1.1",
		Resolver:    []string{},
		Headers:     make(map[string]string),
		Replaces:    make(map[string]string),
	}
}

func parseProxy(blk *conf.Directive) types.Proxy {
	proxy := newProxy(blk)
	pass := blk.Get("ProxyPassMatch")
	proxy.Timeout = parseTimeout(pass)
	proxy.Buffering = !slices.Contains(pass.ArgsFrom(2), "flushpackets=on")
	for _, backend := range blk.Blocks("Proxy") {
		if ssl := parseSSLBackend(backend); ssl != nil {
			proxy.SSLBackend = ssl
		}
	}
	proxy.Cache = parseCache(blk.GetBlock("LocationMatch"))
	if section := blk.GetBlock("ElseIf"); section != nil {
		parseSection(&proxy, section)
	}
	return proxy
}

// parseLegacyProxy 解析旧版规则文件
func parseLegacyProxy(blk *conf.Directive) types.Proxy {
	proxy := newProxy(blk)
	pass := blk.Get("ProxyPass")
	if pass == nil {
		pass = blk.Get("ProxyPassMatch")
	}
	if proxy.Location == "" {
		proxy.Location, proxy.Pass = pass.Arg(0), pass.Arg(1)
	}
	proxy.Timeout = parseTimeout(pass)
	proxy.Buffering = blk.Has("ProxyIOBufferSize")
	proxy.SSLBackend = parseSSLBackend(blk)
	proxy.ClientMaxBodySize, _ = strconv.ParseInt(blk.Value("LimitRequestBody"), 10, 64)

	for _, d := range blk.GetAll("RequestHeader") {
		if d.Arg(1) == "Host" {
			proxy.Host = d.Arg(2)
		}
	}
	if strings.EqualFold(blk.Value("ProxyPreserveHost"), "on") {
		proxy.Host = "$host"
	}
	for _, sub := range blk.Blocks("IfModule") {
		parseRequestHeaders(&proxy, sub)
		parseSubstitutes(&proxy, sub)
	}
	section := blk.GetBlock("Location")
	if section == nil {
		section = blk.GetBlock("LocationMatch")
	}
	if section != nil {
		parseSection(&proxy, section)
	}
	return proxy
}

// parseSection 回读规则所在节的设置
func parseSection(proxy *types.Proxy, section *conf.Directive) {
	section, custom := section.SplitCustom()
	proxy.Custom = strings.TrimSpace(Export(&conf.Config{Nodes: custom}))
	proxy.AccessControl = parseAccessControl(section)
	proxy.ResponseHeaders = parseResponseHeaders(section)
	if strings.EqualFold(section.Value("ProxyPreserveHost"), "on") {
		proxy.Host = "$host"
	}
	parseRequestHeaders(proxy, section)
	if sub := section.GetBlock("IfModule", "mod_substitute.c"); sub != nil {
		parseSubstitutes(proxy, sub)
	}
	if limit := section.GetBlock("If"); limit != nil {
		if m := bodyLimitPattern.FindStringSubmatch(limit.Arg(0)); m != nil {
			proxy.ClientMaxBodySize, _ = strconv.ParseInt(m[1], 10, 64)
		}
	}
	if d := section.Get("LimitRequestBody"); d != nil {
		proxy.ClientMaxBodySize, _ = strconv.ParseInt(d.Arg(0), 10, 64)
	}
}

// parseRequestHeaders 跳过取默认值的内置头
func parseRequestHeaders(proxy *types.Proxy, blk *conf.Directive) {
	for _, d := range blk.GetAll("RequestHeader") {
		vals := d.Values()
		if len(vals) < 3 || !strings.EqualFold(vals[0], "set") {
			continue
		}
		name, value := vals[1], types.ParseApacheHeaderValue(vals[2])
		builtin := slices.ContainsFunc(builtinHeaders, func(h struct{ name, value string }) bool {
			return h.name == name && h.value == value
		})
		switch {
		case name == "Host":
			proxy.Host = value
		case !builtin:
			proxy.Headers[name] = value
		}
	}
}

func parseSubstitutes(proxy *types.Proxy, blk *conf.Directive) {
	for _, d := range blk.GetAll("Substitute") {
		if from, to, ok := parseSubstitute(d.Arg(0)); ok {
			proxy.Replaces[from] = to
		}
	}
}

// parseSubstitute 解析 s|from|to|flags
func parseSubstitute(rule string) (from, to string, ok bool) {
	if len(rule) < 2 || rule[0] != 's' {
		return "", "", false
	}
	parts := strings.Split(rule[2:], string(rule[1]))
	if len(parts) >= 2 {
		return parts[0], parts[1], true
	}
	return "", "", false
}

func parseTimeout(pass *conf.Directive) *types.TimeoutConfig {
	timeout := &types.TimeoutConfig{}
	for _, a := range pass.ArgsFrom(2) {
		key, value, _ := strings.Cut(a, "=")
		seconds, _ := strconv.Atoi(value)
		switch key {
		case "connectiontimeout":
			timeout.Connect = time.Duration(seconds) * time.Second
		case "timeout":
			timeout.Read = time.Duration(seconds) * time.Second
		}
	}
	if *timeout == (types.TimeoutConfig{}) {
		return nil
	}
	return timeout
}

func parseSSLBackend(blk *conf.Directive) *types.SSLBackendConfig {
	if blk == nil || !strings.EqualFold(blk.Value("SSLProxyVerify"), "require") {
		return nil
	}
	depth, _ := strconv.Atoi(blk.Value("SSLProxyVerifyDepth"))
	return &types.SSLBackendConfig{
		Verify:             true,
		TrustedCertificate: blk.Value("SSLProxyCACertificateFile"),
		VerifyDepth:        depth,
	}
}

func parseCache(loc *conf.Directive) *types.CacheConfig {
	// cacheCodes mod_cache 默认缓存的状态码
	const cacheCodes = "200 301"

	if loc == nil || !loc.Has("CacheEnable") {
		return nil
	}
	cache := &types.CacheConfig{Valid: map[string]string{}, NoCacheConditions: []string{}, UseStale: []string{}, Methods: []string{}}
	if seconds, err := strconv.Atoi(loc.Value("CacheDefaultExpire")); err == nil {
		cache.Valid[cacheCodes] = formatTTL(seconds)
	}
	return cache
}

func parseAccessControl(blk *conf.Directive) *types.AccessControlConfig {
	ac := &types.AccessControlConfig{Allow: []string{}, Deny: []string{}}
	collect := func(b *conf.Directive) {
		for _, d := range b.GetAll("Require") {
			switch {
			case d.Arg(0) == "not" && d.Arg(1) == "ip":
				ac.Deny = append(ac.Deny, d.ArgsFrom(2)...)
			case d.Arg(0) == "ip":
				ac.Allow = append(ac.Allow, d.ArgsFrom(1)...)
			case d.Arg(0) == "all" && d.Arg(1) == "denied":
				ac.Deny = append(ac.Deny, "all")
			}
		}
	}
	collect(blk)
	for _, all := range blk.Blocks("RequireAll") {
		collect(all)
	}
	if len(ac.Allow) == 0 && len(ac.Deny) == 0 {
		return nil
	}
	return ac
}

func parseResponseHeaders(blk *conf.Directive) *types.ResponseHeaderConfig {
	headers := &types.ResponseHeaderConfig{Hide: []string{}, Add: make(map[string]string)}
	for _, d := range blk.GetAll("Header") {
		args := d.Values()
		if len(args) > 0 && strings.EqualFold(args[0], "always") {
			args = args[1:]
		}
		switch {
		case len(args) >= 2 && strings.EqualFold(args[0], "unset"):
			headers.Hide = append(headers.Hide, args[1])
		case len(args) >= 3 && strings.EqualFold(args[0], "set"):
			headers.Add[args[1]] = types.ParseApacheHeaderValue(args[2])
		}
	}
	if len(headers.Hide) == 0 && len(headers.Add) == 0 {
		return nil
	}
	return headers
}

func writeProxyFiles(siteDir string, proxies []types.Proxy, upstreams []string) error {
	if len(proxies) > proxyEndNum-proxyStartNum+1 {
		return fmt.Errorf("proxy rules exceed limit (%d)", proxyEndNum-proxyStartNum+1)
	}
	// 全部生成成功后再替换已有文件
	cfg := conf.NewGenerated()
	cfg.Append(acmeNodes()...)
	// won 排除已写入的规则，只在当前规则胜出时命中
	won := "^(?!" + acmeAhead + ")"
	for _, i := range types.ProxyOrder(proxies) {
		r := newRoute(proxies[i].Location, balancerPass(proxies[i].Pass, upstreams))
		nodes, err := proxyNodes(proxies[i], i, r, won+"(?="+r.ahead+")")
		if err != nil {
			return err
		}
		cfg.Append(nodes...)
		won += "(?!" + r.ahead + ")"
	}
	if err := conf.ClearFiles(siteDir, proxyFilePattern, proxyStartNum, proxyEndNum); err != nil {
		return err
	}
	if len(proxies) == 0 {
		return nil
	}

	path := filepath.Join(siteDir, fmt.Sprintf("%03d-proxy.conf", proxyStartNum))
	if err := os.WriteFile(path, []byte(Export(cfg)+"\n"), 0600); err != nil {
		return fmt.Errorf("failed to write proxy config: %w", err)
	}
	return nil
}

// acmeNodes 排除验证路径并开启 <If> 链
func acmeNodes() []conf.Node {
	expr, _ := matchExpr(acmePattern)
	return []conf.Node{conf.Blk("IfModule", "mod_proxy.c").Append(
		conf.Dir("ProxyPassMatch", acmePattern, "!"),
		conf.Blk("If", expr),
	)}
}

// matchExpr 生成 <If> 条件，定界符不支持转义
func matchExpr(pattern string) (string, error) {
	// requestURI 与 ProxyPassMatch 匹配同一个值
	const requestURI = "%{REQUEST_URI}"

	for _, del := range "#,;:!%_-|" {
		if !strings.ContainsRune(pattern, del) {
			return requestURI + " =~ m" + string(del) + pattern + string(del), nil
		}
	}
	return "", fmt.Errorf("unsupported location pattern: %s", pattern)
}

// splitPass 拆出套接字前缀、后端地址与路径
func splitPass(pass string) (socket, origin, path string) {
	if scheme, rest, ok := strings.Cut(pass, "://unix:"); ok {
		sock, path, _ := strings.Cut(rest, ":")
		return "unix:" + sock + "|", scheme + "://" + socketHost(sock), path
	}
	u, err := url.Parse(pass)
	if err != nil || u.Host == "" {
		return "", pass, ""
	}
	return "", u.Scheme + "://" + u.Host, u.Path
}

func socketHost(sock string) string {
	return fmt.Sprintf("uds-%08x", crc32.ChecksumIEEE([]byte(sock)))
}

// balancerPass 上游名转为 balancer 地址
func balancerPass(pass string, upstreams []string) string {
	u, err := url.Parse(pass)
	if err != nil || !slices.Contains(upstreams, u.Hostname()) {
		return pass
	}
	return "balancer://" + u.Hostname() + u.Path
}

// proxyNodes 生成单条规则，won 只在其胜出时命中
func proxyNodes(proxy types.Proxy, index int, r route, won string) ([]conf.Node, error) {
	// 严格解析，孤立或未闭合的标签会破坏外层结构
	custom, err := parse(proxy.Custom, parseOptions{})
	if err != nil {
		return nil, fmt.Errorf("invalid custom directives of proxy %s: %w", proxy.Location, err)
	}
	expr, err := matchExpr(r.pattern)
	if err != nil {
		return nil, err
	}

	blk := conf.Blk("IfModule", "mod_proxy.c")
	blk.AddMeta(proxyIndexMeta, strconv.Itoa(index))
	// 匹配类型与目标路径无法从 Apache 配置还原，保留原值
	blk.AddMeta("location", proxy.Location)
	blk.AddMeta("pass", proxy.Pass)

	var params []string
	if !strings.HasPrefix(r.target, "balancer://") {
		params = workerParams(proxy)
	}
	blk.Append(conf.Dir("ProxyPassMatch", append([]string{r.pattern, r.target}, params...)...), conf.Dir("ProxyPassReverse", r.front, r.back))
	// 带 $1 的目标需另行定义同一地址的 worker
	if r.worker != "" && params != nil {
		blk.Append(conf.Blk("Proxy", r.worker).Append(conf.Dir("ProxySet", params...)))
	}
	if ssl := sslProxyNode(proxy, r.origin); ssl != nil {
		blk.Append(ssl)
	}
	if proxy.Cache != nil {
		cache, err := cacheNode(proxy, won)
		if err != nil {
			return nil, err
		}
		blk.Append(cache)
	}
	section := conf.Blk("ElseIf", expr).Append(sectionNodes(proxy)...)
	section.AppendCustom(custom.Nodes)
	blk.Append(section)

	return []conf.Node{conf.Cmt(fmt.Sprintf("Reverse proxy: %s -> %s", proxy.Location, proxy.Pass)), blk}, nil
}

// workerParams 生成直连后端的连接参数
func workerParams(p types.Proxy) []string {
	var params []string
	if p.Timeout != nil {
		if p.Timeout.Connect > 0 {
			params = append(params, "connectiontimeout="+strconv.Itoa(int(p.Timeout.Connect.Seconds())))
		}
		if p.Timeout.Read > 0 {
			params = append(params, "timeout="+strconv.Itoa(int(p.Timeout.Read.Seconds())))
		}
	}
	if !p.Buffering {
		params = append(params, "flushpackets=on")
	}
	// 2.4.47 起 WebSocket 升级需显式开启
	return append(params, "upgrade=websocket")
}

// sslProxyNode TLS 指令不能写在 <If> 里
func sslProxyNode(proxy types.Proxy, origin string) *conf.Directive {
	if !strings.HasPrefix(origin, "https://") {
		return nil
	}

	blk := conf.Blk("Proxy", origin+"/").Append(conf.Dir("SSLProxyEngine", "On"))
	if proxy.SSLBackend == nil || !proxy.SSLBackend.Verify {
		return blk.Append(
			conf.Dir("SSLProxyVerify", "none"),
			conf.Dir("SSLProxyCheckPeerCN", "off"),
			conf.Dir("SSLProxyCheckPeerName", "off"),
		)
	}
	blk.Append(conf.Dir("SSLProxyVerify", "require"))
	if proxy.SSLBackend.VerifyDepth > 0 {
		blk.Append(conf.Dir("SSLProxyVerifyDepth", strconv.Itoa(proxy.SSLBackend.VerifyDepth)))
	}
	if proxy.SSLBackend.TrustedCertificate != "" {
		blk.Append(conf.Dir("SSLProxyCACertificateFile", proxy.SSLBackend.TrustedCertificate))
	}
	return blk
}

// cacheNode 缓存指令不能写在 <If> 里
func cacheNode(p types.Proxy, won string) (*conf.Directive, error) {
	loc := conf.Blk("LocationMatch", won).Append(
		conf.Dir("CacheEnable", "disk"),
		// 默认不缓存缺少 Last-Modified 的响应
		conf.Dir("CacheIgnoreNoLastMod", "On"),
		// 默认在后端出错时返回过期缓存
		conf.Dir("CacheStaleOnError", "Off"),
		// 带 Set-Cookie 的响应标为私有，不进缓存
		conf.Dir("Header", "merge", "Cache-Control", "private", "expr=-n %{resp:Set-Cookie}"),
	)
	ttl := cacheTTL(p.Cache.Valid)
	// 默认 10 分钟，与 nginx 方言一致
	if ttl == "" {
		ttl = "10m"
	}
	seconds, ok := parseTTL(ttl)
	if !ok {
		return nil, fmt.Errorf("invalid cache duration of proxy %s: %s", p.Location, ttl)
	}
	// 三项取同值以固定估算的有效期
	for _, name := range []string{"CacheDefaultExpire", "CacheMinExpire", "CacheMaxExpire"} {
		loc.Append(conf.Dir(name, strconv.Itoa(seconds)))
	}
	return loc, nil
}

// cacheTTL 取对 200 生效的有效期
func cacheTTL(valid map[string]string) string {
	for _, codes := range slices.Sorted(maps.Keys(valid)) {
		if fields := strings.Fields(codes); slices.Contains(fields, "200") || slices.Contains(fields, "any") {
			return valid[codes]
		}
	}
	return ""
}

func sectionNodes(p types.Proxy) []conf.Node {
	var nodes []conf.Node
	for _, h := range builtinHeaders {
		value := h.value
		if custom, ok := p.Headers[h.name]; ok {
			value = custom
		}
		nodes = append(nodes, conf.Dir("RequestHeader", "set", h.name, types.ApacheHeaderValue(value)))
	}
	host := strings.TrimSpace(p.Host)
	// 套接字后端与 nginx 一致发送 localhost
	if (host == "" || host == "$proxy_host") && strings.Contains(p.Pass, "://unix:") {
		host = "localhost"
	}
	// 改写 Host 需先开启 ProxyPreserveHost
	switch host {
	case "", "$proxy_host":
	case "$host":
		nodes = append(nodes, conf.Dir("ProxyPreserveHost", "On"))
	default:
		nodes = append(nodes, conf.Dir("ProxyPreserveHost", "On"), conf.Dir("RequestHeader", "set", "Host", types.ApacheHeaderValue(host)))
	}
	for _, name := range slices.Sorted(maps.Keys(p.Headers)) {
		if !slices.ContainsFunc(builtinHeaders, func(h struct{ name, value string }) bool { return h.name == name }) {
			nodes = append(nodes, conf.Dir("RequestHeader", "set", name, types.ApacheHeaderValue(p.Headers[name])))
		}
	}
	if p.AccessControl != nil {
		nodes = append(nodes, accessControlNodes(p.AccessControl)...)
	}
	// 后端返回的头不在 always 表里，不能带 always
	if p.ResponseHeaders != nil {
		for _, name := range p.ResponseHeaders.Hide {
			nodes = append(nodes, conf.Dir("Header", "unset", name))
		}
		for _, name := range slices.Sorted(maps.Keys(p.ResponseHeaders.Add)) {
			nodes = append(nodes, conf.Dir("Header", "set", name, types.ApacheHeaderValue(p.ResponseHeaders.Add[name])))
		}
	}
	// LimitRequestBody 对反代请求无效
	if p.ClientMaxBodySize > 0 {
		nodes = append(nodes,
			conf.Blk("If", "%{HTTP:Content-Length} -gt "+strconv.FormatInt(p.ClientMaxBodySize, 10)).Append(conf.Dir("Redirect", "413")),
			conf.Blk("ElseIf", "-n %{HTTP:Transfer-Encoding}").Append(conf.Dir("Redirect", "411")),
		)
	}
	if len(p.Replaces) > 0 {
		nodes = append(nodes, substituteNode(p.Replaces))
	}
	return nodes
}

// accessControlNodes 生成 IP 访问控制
func accessControlNodes(ac *types.AccessControlConfig) []conf.Node {
	allow, deny := ac.Lists()
	merge := conf.Dir("AuthMerging", "And")
	switch {
	case slices.Contains(deny, "all"):
		return []conf.Node{merge, conf.Dir("Require", "all", "denied")}
	case len(deny) == 0 && len(allow) == 0:
		return nil
	case len(deny) == 0:
		return []conf.Node{merge, conf.Dir("Require", append([]string{"ip"}, allow...)...)}
	}

	granted := conf.Dir("Require", "all", "granted")
	if len(allow) > 0 {
		granted = conf.Dir("Require", append([]string{"ip"}, allow...)...)
	}
	return []conf.Node{merge, conf.Blk("RequireAll").Append(
		granted,
		conf.Dir("Require", append([]string{"not", "ip"}, deny...)...),
	)}
}

// substituteNode 替换前需禁止后端压缩
func substituteNode(replaces map[string]string) *conf.Directive {
	sub := conf.Blk("IfModule", "mod_substitute.c").Append(
		conf.Dir("RequestHeader", "unset", "Accept-Encoding"),
		conf.Dir("AddOutputFilterByType", "SUBSTITUTE", "text/html", "text/plain", "text/xml"),
	)
	for _, from := range slices.Sorted(maps.Keys(replaces)) {
		// 以 | 为分隔符，支持含 / 的内容
		sub.Append(&conf.Directive{Name: "Substitute", Args: []conf.Arg{dquote(fmt.Sprintf("s|%s|%s|n", from, replaces[from]))}})
	}
	return sub
}

// parseTTL 把 nginx 时长转为秒
func parseTTL(s string) (int, bool) {
	s = strings.TrimSpace(s)
	unit := 1
	if s != "" && ttlUnits[s[len(s)-1]] > 0 {
		unit, s = ttlUnits[s[len(s)-1]], s[:len(s)-1]
	}
	n, err := strconv.Atoi(s)
	return n * unit, err == nil && n > 0
}

func formatTTL(seconds int) string {
	for _, suffix := range []byte("dhm") {
		if seconds%ttlUnits[suffix] == 0 {
			return strconv.Itoa(seconds/ttlUnits[suffix]) + string(suffix)
		}
	}
	return strconv.Itoa(seconds) + "s"
}
