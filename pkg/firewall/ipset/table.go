package ipset

import (
	"bufio"
	"context"
	"fmt"
	"os"
	"os/exec"
	"strings"

	"github.com/samber/lo"

	"github.com/acepanel/panel/v3/pkg/firewall"
	"github.com/acepanel/panel/v3/pkg/shell"
)

// tableName 面板独占的 nftables 表，不受防火墙重载影响
const tableName = "acepanel"

// reservedV4、reservedV6 免于 Block 拦截的私有与保留地址
const (
	reservedV4 = "{ 0.0.0.0/8, 10.0.0.0/8, 100.64.0.0/10, 127.0.0.0/8, 169.254.0.0/16, 172.16.0.0/12, 192.168.0.0/16, 224.0.0.0/3 }"
	reservedV6 = "{ ::/127, fc00::/7, fe80::/10 }"
)

// forwardChain 只接管外部经 DNAT 访问容器映射端口的连接
const forwardChain = `	chain forward {
		type filter hook forward priority filter; policy accept;
		ct state established,related accept
		ct status dnat meta oifkind "bridge" meta iifkind != "bridge" jump mapped
	}
`

// outboundChain 拦截本机发往屏蔽目标的新建出站连接
const outboundChain = `	chain outbound {
		type filter hook output priority filter; policy accept;
		oifname "lo" accept
		ct state established,related accept
		ip daddr @allow4 accept
		ip6 daddr @allow6 accept
		ip daddr @block_out4 drop
		ip6 daddr @block_out6 drop
	}
`

// Table 面板独占的 nftables 过滤表，只能收紧不能放行
type Table struct{}

// Available 报告 nft 命令是否存在
func (Table) Available() bool {
	_, err := exec.LookPath("nft")
	return err == nil
}

// Exists 报告表是否已下发
func (t Table) Exists(ctx context.Context) bool {
	if !t.Available() {
		return false
	}
	// 只列表名，旧版 nft 列整表会读取全部集合元素
	out, err := shell.Execf(ctx, "nft list tables")
	if err != nil {
		return false
	}

	for line := range strings.SplitSeq(out, "\n") {
		if strings.TrimSpace(line) == "table inet "+tableName {
			return true
		}
	}
	return false
}

// Apply 整表替换
func (t Table) Apply(ctx context.Context, ruleset Ruleset) error {
	f, err := os.CreateTemp("", "acepanel-nft-*")
	if err != nil {
		return err
	}
	defer func() { _ = os.Remove(f.Name()) }()

	err = t.render(f, ruleset)
	if closeErr := f.Close(); err == nil {
		err = closeErr
	}
	if err != nil {
		return err
	}

	// 整个文件作为一次事务生效
	_, err = shell.Execf(ctx, "nft -f %s", f.Name())
	return err
}

func (t Table) Delete(ctx context.Context) error {
	_, err := shell.Execf(ctx, "nft delete table inet %s", tableName)
	return err
}

func (t Table) render(f *os.File, ruleset Ruleset) error {
	w := bufio.NewWriter(f)

	// 先声明再删除，表不存在时删除不报错
	_, _ = fmt.Fprintf(w, "table inet %s\ndelete table inet %s\ntable inet %s {\n", tableName, tableName, tableName)
	t.renderSet(w, "allow4", "ipv4_addr", ruleset.Allow.v4)
	t.renderSet(w, "allow6", "ipv6_addr", ruleset.Allow.v6)
	t.renderSet(w, "block4", "ipv4_addr", ruleset.Block.v4)
	t.renderSet(w, "block6", "ipv6_addr", ruleset.Block.v6)
	t.renderSet(w, "block_in4", "ipv4_addr", ruleset.BlockIn.v4)
	t.renderSet(w, "block_in6", "ipv6_addr", ruleset.BlockIn.v6)
	t.renderInbound(w, ruleset.AllowRules)
	if ruleset.BlockOut.Len() > 0 {
		t.renderSet(w, "block_out4", "ipv4_addr", ruleset.BlockOut.v4)
		t.renderSet(w, "block_out6", "ipv6_addr", ruleset.BlockOut.v6)
		_, _ = w.WriteString(outboundChain)
	}
	if ruleset.Mapped {
		t.renderMapped(w, ruleset.Rules)
	}
	_, _ = w.WriteString("}\n")

	return w.Flush()
}

// renderInbound 挂在 DNAT 前的 prerouting，容器流量一并拦截
func (t Table) renderInbound(w *bufio.Writer, allowRules []firewall.FireInfo) {
	_, _ = w.WriteString("\tchain inbound {\n" +
		"\t\ttype filter hook prerouting priority mangle; policy accept;\n" +
		"\t\tiifname \"lo\" accept\n" +
		"\t\tct state established,related accept\n" +
		"\t\tip saddr @allow4 accept\n" +
		"\t\tip6 saddr @allow6 accept\n")
	for _, rule := range allowRules {
		for _, line := range t.match(rule) {
			_, _ = fmt.Fprintf(w, "\t\t%s accept\n", line)
		}
	}
	_, _ = w.WriteString("\t\tip saddr @block_in4 drop\n" +
		"\t\tip6 saddr @block_in6 drop\n" +
		"\t\tip saddr " + reservedV4 + " accept\n" +
		"\t\tip6 saddr " + reservedV6 + " accept\n" +
		"\t\tip saddr @block4 drop\n" +
		"\t\tip6 saddr @block6 drop\n" +
		"\t}\n")
}

// renderMapped 渲染映射端口链，先拒绝后放行，未命中则丢弃
func (t Table) renderMapped(w *bufio.Writer, rules []firewall.FireInfo) {
	var trusted, banned, accepts, drops []string
	for _, rule := range rules {
		accept := rule.Strategy == firewall.StrategyAccept
		deny := rule.Strategy == firewall.StrategyDrop || rule.Strategy == firewall.StrategyReject
		if rule.Direction != firewall.DirectionIn || (!accept && !deny) {
			continue
		}

		addressOnly := rule.Address != "" && rule.PortStart == 1 && rule.PortEnd == 65535 && rule.Protocol == firewall.ProtocolTCPUDP
		switch {
		case addressOnly && accept:
			trusted = append(trusted, rule.Address)
		case addressOnly:
			banned = append(banned, rule.Address)
		case accept:
			accepts = append(accepts, t.match(rule)...)
		default:
			drops = append(drops, t.match(rule)...)
		}
	}

	trustedSet, bannedSet := Of(trusted...), Of(banned...)
	t.renderSet(w, "trusted4", "ipv4_addr", trustedSet.v4)
	t.renderSet(w, "trusted6", "ipv6_addr", trustedSet.v6)
	t.renderSet(w, "banned4", "ipv4_addr", bannedSet.v4)
	t.renderSet(w, "banned6", "ipv6_addr", bannedSet.v6)
	_, _ = w.WriteString(forwardChain)

	_, _ = w.WriteString("\tchain mapped {\n\t\tip saddr @banned4 drop\n\t\tip6 saddr @banned6 drop\n")
	for _, line := range lo.Uniq(drops) {
		_, _ = fmt.Fprintf(w, "\t\t%s drop\n", line)
	}
	_, _ = w.WriteString("\t\tip saddr @trusted4 accept\n\t\tip6 saddr @trusted6 accept\n")
	for _, line := range lo.Uniq(accepts) {
		_, _ = fmt.Fprintf(w, "\t\t%s accept\n", line)
	}
	_, _ = w.WriteString("\t\tdrop\n\t}\n")
}

// match 返回规则每种协议的匹配条件，无法表示时为空
func (Table) match(rule firewall.FireInfo) []string {
	protocols := map[firewall.Protocol][]string{
		firewall.ProtocolTCP:    {"tcp"},
		firewall.ProtocolUDP:    {"udp"},
		firewall.ProtocolTCPUDP: {"tcp", "udp"},
	}

	// 普通端口规则不分地址族，富规则保留其地址族
	var source, ports string
	set := Of(rule.Address)
	switch {
	case len(set.v4) > 0:
		source = "ip saddr " + set.v4[0].String() + " "
	case len(set.v6) > 0:
		source = "ip6 saddr " + set.v6[0].String() + " "
	case rule.Address != "":
		return nil
	case rule.Type == firewall.TypeRich:
		source = "meta nfproto " + rule.Family + " "
	}
	// 匹配 DNAT 前的目的端口，即宿主机映射端口
	if rule.PortStart == rule.PortEnd {
		ports = fmt.Sprintf(" ct original proto-dst %d", rule.PortStart)
	} else if rule.PortStart != 1 || rule.PortEnd != 65535 {
		ports = fmt.Sprintf(" ct original proto-dst %d-%d", rule.PortStart, rule.PortEnd)
	}

	return lo.Map(protocols[rule.Protocol], func(protocol string, _ int) string {
		return source + "meta l4proto " + protocol + ports
	})
}

// renderSet 声明集合，空集合也须声明以供链引用
func (t Table) renderSet(w *bufio.Writer, name, typ string, ranges []Range) {
	_, _ = fmt.Fprintf(w, "\tset %s {\n\t\ttype %s\n\t\tflags interval\n", name, typ)
	if len(ranges) > 0 {
		_, _ = w.WriteString("\t\telements = { ")
		for i, rg := range ranges {
			if i > 0 {
				_, _ = w.WriteString(",\n\t\t\t")
			}
			_, _ = w.WriteString(rg.String())
		}
		_, _ = w.WriteString(" }\n")
	}
	_, _ = w.WriteString("\t}\n")
}

// Ruleset 一次下发的全部内容
type Ruleset struct {
	Allow      Set                 // 不受 Block、BlockIn、BlockOut 影响
	AllowRules []firewall.FireInfo // 命中的入站连接不受屏蔽影响
	Block      Set                 // 入站屏蔽的来源，私有与保留地址除外
	BlockIn    Set                 // 入站屏蔽的来源，含私有与保留地址
	BlockOut   Set                 // 出站屏蔽的目标
	// Mapped 容器映射端口也按 Rules 放行
	Mapped bool
	Rules  []firewall.FireInfo
}
