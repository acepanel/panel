package apache

import (
	"strings"

	"github.com/acepanel/panel/v3/pkg/webserver/conf"
)

// tokenizeLine 按 shell 风格拆分单行参数
func tokenizeLine(s string) []conf.Arg {
	var args []conf.Arg
	i, n := 0, len(s)

	for i < n {
		for i < n && (s[i] == ' ' || s[i] == '\t') {
			i++
		}
		if i >= n {
			break
		}

		switch s[i] {
		case '"':
			val, ni := readQuoted(s, i+1, '"', true)
			args = append(args, conf.Arg{Value: val, Quote: conf.QuoteDouble})
			i = ni
		case '\'':
			val, ni := readQuoted(s, i+1, '\'', false)
			args = append(args, conf.Arg{Value: val, Quote: conf.QuoteSingle})
			i = ni
		default:
			val, ni := readBareWord(s, i)
			args = append(args, conf.Arg{Value: val, Quote: conf.QuoteNone})
			i = ni
		}
	}

	return args
}

// readQuoted 读取引号内的值，返回值与结束后位置
func readQuoted(s string, start int, quote byte, unescape bool) (string, int) {
	var b strings.Builder
	i, n := start, len(s)

	for i < n {
		c := s[i]
		if unescape && c == '\\' && i+1 < n {
			switch s[i+1] {
			case quote:
				b.WriteByte(quote)
				i += 2
				continue
			case '\\':
				// 写回时不转义反斜杠，需保留两个
				b.WriteString(`\\`)
				i += 2
				continue
			}
		}
		if c == quote {
			return b.String(), i + 1
		}
		b.WriteByte(c)
		i++
	}

	return b.String(), i
}

// readBareWord 读取裸词，直到下一个未转义空白
func readBareWord(s string, start int) (string, int) {
	var b strings.Builder
	i, n := start, len(s)

	for i < n {
		c := s[i]
		if c == ' ' || c == '\t' {
			break
		}
		if c == '\\' && i+1 < n {
			if next := s[i+1]; next == ' ' || next == '\t' {
				b.WriteByte(next)
				i += 2
				continue
			}
		}
		b.WriteByte(c)
		i++
	}

	return b.String(), i
}
