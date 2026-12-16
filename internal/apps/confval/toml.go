package confval

import (
	"slices"
	"strconv"
	"strings"

	"github.com/spf13/cast"
)

// tomlCodec 不设 Quote，引号由 formatTOML 处理
var tomlCodec = Codec{Delim: "=", Assign: " = ", Comments: []string{"#"}, InlineComment: true}

// getTOML 读取根表配置项，兼容点号键与分组写法
func getTOML(content, key string) string {
	section, leaf, nested := cutLast(key)

	current := ""
	for raw := range strings.SplitSeq(content, "\n") {
		if name, ok := tableName(raw); ok {
			current = name
			continue
		}

		parsed := tomlCodec.parse(raw)
		if !parsed.ok || parsed.commented != "" {
			continue
		}
		matched := (current == "" && parsed.key == key) || (nested && current == section && parsed.key == leaf)
		if matched {
			return unquoteTOML(parsed.value)
		}
	}

	return ""
}

// setTOML 写入根表配置项，值为空时注释掉该项
func setTOML(content, key string, value any) string {
	literal := formatTOML(value)
	section, leaf, nested := cutLast(key)

	raws := strings.Split(content, "\n")
	result := make([]string, 0, len(raws)+1)
	current := ""
	found := false
	// 新键须插在首个表头前才属于根表
	firstTable := -1

	for _, raw := range raws {
		if name, ok := tableName(raw); ok {
			current = name
			if firstTable < 0 {
				firstTable = len(result)
			}
			result = append(result, raw)
			continue
		}

		parsed := tomlCodec.parse(raw)
		matched := parsed.ok && ((current == "" && parsed.key == key) || (nested && current == section && parsed.key == leaf))
		if !matched || found {
			result = append(result, raw)
			continue
		}
		found = true

		if literal == "" {
			if parsed.commented == "" {
				result = append(result, parsed.indent+"# "+strings.TrimSpace(raw))
			} else {
				result = append(result, raw)
			}
			continue
		}

		result = append(result, parsed.indent+parsed.key+tomlCodec.Assign+literal+trailing(parsed.comment))
	}

	if found || literal == "" {
		return strings.Join(result, "\n")
	}

	if firstTable < 0 {
		firstTable = len(result)
	}

	return strings.Join(slices.Insert(result, firstTable, key+tomlCodec.Assign+literal), "\n")
}

// formatTOML 空字符串返回空串，表示注释掉该项
func formatTOML(value any) string {
	switch v := value.(type) {
	case string:
		if v == "" {
			return ""
		}
		return strconv.Quote(v)
	case bool:
		return strconv.FormatBool(v)
	default:
		return cast.ToString(v)
	}
}

// unquoteTOML 去除字符串值的引号
func unquoteTOML(value string) string {
	if len(value) >= 2 && value[0] == '\'' && value[len(value)-1] == '\'' {
		return value[1 : len(value)-1]
	}
	if unquoted, err := strconv.Unquote(value); err == nil {
		return unquoted
	}

	return value
}

// tableName 解析 [table] 与 [[table]] 行
func tableName(raw string) (string, bool) {
	name, ok := sectionName(raw)
	return strings.Trim(name, "[]"), ok
}

// cutLast 按最后一个点号切分键
func cutLast(key string) (section, leaf string, nested bool) {
	before, after, ok := strings.CutLast(key, ".")
	if !ok {
		return "", key, false
	}

	return before, after, true
}
