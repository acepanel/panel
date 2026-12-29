package service

import (
	"context"
	"encoding/json"
	"net/http"
	"net/http/httptest"
	"testing"

	"github.com/go-webauthn/webauthn/protocol"
	"github.com/go-webauthn/webauthn/webauthn"
	"github.com/libtnb/assert/check"
	"github.com/libtnb/assert/must"

	"github.com/acepanel/panel/v3/internal/biz"
	mocks "github.com/acepanel/panel/v3/internal/mocks/biz"
)

func TestPasskeyRegistrationAlgorithms(t *testing.T) {
	users := &mocks.UserRepo{GetFunc: func(id uint) (*biz.User, error) {
		return &biz.User{ID: id, Username: "admin"}, nil
	}}
	passkeys := &mocks.UserPasskeyRepo{ListFunc: func(uint) ([]*biz.UserPasskey, error) {
		return nil, nil
	}}
	svc := &UserPasskeyService{
		userRepo:        biz.NewUserUsecase(nil, nil, users),
		userPasskeyRepo: biz.NewUserPasskeyUsecase(nil, nil, passkeys),
		registers:       newPendingStore[webauthn.SessionData](nil),
	}
	ctx := context.WithValue(t.Context(), "user_id", uint64(7)) //nolint:staticcheck
	req := httptest.NewRequestWithContext(ctx, http.MethodPost, "https://panel.example.com/api/user/passkey/register", nil)
	rec := httptest.NewRecorder()
	svc.BeginRegister(rec, req)
	must.Equal(t, rec.Code, http.StatusOK)

	var resp Envelope[protocol.CredentialCreation]
	must.NoError(t, json.Unmarshal(rec.Body.Bytes(), &resp))
	want := webauthn.CredentialParametersPQCRecommendedL3()
	check.DeepEqual(t, resp.Data.Response.Parameters, want)
	cookies := rec.Result().Cookies()
	must.Len(t, cookies, 1)
	session, ok := svc.registers.Take(cookies[0].Value)
	must.True(t, ok)
	check.DeepEqual(t, session.CredParams, want)
}

func TestPasskeyHTTPSOrigin(t *testing.T) {
	req := httptest.NewRequest(http.MethodPost, "/api/user/passkey", nil)
	req.Host = "panel.example.com:8443"
	req.Header.Set("X-Forwarded-Proto", "http")

	wa, err := (&UserPasskeyService{}).newWebAuthn(req)
	must.NoError(t, err)
	check.Equal(t, wa.Config.RPID, "panel.example.com")
	check.DeepEqual(t, wa.Config.RPOrigins, []string{"https://panel.example.com:8443"})
}
