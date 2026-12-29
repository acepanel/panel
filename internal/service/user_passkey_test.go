package service

import (
	"net/http"
	"net/http/httptest"
	"testing"

	"github.com/libtnb/assert/check"
	"github.com/libtnb/assert/must"
)

func TestPasskeyHTTPSOrigin(t *testing.T) {
	req := httptest.NewRequest(http.MethodPost, "/api/user/passkey", nil)
	req.Host = "panel.example.com:8443"
	req.Header.Set("X-Forwarded-Proto", "http")

	wa, err := (&UserPasskeyService{}).newWebAuthn(req)
	must.NoError(t, err)
	check.Equal(t, wa.Config.RPID, "panel.example.com")
	check.DeepEqual(t, wa.Config.RPOrigins, []string{"https://panel.example.com:8443"})
}
