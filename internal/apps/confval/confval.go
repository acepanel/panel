// Package confval 读写行式配置文件中的键值项
package confval

import (
	"iter"
	"slices"
	"strings"

	"github.com/samber/lo"
)

// Codec 描述一种行式配置文件的书写约定
type Codec struct {
	// Delim 读取时分隔键与值的字符，空表示按空白切分
	Delim string
	// Assign 写入时的键值分隔符
	Assign string
	// Terminator 行尾终止符，如 nginx 的 ";"
	Terminator string
	// Quote 写入时给值添加的引号，读取时一并去除
	Quote string
	// Comments 识别为注释的前缀，第一个用于注释掉配置项
	Comments []string
	// Sections 是否按 [section] 分组匹配
	Sections bool
	// InlineComment 是否识别行尾注释，值可含 # 的格式不能开启
	InlineComment bool
	// RequireValue 只匹配带值的行，以区分开关项
	RequireValue bool
	// AppendIndent 追加新配置项时使用的缩进
	AppendIndent string
}

// line 为一行配置解析后的各组成部分
type line struct {
	indent    string
	commented string // 命中的注释前缀，非注释行为空
	key       string
	value     string // 已去引号
	comment   string // 含注释前缀
	ok        bool   // 是否为可识别的键值行
}

// 各应用配置文件的书写约定
var (
	// Directive 「键 值」
	Directive = Codec{Assign: " ", Comments: []string{"#"}}
	// FTP 「键 值」，pure-ftpd 的配置项必须带值
	FTP = Codec{Assign: " ", Comments: []string{"#"}, RequireValue: true}
	// Properties 「键=值」
	Properties = Codec{Delim: "=", Assign: "=", Comments: []string{"#"}}
	// Nginx 「键 值;」，支持行尾注释
	Nginx = Codec{Assign: " ", Terminator: ";", Comments: []string{"#"}, InlineComment: true, RequireValue: true, AppendIndent: "    "}
	// Postgres 「键 = '值'」，支持行尾注释
	Postgres = Codec{Delim: "=", Assign: " = ", Quote: "'", Comments: []string{"#"}, InlineComment: true}
	// SectionINI 按分组匹配的 INI
	SectionINI = Codec{Delim: "=", Assign: " = ", Comments: []string{"#", ";"}, Sections: true}
	// PHPINI PHP 的 ini，注释优先使用 ";"
	PHPINI = Codec{Delim: "=", Assign: " = ", Comments: []string{";", "#"}}
	// PHPINIString 值带双引号的 PHP ini 项
	PHPINIString = Codec{Delim: "=", Assign: " = ", Quote: `"`, Comments: []string{";", "#"}}
	// Supervisor 「键=值」，注释符为 ";" 或 "#"
	Supervisor = Codec{Delim: "=", Assign: "=", Comments: []string{";", "#"}}
)

// Get 读取配置项，未命中返回空串
func (c Codec) Get(content, key string) string {
	return c.GetIn(content, "", key)
}

// GetIn 在指定分组内读取配置项
func (c Codec) GetIn(content, section, key string) string {
	for _, parsed := range c.matches(strings.Split(content, "\n"), section, key) {
		// 被注释掉的配置项视为未设置
		if parsed.commented == "" {
			return parsed.value
		}
	}

	return ""
}

// Set 写入配置项，值为空时注释掉该项
func (c Codec) Set(content, key, value string) string {
	return c.SetIn(content, "", key, value)
}

// SetIn 在指定分组内写入配置项，分组不存在时在末尾补建
func (c Codec) SetIn(content, section, key, value string) string {
	value = strings.NewReplacer("\n", "", "\r", "").Replace(value)

	raws := strings.Split(content, "\n")

	// 没有生效项时取最后一处被注释的重新启用，其余同名注释可能是说明文字，保持原样
	index, active := -1, false
	var duplicated []int
	for i, parsed := range c.matches(raws, section, key) {
		switch {
		case active && parsed.commented == "":
			duplicated = append(duplicated, i)
		case !active:
			index, active = i, parsed.commented == ""
		}
	}

	if index < 0 {
		if value == "" {
			return content
		}
		return strings.Join(c.insert(raws, section, c.AppendIndent+c.format(key, value)), "\n")
	}

	parsed := c.parse(raws[index])
	if value != "" {
		raws[index] = parsed.indent + c.format(key, value) + trailing(parsed.comment)
	} else if active {
		raws[index] = parsed.indent + c.comment() + " " + strings.TrimSpace(raws[index])
	}

	return strings.Join(lo.WithoutNth(raws, duplicated...), "\n")
}

// insert 在分组末尾插入一行，分组不存在时补建
func (c Codec) insert(raws []string, section, newLine string) []string {
	if !c.Sections {
		return append(raws, newLine)
	}

	current, end := "", -1
	for i, raw := range raws {
		if name, ok := sectionName(raw); ok {
			current = name
		}
		if current == section && strings.TrimSpace(raw) != "" {
			end = i
		}
	}
	if end < 0 {
		return append(raws, "", "["+section+"]", newLine)
	}

	return slices.Insert(raws, end+1, newLine)
}

// matches 遍历分组内的同名配置项，含被注释掉的
func (c Codec) matches(raws []string, section, key string) iter.Seq2[int, line] {
	return func(yield func(int, line) bool) {
		current := ""
		for i, raw := range raws {
			if name, ok := sectionName(raw); ok {
				current = name
				continue
			}
			if c.Sections && current != section {
				continue
			}
			if parsed := c.parse(raw); parsed.ok && parsed.key == key && !yield(i, parsed) {
				return
			}
		}
	}
}

// parse 将一行拆解为缩进、注释状态、键、值与行尾注释
func (c Codec) parse(raw string) line {
	parsed := line{indent: indentOf(raw)}

	body := strings.TrimSpace(raw)
	if body == "" {
		return parsed
	}
	if parsed.commented = c.commentOf(body); parsed.commented != "" {
		body = strings.TrimSpace(strings.TrimPrefix(body, parsed.commented))
	}

	// 行尾注释在终止符之后，需先摘除
	if c.InlineComment {
		body, parsed.comment = c.cutComment(body)
	}
	if c.Terminator != "" {
		if !strings.HasSuffix(body, c.Terminator) {
			return parsed
		}
		body = strings.TrimSpace(strings.TrimSuffix(body, c.Terminator))
	}

	key, value, ok := c.split(body)
	if !ok {
		return parsed
	}
	parsed.key, parsed.value, parsed.ok = key, c.unquote(value), true

	return parsed
}

// split 从已剥离注释与终止符的正文中取出键与值
func (c Codec) split(body string) (key, value string, ok bool) {
	if c.Delim != "" {
		k, v, found := strings.Cut(body, c.Delim)
		if !found {
			return "", "", false
		}
		return strings.TrimSpace(k), strings.TrimSpace(v), true
	}

	parts := strings.Fields(body)
	if len(parts) == 0 || (c.RequireValue && len(parts) < 2) {
		return "", "", false
	}

	return parts[0], strings.Join(parts[1:], " "), true
}

// cutComment 切出行尾注释，忽略引号内的注释符
func (c Codec) cutComment(body string) (string, string) {
	inSingle, inDouble := false, false
	for i := range len(body) {
		switch ch := body[i]; {
		case ch == '\'' && !inDouble:
			inSingle = !inSingle
		case ch == '"' && !inSingle:
			inDouble = !inDouble
		case !inSingle && !inDouble:
			for _, prefix := range c.Comments {
				if strings.HasPrefix(body[i:], prefix) {
					return strings.TrimRight(body[:i], " \t"), body[i:]
				}
			}
		}
	}

	return body, ""
}

// unquote 去除值两端成对的引号
func (c Codec) unquote(value string) string {
	if c.Quote == "" || len(value) < 2 {
		return value
	}
	if quote := value[0]; (quote == '\'' || quote == '"') && value[len(value)-1] == quote {
		return value[1 : len(value)-1]
	}

	return value
}

// format 拼出一条完整的配置行
func (c Codec) format(key, value string) string {
	return key + c.Assign + c.Quote + value + c.Quote + c.Terminator
}

// comment 注释掉配置项时使用的前缀
func (c Codec) comment() string {
	if len(c.Comments) == 0 {
		return "#"
	}

	return c.Comments[0]
}

// commentOf 返回该行命中的注释前缀，非注释行返回空串
func (c Codec) commentOf(trimmed string) string {
	for _, prefix := range c.Comments {
		if strings.HasPrefix(trimmed, prefix) {
			return prefix
		}
	}

	return ""
}

// trailing 把行尾注释接回改写后的行
func trailing(comment string) string {
	if comment == "" {
		return ""
	}

	return " " + comment
}

// sectionName 解析 [section] 行
func sectionName(raw string) (string, bool) {
	trimmed := strings.TrimSpace(raw)
	if !strings.HasPrefix(trimmed, "[") || !strings.HasSuffix(trimmed, "]") {
		return "", false
	}

	return strings.TrimSpace(trimmed[1 : len(trimmed)-1]), true
}

// indentOf 取出行首缩进
func indentOf(raw string) string {
	return raw[:len(raw)-len(strings.TrimLeft(raw, " \t"))]
}
