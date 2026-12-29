package cookie

import (
	"net/http"
	"net/http/httptest"
	"testing"
	"time"

	"github.com/libtnb/assert/check"
	"github.com/libtnb/assert/must"
)

func TestSet(t *testing.T) {
	w := httptest.NewRecorder()
	Set(w, "session", "token", time.Hour)

	cookies := w.Result().Cookies()
	must.Equal(t, len(cookies), 1)
	check.Equal(t, cookies[0].Value, "token")
	check.Equal(t, cookies[0].Path, "/")
	check.Equal(t, cookies[0].MaxAge, 3600)
	check.True(t, cookies[0].HttpOnly)
	check.True(t, cookies[0].Secure)
	check.Equal(t, cookies[0].SameSite, http.SameSiteLaxMode)
}

func TestGet(t *testing.T) {
	r := httptest.NewRequest(http.MethodGet, "/", nil)
	check.Equal(t, Get(r, "session"), "")

	r.Header.Set("Cookie", "session=token")
	check.Equal(t, Get(r, "session"), "token")
}

func TestClear(t *testing.T) {
	w := httptest.NewRecorder()
	Clear(w, "session")

	cookies := w.Result().Cookies()
	must.Equal(t, len(cookies), 1)
	check.Equal(t, cookies[0].Value, "")
	check.True(t, cookies[0].MaxAge < 0)
	check.True(t, cookies[0].Secure)
}
