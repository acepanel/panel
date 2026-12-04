package middleware

import (
	"net/http"

	"github.com/leonelquinteros/gotext"
)

// crossOrigin 拒绝其它源发来的写请求：Cookie 不按端口隔离，同主机其它端口上的页面发请求也会带上面板会话
func crossOrigin(t *gotext.Locale) func(next http.Handler) http.Handler {
	protection := http.NewCrossOriginProtection()

	return func(next http.Handler) http.Handler {
		return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
			// Webhook 凭地址里的密钥调用、不认 Cookie，本来就允许任何来源触发
			if !isPublicPath(r.URL.Path) && protection.Check(r) != nil {
				abort(w, http.StatusForbidden, t.Get("cross-origin request denied"))
				return
			}
			next.ServeHTTP(w, r)
		})
	}
}
