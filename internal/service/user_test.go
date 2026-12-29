package service

import (
	"bytes"
	"context"
	"crypto/hpke"
	"crypto/mlkem"
	"encoding/base64"
	"encoding/json"
	"errors"
	"log/slog"
	"net/http"
	"net/http/httptest"
	"testing"
	"testing/synctest"
	"time"

	"github.com/go-chi/chi/v5"
	"github.com/leonelquinteros/gotext"
	"github.com/libtnb/assert/check"
	"github.com/libtnb/assert/must"
	"github.com/pquerna/otp/totp"

	"github.com/acepanel/panel/v3/internal/biz"
	"github.com/acepanel/panel/v3/internal/middleware"
	mocks "github.com/acepanel/panel/v3/internal/mocks/biz"
	"github.com/acepanel/panel/v3/internal/request"
	"github.com/acepanel/panel/v3/pkg/config"
)

const loginPassword = "密码:🔐secret-1"

// loginClient 模拟登录页的加密提交流程
type loginClient struct {
	t     *testing.T
	svc   *UserService
	users *mocks.UserRepo
}

func newLoginClient(t *testing.T) (*loginClient, *mocks.UserSessionRepo, *mocks.DailySummaryRepo) {
	t.Helper()
	locale := gotext.NewLocale("", "en")
	log := slog.New(slog.DiscardHandler)

	users := &mocks.UserRepo{
		CheckPasswordFunc: func(username, password string) (*biz.User, error) {
			if username != "admin" || password != loginPassword {
				return nil, errors.New("username or password error")
			}
			return &biz.User{ID: 7, Username: "admin"}, nil
		},
		GetFunc: func(id uint) (*biz.User, error) {
			return &biz.User{ID: id, Username: "admin"}, nil
		},
	}
	sessions := &mocks.UserSessionRepo{
		CreateFunc: func(uint, string, string, bool) (string, error) {
			return "token", nil
		},
		AuthenticateFunc: func(token, _ string) (*biz.UserSession, error) {
			if token != "token" {
				return nil, errors.New("session expired")
			}
			return &biz.UserSession{UserID: 7}, nil
		},
		DeleteFunc: func(string) error {
			return nil
		},
	}
	summaries := &mocks.DailySummaryRepo{AddFunc: func([]*biz.DailySummary) error { return nil }}
	// 未订阅任何事件，登录通知不发送
	settings := &mocks.SettingRepo{
		GetSliceFunc: func(biz.SettingKey, ...[]string) ([]string, error) { return nil, nil },
		GetFunc:      func(biz.SettingKey, ...string) (string, error) { return "", nil },
	}

	svc := NewUserService(
		biz.NewNotifyUsecase(locale, log, &mocks.NotifyChannelRepo{}, settings),
		biz.NewUserSessionUsecase(biz.NewDailySummaryUsecase(locale, log, summaries, nil, nil, nil), sessions),
		biz.NewUserUsecase(locale, log, users),
		&config.Config{},
		locale,
		log,
	)
	return &loginClient{t: t, svc: svc, users: users}, sessions, summaries
}

func (c *loginClient) credentials(password, passCode string) request.UserLogin {
	c.t.Helper()
	rec := httptest.NewRecorder()
	c.svc.GetKey(rec, httptest.NewRequest(http.MethodGet, "/api/user/key", nil))
	must.Equal(c.t, rec.Code, http.StatusOK)
	check.Equal(c.t, rec.Header().Get("Cache-Control"), "no-store")

	var resp struct {
		Data struct {
			Key   []byte `json:"key"`
			Nonce string `json:"nonce"`
		} `json:"data"`
	}
	must.NoError(c.t, json.Unmarshal(rec.Body.Bytes(), &resp))
	key, err := hpke.MLKEM1024().NewPublicKey(resp.Data.Key)
	must.NoError(c.t, err)
	plain, err := json.Marshal(map[string]string{"username": "admin", "password": password, "pass_code": passCode})
	must.NoError(c.t, err)
	info := []byte("AcePanel login v1:" + resp.Data.Nonce)
	ciphertext, err := hpke.Seal(key, hpke.HKDFSHA512(), hpke.AES256GCM(), info, plain)
	must.NoError(c.t, err)
	return request.UserLogin{Nonce: resp.Data.Nonce, Ciphertext: base64.StdEncoding.EncodeToString(ciphertext)}
}

// 保留原切片，验证缓存删除时也清零了底层数据
func (c *loginClient) seed(nonce string) []byte {
	c.t.Helper()
	keys := c.svc.loginKeys
	keys.mu.Lock()
	defer keys.mu.Unlock()
	seed := keys.entries[nonce].value
	must.Len(c.t, seed, mlkem.SeedSize)
	return seed
}

func (c *loginClient) login(credentials request.UserLogin) *httptest.ResponseRecorder {
	c.t.Helper()
	body, err := json.Marshal(credentials)
	must.NoError(c.t, err)
	req := httptest.NewRequest(http.MethodPost, "/api/user/login", bytes.NewReader(body))
	req.Header.Set("Content-Type", "application/json")
	req = req.WithContext(context.WithValue(req.Context(), chi.RouteCtxKey, chi.NewRouteContext()))
	rec := httptest.NewRecorder()
	c.svc.Login(rec, req)
	return rec
}

func TestUserLogin(t *testing.T) {
	client, sessions, summaries := newLoginClient(t)

	rec := client.login(client.credentials(loginPassword, ""))
	must.Equal(t, rec.Code, http.StatusOK)
	cookies := rec.Result().Cookies()
	must.Equal(t, len(cookies), 1)
	check.Equal(t, cookies[0].Name, middleware.SessionCookie)
	check.Equal(t, cookies[0].Value, "token")
	check.True(t, cookies[0].Secure)

	rec = client.login(client.credentials("wrong", ""))
	check.Equal(t, rec.Code, http.StatusForbidden)
	check.Equal(t, len(rec.Result().Cookies()), 0)
	check.Equal(t, len(sessions.CreateCalls()), 1)
	must.Len(t, summaries.AddCalls(), 1)
	check.Equal(t, summaries.AddCalls()[0].Items[0].Metric, biz.DailyMetricLogin)
}

func TestUserLoginRejectsReplay(t *testing.T) {
	client, sessions, _ := newLoginClient(t)
	req := client.credentials(loginPassword, "")

	seed := client.seed(req.Nonce)
	must.Equal(t, client.login(req).Code, http.StatusOK)
	check.True(t, bytes.Equal(seed, make([]byte, mlkem.SeedSize)))
	check.Equal(t, client.login(req).Code, http.StatusForbidden)
	check.Len(t, client.users.CheckPasswordCalls(), 1)
	check.Len(t, sessions.CreateCalls(), 1)
}

func TestUserLoginExpired(t *testing.T) {
	synctest.Test(t, func(t *testing.T) {
		client, sessions, _ := newLoginClient(t)
		req := client.credentials(loginPassword, "")
		seed := client.seed(req.Nonce)

		time.Sleep(pendingTTL)
		synctest.Wait()
		check.Empty(t, client.svc.loginKeys.entries)
		check.True(t, bytes.Equal(seed, make([]byte, mlkem.SeedSize)))
		check.Equal(t, client.login(req).Code, http.StatusForbidden)
		check.Empty(t, client.users.CheckPasswordCalls())
		check.Empty(t, sessions.CreateCalls())
	})
}

func TestUserLoginInvalidCiphertext(t *testing.T) {
	client, sessions, _ := newLoginClient(t)
	req := client.credentials(loginPassword, "")
	other := client.credentials(loginPassword, "")
	check.NotEqual(t, req.Nonce, other.Nonce)
	malformed := request.UserLogin{Nonce: client.credentials(loginPassword, "").Nonce, Ciphertext: "!"}
	check.Equal(t, client.login(malformed).Code, http.StatusForbidden)
	mixed := request.UserLogin{Nonce: other.Nonce, Ciphertext: req.Ciphertext}
	check.Equal(t, client.login(mixed).Code, http.StatusForbidden)
	check.Equal(t, client.login(other).Code, http.StatusForbidden)

	tampered := req
	raw, err := base64.StdEncoding.DecodeString(req.Ciphertext)
	must.NoError(t, err)
	raw[len(raw)-1] ^= 1
	tampered.Ciphertext = base64.StdEncoding.EncodeToString(raw)
	seed := client.seed(req.Nonce)
	check.Equal(t, client.login(tampered).Code, http.StatusForbidden)
	check.True(t, bytes.Equal(seed, make([]byte, mlkem.SeedSize)))
	check.Equal(t, client.login(req).Code, http.StatusForbidden)
	check.Empty(t, client.users.CheckPasswordCalls())
	check.Empty(t, sessions.CreateCalls())
}

func TestUserLoginCaptchaBeforeDecryption(t *testing.T) {
	client, sessions, _ := newLoginClient(t)
	client.svc.conf.HTTP.LoginCaptcha = true
	for range loginFailThreshold {
		must.Equal(t, client.login(client.credentials("wrong", "")).Code, http.StatusForbidden)
	}
	req := client.credentials(loginPassword, "")
	check.Equal(t, client.login(req).Code, http.StatusForbidden)
	check.Len(t, client.users.CheckPasswordCalls(), loginFailThreshold)
	check.Empty(t, sessions.CreateCalls())

	// 图形验证码失败时尚未消耗登录密钥
	client.svc.conf.HTTP.LoginCaptcha = false
	check.Equal(t, client.login(req).Code, http.StatusOK)
}

func TestUserLoginTwoFA(t *testing.T) {
	client, sessions, _ := newLoginClient(t)
	const secret = "JBSWY3DPEHPK3PXP"
	client.users.CheckPasswordFunc = func(_, _ string) (*biz.User, error) {
		return &biz.User{ID: 7, Username: "admin", TwoFA: secret}, nil
	}
	check.Equal(t, client.login(client.credentials(loginPassword, "")).Code, http.StatusForbidden)
	code, err := totp.GenerateCode(secret, time.Now())
	must.NoError(t, err)
	check.Equal(t, client.login(client.credentials(loginPassword, code)).Code, http.StatusOK)
	check.Len(t, sessions.CreateCalls(), 1)
}

func TestUserLogout(t *testing.T) {
	client, sessions, _ := newLoginClient(t)

	req := httptest.NewRequest(http.MethodPost, "/api/user/logout", nil)
	req.Header.Set("Cookie", middleware.SessionCookie+"=token")
	rec := httptest.NewRecorder()
	client.svc.Logout(rec, req)

	must.Equal(t, rec.Code, http.StatusOK)
	must.Equal(t, len(sessions.DeleteCalls()), 1)
	check.Equal(t, sessions.DeleteCalls()[0].Token, "token")
	cookies := rec.Result().Cookies()
	must.Equal(t, len(cookies), 1)
	check.True(t, cookies[0].MaxAge < 0)
	check.True(t, cookies[0].Secure)
}

func TestUserIsLogin(t *testing.T) {
	client, _, _ := newLoginClient(t)

	tests := []struct {
		name  string
		token string
		want  string
	}{
		{name: "有效会话", token: "token", want: "true"},
		{name: "失效会话", token: "stale", want: "false"},
	}

	for _, tt := range tests {
		t.Run(tt.name, func(t *testing.T) {
			req := httptest.NewRequest(http.MethodGet, "/api/user/is_login", nil)
			req.Header.Set("Cookie", middleware.SessionCookie+"="+tt.token)
			rec := httptest.NewRecorder()
			client.svc.IsLogin(rec, req)

			var resp struct {
				Data json.RawMessage `json:"data"`
			}
			must.NoError(t, json.Unmarshal(rec.Body.Bytes(), &resp))
			check.Equal(t, string(resp.Data), tt.want)
		})
	}
}
