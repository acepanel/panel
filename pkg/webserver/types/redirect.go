package types

import "strings"

// DefaultRedirectStatus 未指定状态码时的默认值
const DefaultRedirectStatus = 308

// 重写规则里 % 与 $ 是反向引用前缀，目标中的字面量须转义
var (
	rewriteTargetEscaper   = strings.NewReplacer(`%`, `\%`, `$`, `\$`)
	rewriteTargetUnescaper = strings.NewReplacer(`\%`, `%`, `\$`, `$`)
)

type RedirectType string

const (
	RedirectType404  RedirectType = "404"
	RedirectTypeHost RedirectType = "host"
	RedirectTypeURL  RedirectType = "url"
)

type Redirect struct {
	Type       RedirectType `json:"type"`
	From       string       `json:"from"` // 主机名或路径，取决于 Type
	To         string       `json:"to"`
	KeepURI    bool         `json:"keep_uri"`    // 保留原请求 URI
	StatusCode int          `json:"status_code"` // 301、302、307、308，默认 308
}

func (r Redirect) Status() int {
	if r.StatusCode == 0 {
		return DefaultRedirectStatus
	}
	return r.StatusCode
}

// EscapeRewriteTarget 转义目标地址中的 % 与 $
func EscapeRewriteTarget(to string) string {
	return rewriteTargetEscaper.Replace(to)
}

// CutRewriteTarget 拆出目标地址与 URI 后缀，被转义的后缀属于目标
func CutRewriteTarget(target, suffix string) (string, bool) {
	to, keepURI := strings.CutSuffix(target, suffix)
	if keepURI && strings.HasSuffix(to, `\`) {
		to, keepURI = target, false
	}
	return rewriteTargetUnescaper.Replace(to), keepURI
}
