package firewall

import (
	"cmp"
	"context"
	"errors"
	"fmt"
	"net/netip"
	"os"
	"regexp"
	"slices"
	"strconv"
	"strings"

	"github.com/samber/lo"
	"github.com/spf13/cast"

	"github.com/acepanel/panel/v3/pkg/shell"
)

const (
	beforeRulesPath = "/etc/ufw/before.rules"
	// natBegin / natEnd 面板的 nat 段的起止标记
	natBegin = "# acepanel-forward begin"
	natEnd   = "# acepanel-forward end"
	// natMarker 旧版每条转发前的标记
	natMarker = "# acepanel-forward"
	// natPrerouting / natPostrouting 面板专用的 nat 链
	natPrerouting  = "acepanel-prerouting"
	natPostrouting = "acepanel-postrouting"
	// natLegacyBlock 旧版建的 nat 段删掉转发后剩下的空壳
	natLegacyBlock = "*nat\n:PREROUTING ACCEPT [0:0]\n:POSTROUTING ACCEPT [0:0]\nCOMMIT\n\n"
)

type ufw struct {
	ruleRegex *regexp.Regexp
	portRegex *regexp.Regexp
	natRegex  *regexp.Regexp
}

// ufwEndpoint ufw status 一列（To 或 From）解析出的地址、端口与协议
type ufwEndpoint struct {
	address   string
	portStart uint
	portEnd   uint
	protocol  string
	v6        bool
}

func newUFW() *ufw {
	return &ufw{
		// 匹配 ufw status numbered 的输出行，From 列后可能跟 (v6)、on eth0、(out)、(log) 与 # 注释
		// [ 1] 22/tcp                     ALLOW IN    Anywhere
		// [ 2] 80/tcp                     DENY IN     192.168.1.0/24
		// [ 3] 1.2.3.4 443/tcp            ALLOW OUT   Anywhere                   (out) # api
		ruleRegex: regexp.MustCompile(`^\[\s*\d+\]\s+(.+?)\s+(ALLOW|DENY|REJECT|LIMIT)\s+(IN|OUT)\s+(.+)$`),
		// 匹配列中的端口规格：22、80:443、22/tcp、80:443/udp
		portRegex: regexp.MustCompile(`^(\d{1,5})(?::(\d{1,5}))?(?:/(tcp|udp))?$`),
		// 匹配 before.rules 中的 DNAT 规则，旧版直接写在 PREROUTING 里
		natRegex: regexp.MustCompile(`^-A (?:PREROUTING|acepanel-prerouting) -p (\w+) --dport (\d+) -j DNAT --to-destination (.+):(\d+)$`),
	}
}

func (r *ufw) Status(ctx context.Context) (bool, error) {
	out, err := shell.Execf(ctx, "ufw status")
	if err != nil {
		return false, err
	}
	return strings.Contains(out, "Status: active"), nil
}

func (r *ufw) Enable(ctx context.Context) error {
	_, err := shell.Execf(ctx, "ufw --force enable")
	r.trimForwardJumps(ctx)
	return err
}

func (r *ufw) Disable(ctx context.Context) error {
	_, err := shell.Execf(ctx, "ufw disable")
	return err
}

func (r *ufw) ListRule(ctx context.Context) ([]FireInfo, error) {
	out, err := shell.Execf(ctx, "ufw status numbered")
	if err != nil {
		return nil, err
	}

	var data []FireInfo
	for line := range strings.SplitSeq(out, "\n") {
		line = strings.TrimSpace(line)
		if !r.ruleRegex.MatchString(line) {
			continue
		}
		match := r.ruleRegex.FindStringSubmatch(line)
		if len(match) < 5 {
			continue
		}

		target := match[1]    // 如 22/tcp, 80:443/tcp, Anywhere
		action := match[2]    // ALLOW, DENY, REJECT, LIMIT
		direction := match[3] // IN, OUT
		source := match[4]    // Anywhere, 192.168.1.0/24

		info := r.parseRule(target, action, direction, source)
		if info != nil {
			data = append(data, *info)
		}
	}

	return data, nil
}

func (r *ufw) Port(ctx context.Context, rule FireInfo, operation Operation) error {
	if rule.PortEnd == 0 {
		rule.PortEnd = rule.PortStart
	}
	if rule.PortStart > rule.PortEnd {
		return fmt.Errorf("invalid port range: %d-%d", rule.PortStart, rule.PortEnd)
	}

	// 有地址或非默认策略，使用 RichRules
	if rule.Address != "" || rule.Type == TypeRich {
		return r.RichRules(ctx, rule, operation)
	}

	if rule.Protocol == "" {
		rule.Protocol = ProtocolTCPUDP
	}

	if operation == OperationRemove {
		return r.deletePort(ctx, rule)
	}

	// 添加规则：使用简单语法
	for _, protocol := range buildProtocols(rule.Protocol) {
		if err := r.add(ctx, rule, func(rule FireInfo, operation Operation) string {
			return r.buildSimplePortCmd(rule, protocol, operation)
		}); err != nil {
			return err
		}
	}

	return nil
}

func (r *ufw) RichRules(ctx context.Context, rule FireInfo, operation Operation) error {
	// 出站规则下，必须指定具体的地址
	if rule.Direction == "out" && rule.Address == "" {
		return errors.New("outbound rules must specify an address")
	}

	if rule.Protocol == "" {
		rule.Protocol = ProtocolTCPUDP
	}

	// 删除时额外尝试无协议命令（匹配 ufw allow 8888 这种原生合并规则）
	if operation == OperationRemove && rule.Protocol == ProtocolTCPUDP {
		_, _ = shell.Exec(ctx, r.buildRichCmd(rule, "", operation))
	}

	for _, protocol := range buildProtocols(rule.Protocol) {
		build := func(rule FireInfo, operation Operation) string {
			return r.buildRichCmd(rule, protocol, operation)
		}
		if operation == OperationRemove {
			_, _ = shell.Exec(ctx, build(rule, operation))
			continue
		}
		if err := r.add(ctx, rule, build); err != nil {
			return err
		}
	}

	return nil
}

func (r *ufw) ListForward(ctx context.Context) ([]FireForwardInfo, error) {
	content, err := os.ReadFile(beforeRulesPath)
	if err != nil {
		return nil, nil //nolint:nilerr
	}

	forwards, _, _ := r.splitForward(string(content))
	return forwards, nil
}

func (r *ufw) Forward(ctx context.Context, rule Forward, operation Operation) error {
	content, err := os.ReadFile(beforeRulesPath)
	if err != nil {
		return fmt.Errorf("failed to read %s: %w", beforeRulesPath, err)
	}

	forwards, rest, legacy := r.splitForward(string(content))
	for _, protocol := range buildProtocols(rule.Protocol) {
		forward := FireForwardInfo{Port: rule.Port, Protocol: Protocol(protocol), TargetIP: rule.TargetIP, TargetPort: rule.TargetPort}
		forwards = lo.Without(forwards, forward)
		if operation == OperationAdd {
			forwards = append(forwards, forward)
		}
	}
	if err = os.WriteFile(beforeRulesPath, []byte(r.forwardBlock(forwards)+rest), 0644); err != nil {
		return err
	}

	if operation == OperationAdd {
		enableIPForward(ctx)
		// 允许所有转发流量
		_, _ = shell.Execf(ctx, "ufw default allow routed")
	}
	if err = r.reload(ctx); err != nil {
		return err
	}
	// 清掉旧版留在内建链里的规则
	for _, line := range legacy {
		_, _ = shell.Execf(ctx, "while iptables -t nat -D %s 2>/dev/null; do :; done", strings.TrimPrefix(line, "-A "))
	}

	return nil
}

func (r *ufw) PingStatus(ctx context.Context) (bool, error) {
	content, err := os.ReadFile(beforeRulesPath)
	if err != nil {
		return true, nil //nolint:nilerr
	}

	// 检查 icmp echo-request 规则
	// 默认 before.rules 包含: -A ufw-before-input -p icmp --icmp-type echo-request -j ACCEPT
	text := string(content)
	if strings.Contains(text, "-p icmp --icmp-type echo-request -j DROP") {
		return false, nil
	}

	return true, nil
}

func (r *ufw) UpdatePingStatus(ctx context.Context, status bool) error {
	content, err := os.ReadFile(beforeRulesPath)
	if err != nil {
		return fmt.Errorf("failed to read %s: %w", beforeRulesPath, err)
	}

	text := string(content)

	if status {
		// 允许 Ping: 将 DROP 改回 ACCEPT
		text = strings.ReplaceAll(text,
			"-p icmp --icmp-type echo-request -j DROP",
			"-p icmp --icmp-type echo-request -j ACCEPT")
	} else {
		// 禁止 Ping: 将 ACCEPT 改为 DROP
		text = strings.ReplaceAll(text,
			"-p icmp --icmp-type echo-request -j ACCEPT",
			"-p icmp --icmp-type echo-request -j DROP")
	}

	if err = os.WriteFile(beforeRulesPath, []byte(text), 0644); err != nil {
		return err
	}

	return r.reload(ctx)
}

// add 新增一条规则，build 按规则和操作生成命令
// 同一匹配条件在 ufw 里只能有一条规则：已有那条的动作不同时，前插会被当成重复而跳过，要先删掉它再插
func (r *ufw) add(ctx context.Context, rule FireInfo, build func(FireInfo, Operation) string) error {
	out, err := shell.Exec(ctx, build(rule, OperationAdd))
	if err != nil || !strings.Contains(out, "Skipping inserting") {
		return err
	}

	for _, strategy := range []Strategy{StrategyAccept, StrategyDrop, StrategyReject} {
		existing := rule
		existing.Strategy = strategy
		_, _ = shell.Exec(ctx, build(existing, OperationRemove))
	}
	_, err = shell.Exec(ctx, build(rule, OperationAdd))
	return err
}

// parseRule 解析 ufw status numbered 的单行规则，To 列是目的地址/端口，From 列是来源地址/端口
// 面板模型只有目的端口加一个地址（入站取来源、出站取目的），带来源端口或两侧都带地址的规则无法表示，返回 nil
func (r *ufw) parseRule(target, action, direction, source string) *FireInfo {
	// 行尾注释（如 Fail2Ban 的 "1.2.3.4  # by Fail2Ban ..."）会被正则并入 source，需先去掉
	source, _, _ = strings.Cut(source, "#")

	to, ok := r.parseEndpoint(target)
	if !ok {
		return nil
	}
	from, ok := r.parseEndpoint(source)
	if !ok {
		return nil
	}

	info := &FireInfo{Type: TypeNormal, Family: "ipv4", Protocol: ProtocolTCPUDP, Direction: DirectionIn}
	if strings.EqualFold(direction, "out") {
		info.Direction = DirectionOut
	}

	info.Address = from.address
	other := to.address
	if info.Direction == DirectionOut {
		info.Address, other = to.address, from.address
	}
	if from.portStart != 0 || other != "" {
		return nil
	}

	switch strings.ToUpper(action) {
	case "ALLOW", "LIMIT":
		info.Strategy = StrategyAccept
	case "DENY":
		info.Strategy = StrategyDrop
	case "REJECT":
		info.Strategy = StrategyReject
	}

	// 列里带具体 IPv6 地址时 ufw 不再标 (v6)
	if to.v6 || from.v6 || strings.Contains(info.Address, ":") {
		info.Family = "ipv6"
	}
	if proto := cmp.Or(to.protocol, from.protocol); proto != "" {
		info.Protocol = Protocol(proto)
	}

	info.PortStart, info.PortEnd = to.portStart, to.portEnd
	// 无目的端口即 IP 规则，面板以全端口范围表示
	if to.portStart == 0 {
		info.PortStart, info.PortEnd = 1, 65535
		info.Type = TypeRich
	}
	if info.Address != "" {
		info.Type = TypeRich
	}

	return info
}

// parseEndpoint 解析 ufw status numbered 的 To 或 From 列
// 列形如 "Anywhere"、"22/tcp"、"1.2.3.4"、"10.0.0.8/tcp"、"1.2.3.4 443/tcp"，后面可能跟 (v6)、(out)、(log)、on eth0
// 绑定网卡、应用配置名（如 "Nginx Full"）、多端口列表（如 80,443/tcp）面板无法表示，返回 false
func (r *ufw) parseEndpoint(col string) (ufwEndpoint, bool) {
	var ep ufwEndpoint
	for token := range strings.FieldsSeq(col) {
		switch {
		case token == "(v6)":
			ep.v6 = true
		case token == "(out)", token == "(log)", token == "(log-all)":
		case token == "on":
			return ep, false
		case strings.HasPrefix(token, "Anywhere"):
			_, proto := r.stripProtocolSuffix(token)
			ep.protocol = cmp.Or(proto, ep.protocol)
		case r.portRegex.MatchString(token):
			m := r.portRegex.FindStringSubmatch(token)
			ep.portStart = cast.ToUint(m[1])
			ep.portEnd = cmp.Or(cast.ToUint(m[2]), ep.portStart)
			ep.protocol = cmp.Or(m[3], ep.protocol)
		default:
			addr, proto := r.stripProtocolSuffix(token)
			if !r.isIPOrCIDR(addr) {
				return ep, false
			}
			ep.address = addr
			ep.protocol = cmp.Or(proto, ep.protocol)
		}
	}
	return ep, true
}

// stripProtocolSuffix 从地址中剥离协议后缀（如 "8.8.8.8/tcp" → "8.8.8.8", "tcp"）
// CIDR 格式（如 "192.168.1.0/24"）不受影响
func (r *ufw) stripProtocolSuffix(addr string) (string, string) {
	before, after, ok := strings.CutLast(addr, "/")
	if !ok {
		return addr, ""
	}
	suffix := strings.ToLower(after)
	switch suffix {
	case "tcp", "udp":
		return before, suffix
	default:
		return addr, ""
	}
}

// isIPOrCIDR 判断是否为 IP 或 CIDR
func (r *ufw) isIPOrCIDR(s string) bool {
	if _, err := netip.ParseAddr(s); err == nil {
		return true
	}
	_, err := netip.ParsePrefix(s)
	return err == nil
}

// deletePort 删除端口规则
func (r *ufw) deletePort(ctx context.Context, rule FireInfo) error {
	// tcp/udp 时先尝试无协议删除（匹配 ufw allow 8888 这种原生规则）
	if rule.Protocol == ProtocolTCPUDP {
		_, _ = shell.Exec(ctx, r.buildSimplePortCmd(rule, "", OperationRemove))
	}

	for _, protocol := range buildProtocols(rule.Protocol) {
		// 简单语法: ufw delete allow 443/tcp
		_, _ = shell.Exec(ctx, r.buildSimplePortCmd(rule, protocol, OperationRemove))
		// 扩展语法: ufw delete allow in proto tcp to any port 443
		_, _ = shell.Exec(ctx, r.buildDeletePortCmd(rule, protocol))
	}

	return nil
}

// buildSimplePortCmd 构建简单语法命令: ufw allow 443/tcp
func (r *ufw) buildSimplePortCmd(rule FireInfo, protocol string, operation Operation) string {
	prefix := r.addCmd(rule.Strategy)
	if operation == OperationRemove {
		prefix = "ufw delete"
	}
	if protocol != "" {
		return fmt.Sprintf("%s %s %s/%s", prefix, r.strategyToUFW(rule.Strategy), r.formatPort(rule), protocol)
	}
	return fmt.Sprintf("%s %s %s", prefix, r.strategyToUFW(rule.Strategy), r.formatPort(rule))
}

// buildDeletePortCmd 构建扩展语法的删除命令（带协议、方向）
func (r *ufw) buildDeletePortCmd(rule FireInfo, protocol string) string {
	direction := "in"
	if strings.ToLower(string(rule.Direction)) == "out" {
		direction = "out"
	}

	return fmt.Sprintf("ufw delete %s %s proto %s to any port %s", r.strategyToUFW(rule.Strategy), direction, protocol, r.formatPort(rule))
}

// buildRichCmd 构建 ufw 富规则命令
// UFW 扩展语法: ufw [delete] allow|deny|reject [in|out] [proto PROTO] [from ADDR] [to ADDR port PORT]
func (r *ufw) buildRichCmd(rule FireInfo, protocol string, operation Operation) string {
	var sb strings.Builder

	if operation == OperationRemove {
		sb.WriteString("ufw delete ")
	} else {
		sb.WriteString(r.addCmd(rule.Strategy) + " ")
	}

	sb.WriteString(r.strategyToUFW(rule.Strategy))
	sb.WriteString(" ")

	dir := strings.ToLower(string(rule.Direction))
	if dir == "out" {
		sb.WriteString("out ")
	} else {
		sb.WriteString("in ")
	}

	hasPort := rule.PortStart != 0 && rule.PortEnd != 0 && (rule.PortStart != 1 || rule.PortEnd != 65535)
	if protocol != "" && (hasPort || rule.Address != "") {
		_, _ = fmt.Fprintf(&sb, "proto %s ", protocol)
	}

	if rule.Address != "" {
		if dir == "out" {
			_, _ = fmt.Fprintf(&sb, "to %s ", rule.Address)
		} else {
			_, _ = fmt.Fprintf(&sb, "from %s ", rule.Address)
		}
	}

	if hasPort {
		_, _ = fmt.Fprintf(&sb, "to any port %s", r.formatPort(rule))
	}

	return sb.String()
}

// formatPort 格式化端口（单端口或范围）
func (r *ufw) formatPort(rule FireInfo) string {
	if rule.PortStart == rule.PortEnd {
		return strconv.FormatUint(uint64(rule.PortStart), 10)
	}
	return fmt.Sprintf("%d:%d", rule.PortStart, rule.PortEnd)
}

// addCmd 新增规则的命令：ufw 按顺序匹配、先中先得，拒绝类规则追加在末尾会被前面的放行规则遮住
// 插到最前，与 firewalld 先拒绝后放行的顺序一致
func (r *ufw) addCmd(strategy Strategy) string {
	if strategy == StrategyDrop || strategy == StrategyReject {
		return "ufw prepend"
	}
	return "ufw"
}

// strategyToUFW 将内部策略映射到 ufw 命令关键字
func (r *ufw) strategyToUFW(strategy Strategy) string {
	switch strategy {
	case StrategyDrop:
		return "deny"
	case StrategyReject:
		return "reject"
	default:
		return "allow"
	}
}

// reload 重载并去掉多出的跳转
func (r *ufw) reload(ctx context.Context) error {
	_, err := shell.Execf(ctx, "ufw reload")
	r.trimForwardJumps(ctx)
	return err
}

// trimForwardJumps 到专用链的跳转每次加载都会多一条，只留一条
func (r *ufw) trimForwardJumps(ctx context.Context) {
	for builtin, chain := range map[string]string{"PREROUTING": natPrerouting, "POSTROUTING": natPostrouting} {
		out, _ := shell.Execf(ctx, "iptables -t nat -S %s", builtin)
		for range strings.Count(out, fmt.Sprintf("-A %s -j %s", builtin, chain)) - 1 {
			_, _ = shell.Execf(ctx, "iptables -t nat -D %s -j %s", builtin, chain)
		}
	}
}

// splitForward 从 before.rules 里分出面板的转发、其余内容和旧版写进内建链的规则
func (r *ufw) splitForward(text string) (forwards []FireForwardInfo, rest string, legacy []string) {
	var kept []string
	inBlock := false
	for raw := range strings.SplitSeq(text, "\n") {
		line := strings.TrimSpace(raw)
		forward, ok := r.parseForward(line)
		switch {
		case line == natBegin:
			inBlock = true
		case line == natEnd:
			inBlock = false
		case ok:
			forwards = append(forwards, forward)
			if !inBlock {
				legacy = append(legacy, line)
			}
		case !inBlock && line != natMarker:
			kept = append(kept, raw)
		}
	}

	// 旧版的 MASQUERADE 行按转发的目标找
	masq := lo.Map(forwards, func(forward FireForwardInfo, _ int) string {
		return fmt.Sprintf("-A POSTROUTING -d %s -p %s --dport %d -j MASQUERADE", forward.TargetIP, forward.Protocol, forward.TargetPort)
	})
	kept = slices.DeleteFunc(kept, func(raw string) bool {
		line := strings.TrimSpace(raw)
		if !slices.Contains(masq, line) {
			return false
		}
		legacy = append(legacy, line)
		return true
	})

	return forwards, strings.Replace(strings.Join(kept, "\n"), natLegacyBlock, "", 1), legacy
}

// parseForward 解析一行 DNAT 规则
func (r *ufw) parseForward(line string) (FireForwardInfo, bool) {
	match := r.natRegex.FindStringSubmatch(line)
	if match == nil {
		return FireForwardInfo{}, false
	}

	return FireForwardInfo{
		Protocol:   Protocol(match[1]),
		Port:       cast.ToUint(match[2]),
		TargetIP:   match[3],
		TargetPort: cast.ToUint(match[4]),
	}, true
}

// forwardBlock 生成面板的 nat 段
func (r *ufw) forwardBlock(forwards []FireForwardInfo) string {
	lines := []string{
		natBegin,
		"*nat",
		":PREROUTING ACCEPT [0:0]",
		":POSTROUTING ACCEPT [0:0]",
		":" + natPrerouting + " - [0:0]",
		":" + natPostrouting + " - [0:0]",
		"-A PREROUTING -j " + natPrerouting,
		"-A POSTROUTING -j " + natPostrouting,
	}
	var masq []string
	for _, forward := range forwards {
		lines = append(lines, fmt.Sprintf("-A %s -p %s --dport %d -j DNAT --to-destination %s:%d", natPrerouting, forward.Protocol, forward.Port, forward.TargetIP, forward.TargetPort))
		masq = append(masq, fmt.Sprintf("-A %s -d %s -p %s --dport %d -j MASQUERADE", natPostrouting, forward.TargetIP, forward.Protocol, forward.TargetPort))
	}
	lines = append(lines, lo.Uniq(masq)...)
	lines = append(lines, "COMMIT", natEnd, "")

	return strings.Join(lines, "\n")
}
