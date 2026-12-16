package types

import (
	"cmp"
	"slices"
	"strings"
)

// LocationKind nginx 写法的 location 匹配方式
type LocationKind uint8

const (
	LocationPrefix   LocationKind = iota // 前缀匹配，含 ^~
	LocationExact                        // = 精确匹配
	LocationRegex                        // ~ 正则
	LocationRegexAny                     // ~* 正则，不区分大小写
)

// ParseLocation 拆出匹配方式与路径，操作符后可无空格
func ParseLocation(location string) (LocationKind, string) {
	location = strings.TrimSpace(location)
	for _, op := range []struct {
		prefix string
		kind   LocationKind
	}{
		{"~*", LocationRegexAny},
		{"~", LocationRegex},
		{"=", LocationExact},
		{"^~", LocationPrefix},
	} {
		if rest, ok := strings.CutPrefix(location, op.prefix); ok {
			return op.kind, strings.TrimSpace(rest)
		}
	}

	return LocationPrefix, location
}

func NormalizePath(path string) string {
	path = strings.TrimSpace(path)
	if !strings.HasPrefix(path, "/") {
		return "/" + path
	}
	return path
}

// ProxyOrder 返回按 nginx location 优先级排序的下标
func ProxyOrder(proxies []Proxy) []int {
	rank := func(location string) (int, int) {
		switch kind, rest := ParseLocation(location); {
		case kind == LocationExact:
			return 0, 0
		case kind == LocationRegex, kind == LocationRegexAny:
			return 2, 0
		case strings.HasPrefix(strings.TrimSpace(location), "^~"):
			return 1, -len(rest)
		default:
			return 3, -len(rest)
		}
	}
	order := make([]int, len(proxies))
	for i := range order {
		order[i] = i
	}
	slices.SortStableFunc(order, func(a, b int) int {
		ra, la := rank(proxies[a].Location)
		rb, lb := rank(proxies[b].Location)
		return cmp.Or(ra-rb, la-lb)
	})
	return order
}

// UnquoteMeta 还原 regexp.QuoteMeta 转义过的字面量
func UnquoteMeta(s string) string {
	var b strings.Builder
	for i := 0; i < len(s); i++ {
		if s[i] == '\\' && i+1 < len(s) {
			i++
		}
		b.WriteByte(s[i])
	}
	return b.String()
}
