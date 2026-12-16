package middleware

import (
	"net/http"

	"github.com/leonelquinteros/gotext"

	"github.com/acepanel/panel/v3/internal/app"
)

// status 面板升级期间拒绝请求
func status(t *gotext.Locale) func(next http.Handler) http.Handler {
	return func(next http.Handler) http.Handler {
		return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
			if app.Status.Load() == app.StatusUpgrade {
				abort(w, http.StatusServiceUnavailable, t.Get("panel is upgrading, please refresh later"))
				return
			}
			next.ServeHTTP(w, r)
		})
	}
}
