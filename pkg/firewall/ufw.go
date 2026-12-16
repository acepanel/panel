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
	// natBegin、natEnd 面板 nat 段的起止标记
	natBegin = "# acepanel-forward begin"
	natEnd   = "# acepanel-forward end"
	// natMarker 旧版每条转发前的标记
	natMarker = "# acepanel-forward"
	// natPrerouting、natPostrouting 面板专用的 nat 链
	natPrerouting  = "acepanel-prerouting"
	natPostrouting = "acepanel-postrouting"
	// natLegacyBlock 旧版 nat 段删空转发后的残留
	natLegacyBlock = "*nat\n:PREROUTING ACCEPT [0:0]\n:POSTROUTING ACCEPT [0:0]\nCOMMIT\n\n"
)

type ufw struct {
	ruleRegex *regexp.Regexp
	portRegex *regexp.Regexp
	natRegex  *regexp.Regexp
}

func newUFW() *ufw {
	return &ufw{
		// 匹配 ufw status numbered 的行，如 [ 1] 22/tcp ALLOW IN Anywhere
		ruleRegex: regexp.MustCompile(`^\[\s*\d+\]\s+(.+?)\s+(ALLOW|DENY|REJECT|LIMIT)\s+(IN|OUT)\s+(.+)$`),
		// 匹配端口规格，如 22、80:443、22/tcp、80:443/udp
		portRegex: regexp.MustCompile(`^(\d{1,5})(?::(\d{1,5}))?(?:/(tcp|udp))?$`),
		// 匹配 before.rules 中的 DNAT 规则，兼容旧版的 PREROUTING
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

		target := match[1]    // 如 22/tcp、80:443/tcp、Anywhere
		action := match[2]    // ALLOW、DENY、REJECT、LIMIT
		direction := match[3] // IN、OUT
		source := match[4]    // 如 Anywhere、192.168.1.0/24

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

	// 简单语法不带方向和地址
	if rule.Address != "" || rule.Type == TypeRich || rule.Direction == DirectionOut {
		return r.RichRules(ctx, rule, operation)
	}

	if rule.Protocol == "" {
		rule.Protocol = ProtocolTCPUDP
	}

	if operation == OperationRemove {
		return r.deletePort(ctx, rule)
	}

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
	// 无地址的出站规则只允许删除
	if operation == OperationAdd && rule.Direction == DirectionOut && rule.Address == "" {
		return errors.New("outbound rules must specify an address")
	}

	if rule.Protocol == "" {
		rule.Protocol = ProtocolTCPUDP
	}

	// 另试无协议命令，匹配 ufw allow 8888 这类规则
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
		text = strings.ReplaceAll(text,
			"-p icmp --icmp-type echo-request -j DROP",
			"-p icmp --icmp-type echo-request -j ACCEPT")
	} else {
		text = strings.ReplaceAll(text,
			"-p icmp --icmp-type echo-request -j ACCEPT",
			"-p icmp --icmp-type echo-request -j DROP")
	}

	if err = os.WriteFile(beforeRulesPath, []byte(text), 0644); err != nil {
		return err
	}

	return r.reload(ctx)
}

// add 新增规则，同条件的规则已存在时先删除再插入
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

// parseRule 解析一行规则，面板模型表示不了时返回 nil
func (r *ufw) parseRule(target, action, direction, source string) *FireInfo {
	// 去掉被并入 source 的行尾注释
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

// parseEndpoint 解析 To 或 From 列，面板表示不了时返回 false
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

// stripProtocolSuffix 剥离地址的 /tcp、/udp 后缀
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

func (r *ufw) isIPOrCIDR(s string) bool {
	if _, err := netip.ParseAddr(s); err == nil {
		return true
	}
	_, err := netip.ParsePrefix(s)
	return err == nil
}

func (r *ufw) deletePort(ctx context.Context, rule FireInfo) error {
	// 另试无协议命令，匹配 ufw allow 8888 这类规则
	if rule.Protocol == ProtocolTCPUDP {
		_, _ = shell.Exec(ctx, r.buildSimplePortCmd(rule, "", OperationRemove))
	}

	for _, protocol := range buildProtocols(rule.Protocol) {
		_, _ = shell.Exec(ctx, r.buildSimplePortCmd(rule, protocol, OperationRemove))
		_, _ = shell.Exec(ctx, r.buildDeletePortCmd(rule, protocol))
	}

	return nil
}

// buildSimplePortCmd 构建 ufw allow 443/tcp 形式的命令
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

// buildDeletePortCmd 构建入站端口规则的扩展语法删除命令
func (r *ufw) buildDeletePortCmd(rule FireInfo, protocol string) string {
	return fmt.Sprintf("ufw delete %s in proto %s to any port %s", r.strategyToUFW(rule.Strategy), protocol, r.formatPort(rule))
}

// buildRichCmd 构建 ufw 扩展语法命令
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

func (r *ufw) formatPort(rule FireInfo) string {
	if rule.PortStart == rule.PortEnd {
		return strconv.FormatUint(uint64(rule.PortStart), 10)
	}
	return fmt.Sprintf("%d:%d", rule.PortStart, rule.PortEnd)
}

// addCmd 拒绝类规则前插，ufw 按顺序先中先得
func (r *ufw) addCmd(strategy Strategy) string {
	if strategy == StrategyDrop || strategy == StrategyReject {
		return "ufw prepend"
	}
	return "ufw"
}

// strategyToUFW 返回策略对应的 ufw 动作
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

// trimForwardJumps 删除每次加载多出的专用链跳转
func (r *ufw) trimForwardJumps(ctx context.Context) {
	for builtin, chain := range map[string]string{"PREROUTING": natPrerouting, "POSTROUTING": natPostrouting} {
		out, _ := shell.Execf(ctx, "iptables -t nat -S %s", builtin)
		for range strings.Count(out, fmt.Sprintf("-A %s -j %s", builtin, chain)) - 1 {
			_, _ = shell.Execf(ctx, "iptables -t nat -D %s -j %s", builtin, chain)
		}
	}
}

// splitForward 从 before.rules 分出转发、其余内容和旧版规则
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

// ufwEndpoint ufw status 中 To 或 From 列的解析结果
type ufwEndpoint struct {
	address   string
	portStart uint
	portEnd   uint
	protocol  string
	v6        bool
}
