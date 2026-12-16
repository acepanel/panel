package apache

import (
	"strings"

	"github.com/acepanel/panel/v3/pkg/webserver/conf"
)

const defaultIndent = "    "

// orderLower order 表的小写键副本
var orderLower = func() map[string]int {
	m := make(map[string]int, len(order))
	for k, v := range order {
		m[strings.ToLower(k)] = v
	}
	return m
}()

// Export 按节点原有顺序导出，用于片段
func Export(c *conf.Config) string {
	var b strings.Builder
	writeNodes(&b, c.Nodes, 0, false)
	return strings.TrimRight(b.String(), "\n")
}

// Render 按 order 表稳定排序后导出，用于主配置
func Render(c *conf.Config) string {
	var b strings.Builder
	writeNodes(&b, c.Nodes, 0, true)
	return strings.TrimRight(b.String(), "\n")
}

func writeNodes(b *strings.Builder, nodes []conf.Node, depth int, sorted bool) {
	if sorted {
		nodes = conf.Sort(nodes, orderOf)
	}
	indent := strings.Repeat(defaultIndent, depth)
	for _, n := range nodes {
		switch v := n.(type) {
		case *conf.Comment:
			b.WriteString(indent + "#" + v.Text + "\n")
		case *conf.Blank:
			b.WriteByte('\n')
		case *conf.Directive:
			b.WriteString(indent)
			if v.Block != nil {
				b.WriteByte('<')
			}
			b.WriteString(v.Name)
			for _, a := range v.Args {
				b.WriteString(" " + quote(a))
			}
			if v.Block == nil {
				b.WriteByte('\n')
				continue
			}
			b.WriteString(">\n")
			writeNodes(b, v.Nodes, depth+1, sorted)
			b.WriteString(indent + "</" + v.Name + ">\n")
		}
	}
}

// orderOf 返回指令的排序键
func orderOf(d *conf.Directive) int {
	if k, ok := orderLower[strings.ToLower(d.Name)]; ok {
		return k
	}
	return orderDefault
}
