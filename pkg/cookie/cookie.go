// Package cookie 读写仅供服务端使用的 Cookie
package cookie

import (
	"net/http"
	"time"
)

// Get 取 Cookie 的值，不存在时返回空串
func Get(r *http.Request, name string) string {
	c, err := r.Cookie(name)
	if err != nil {
		return ""
	}

	return c.Value
}

// Set 写入仅通过 HTTPS 发送、脚本不可读的 Cookie
func Set(w http.ResponseWriter, name, value string, ttl time.Duration) {
	http.SetCookie(w, &http.Cookie{
		Name:     name,
		Value:    value,
		Path:     "/",
		MaxAge:   int(ttl.Seconds()),
		HttpOnly: true,
		Secure:   true,
		SameSite: http.SameSiteLaxMode,
	})
}

// Clear 让浏览器删除 Cookie
func Clear(w http.ResponseWriter, name string) {
	Set(w, name, "", -time.Second)
}
