package middleware

import (
	"net/http"

	"github.com/leonelquinteros/gotext"
)

// crossOrigin 拒绝跨源写请求
func crossOrigin(t *gotext.Locale) func(next http.Handler) http.Handler {
	protection := http.NewCrossOriginProtection()

	return func(next http.Handler) http.Handler {
		return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
			// 公开路径不依赖 Cookie，允许任意来源
			if !isPublicPath(r.URL.Path) && protection.Check(r) != nil {
				abort(w, http.StatusForbidden, t.Get("cross-origin request denied"))
				return
			}
			next.ServeHTTP(w, r)
		})
	}
}
