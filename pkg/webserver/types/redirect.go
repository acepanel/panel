package types

import "strings"

// DefaultRedirectStatus 未指定状态码时的默认值
const DefaultRedirectStatus = 308

// Apache 与 OpenLiteSpeed 的重写规则里 % 与 $ 是反向引用的前缀，目标地址里的字面量（如 %20）要转义
var (
	rewriteTargetEscaper   = strings.NewReplacer(`%`, `\%`, `$`, `\$`)
	rewriteTargetUnescaper = strings.NewReplacer(`\%`, `%`, `\$`, `$`)
)

type RedirectType string

const (
	RedirectType404  RedirectType = "404"  // 404 重定向
	RedirectTypeHost RedirectType = "host" // 主机名重定向
	RedirectTypeURL  RedirectType = "url"  // URL 重定向
)

type Redirect struct {
	Type       RedirectType `json:"type"`        // 重定向类型
	From       string       `json:"from"`        // 源地址，如: "example.com", "http://example.com", "/old"
	To         string       `json:"to"`          // 目标地址，如: "https://example.com"
	KeepURI    bool         `json:"keep_uri"`    // 是否保持 URI 不变（即保留请求参数）
	StatusCode int          `json:"status_code"` // 自定义状态码，如: 301, 302, 307, 308，默认 308
}

func (r Redirect) Status() int {
	if r.StatusCode == 0 {
		return DefaultRedirectStatus
	}
	return r.StatusCode
}

// EscapeRewriteTarget 把目标地址写成重写规则替换串里的字面量
func EscapeRewriteTarget(to string) string {
	return rewriteTargetEscaper.Replace(to)
}

// CutRewriteTarget 从重写规则的替换串拆出目标地址与接在后面的 URI 后缀，后缀前面是转义符时它是目标自己的字面量
func CutRewriteTarget(target, suffix string) (string, bool) {
	to, keepURI := strings.CutSuffix(target, suffix)
	if keepURI && strings.HasSuffix(to, `\`) {
		to, keepURI = target, false
	}
	return rewriteTargetUnescaper.Replace(to), keepURI
}
