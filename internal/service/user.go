package service

import (
	"bytes"
	"crypto/hpke"
	"crypto/mlkem"
	"encoding/base64"
	"encoding/json"
	"image/png"
	"log/slog"
	"net/http"
	"time"

	"github.com/dchest/captcha"
	"github.com/leonelquinteros/gotext"
	"github.com/libtnb/chix/v2"
	"github.com/pquerna/otp/totp"
	"github.com/spf13/cast"

	"github.com/acepanel/panel/v3/internal/biz"
	"github.com/acepanel/panel/v3/internal/middleware"
	"github.com/acepanel/panel/v3/internal/request"
	"github.com/acepanel/panel/v3/pkg/config"
	"github.com/acepanel/panel/v3/pkg/cookie"
)

// loginFailThreshold 失败达到该次数后需要验证码
const loginFailThreshold = 3

type UserService struct {
	t               *gotext.Locale
	log             *slog.Logger
	conf            *config.Config
	userRepo        *biz.UserUsecase
	userSessionRepo *biz.UserSessionUsecase
	notifyRepo      *biz.NotifyUsecase
	guard           *loginGuard
	loginKeys       *pendingStore[[]byte] // 每次登录只暂存 64 字节的 ML-KEM 私钥种子
}

func NewUserService(
	notifyUsecase *biz.NotifyUsecase,
	userSessionUsecase *biz.UserSessionUsecase,
	userUsecase *biz.UserUsecase,
	conf *config.Config,
	t *gotext.Locale,
	log *slog.Logger,
) *UserService {
	return &UserService{
		t:               t,
		log:             log,
		conf:            conf,
		userRepo:        userUsecase,
		userSessionRepo: userSessionUsecase,
		notifyRepo:      notifyUsecase,
		guard:           newLoginGuard(),
		loginKeys:       newPendingStore(func(seed []byte) { clear(seed) }),
	}
}

type LoginKey struct {
	Key   string `json:"key"`
	Nonce string `json:"nonce"`
}

// GetKey 获取一次性登录公钥，禁止缓存后重复使用
func (s *UserService) GetKey(w http.ResponseWriter, r *http.Request) {
	w.Header().Set("Cache-Control", "no-store")
	key, err := mlkem.GenerateKey1024()
	if err != nil {
		ErrorSystem(w)
		return
	}

	nonce, ok := s.loginKeys.Put(key.Bytes())
	if !ok {
		Error(w, http.StatusServiceUnavailable, s.t.Get("too many logins in progress, please try again later"))
		return
	}

	Success(w, LoginKey{
		Key:   base64.StdEncoding.EncodeToString(key.EncapsulationKey().Bytes()),
		Nonce: nonce,
	})
}

func (s *UserService) GetCaptcha(w http.ResponseWriter, r *http.Request) {
	if !s.conf.HTTP.LoginCaptcha || s.guard.Count(clientIP(r, s.conf)) < loginFailThreshold {
		Success(w, chix.M{
			"required": false,
		})
		return
	}

	captchaID := captcha.NewLen(4)
	var buf bytes.Buffer
	if err := captcha.WriteImage(&buf, captchaID, 150, 50); err != nil {
		Error(w, http.StatusInternalServerError, "%v", err)
		return
	}

	Success(w, chix.M{
		"required": true,
		"id":       captchaID,
		"image":    base64.StdEncoding.EncodeToString(buf.Bytes()),
	})
}

type loginCredentials struct {
	Username string `json:"username"`
	Password string `json:"password"`
	PassCode string `json:"pass_code"`
}

func (s *UserService) decryptLogin(req *request.UserLogin) (*loginCredentials, bool) {
	// 先取走私钥，密文无效时也不能复用
	seed, ok := s.loginKeys.Take(req.Nonce)
	if !ok {
		return nil, false
	}
	defer clear(seed)
	ciphertext, err := base64.StdEncoding.DecodeString(req.Ciphertext)
	if err != nil {
		return nil, false
	}
	key, err := hpke.MLKEM1024().NewPrivateKey(seed)
	if err != nil {
		return nil, false
	}
	info := []byte("AcePanel login v1:" + req.Nonce)
	plaintext, err := hpke.Open(key, hpke.HKDFSHA512(), hpke.AES256GCM(), info, ciphertext)
	if err != nil {
		return nil, false
	}
	defer clear(plaintext)
	var credentials loginCredentials
	if err := json.Unmarshal(plaintext, &credentials); err != nil || credentials.Username == "" || credentials.Password == "" {
		return nil, false
	}
	return &credentials, true
}

func (s *UserService) Login(w http.ResponseWriter, r *http.Request) {
	r.Body = http.MaxBytesReader(w, r.Body, 8<<10)
	req, err := Bind[request.UserLogin](r)
	if err != nil {
		Error(w, http.StatusUnprocessableEntity, "%v", err)
		return
	}

	ip := clientIP(r, s.conf)
	if s.conf.HTTP.LoginCaptcha && s.guard.Count(ip) >= loginFailThreshold {
		if !captcha.VerifyString(req.CaptchaID, req.CaptchaCode) {
			Error(w, http.StatusForbidden, s.t.Get("invalid captcha code"))
			return
		}
	}

	credentials, ok := s.decryptLogin(req)
	if !ok {
		Error(w, http.StatusForbidden, s.t.Get("invalid key, please refresh the page"))
		return
	}

	user, err := s.userRepo.CheckPassword(credentials.Username, credentials.Password)
	if err != nil {
		s.loginFailed(r, ip, credentials.Username)
		Error(w, http.StatusForbidden, "%v", err)
		return
	}

	// 2FA 失败同样计入失败次数
	if user.TwoFA != "" {
		if valid := totp.Validate(credentials.PassCode, user.TwoFA); !valid {
			s.loginFailed(r, ip, credentials.Username)
			Error(w, http.StatusForbidden, s.t.Get("invalid 2FA code"))
			return
		}
	}

	s.guard.Reset(ip)

	token, err := s.userSessionRepo.Create(user.ID, ip, r.UserAgent(), false)
	if err != nil {
		Error(w, http.StatusInternalServerError, "%v", err)
		return
	}
	cookie.Set(w, middleware.SessionCookie, token, s.conf.Session.TTL())

	s.notifyRepo.SendEvent(biz.NotifyEventLogin, s.t.Get("[AcePanel] Panel Login"), biz.NotifyBody(s.t.Get("panel login detected"), [][2]string{
		{s.t.Get("Username"), user.Username},
		{s.t.Get("IP"), ip},
		{s.t.Get("User Agent"), r.UserAgent()},
		{s.t.Get("Time"), time.Now().Format(time.DateTime)},
	}))

	s.log.Info(s.t.Get("user logged in"), slog.String("type", biz.OperationTypeUser), slog.Uint64("operator_id", uint64(user.ID)), slog.String("username", user.Username), slog.String("ip", ip), slog.String("method", "password"))

	Success(w, nil)
}

func (s *UserService) Logout(w http.ResponseWriter, r *http.Request) {
	token := cookie.Get(r, middleware.SessionCookie)
	ip := clientIP(r, s.conf)

	session, err := s.userSessionRepo.Authenticate(token, ip)
	if err == nil {
		if err = s.userSessionRepo.Delete(token); err != nil {
			Error(w, http.StatusInternalServerError, "%v", err)
			return
		}
		if user, err := s.userRepo.Get(session.UserID); err == nil {
			s.log.Info(s.t.Get("user logged out"), slog.String("type", biz.OperationTypeUser), slog.Uint64("operator_id", uint64(user.ID)), slog.String("username", user.Username), slog.String("ip", ip))
		}
	}
	cookie.Clear(w, middleware.SessionCookie)

	Success(w, nil)
}

func (s *UserService) IsLogin(w http.ResponseWriter, r *http.Request) {
	_, err := s.userSessionRepo.Authenticate(cookie.Get(r, middleware.SessionCookie), clientIP(r, s.conf))
	Success(w, err == nil)
}

func (s *UserService) IsTwoFA(w http.ResponseWriter, r *http.Request) {
	req, err := Bind[request.UserIsTwoFA](r)
	if err != nil {
		Error(w, http.StatusUnprocessableEntity, "%v", err)
		return
	}

	twoFA, _ := s.userRepo.IsTwoFA(req.Username)
	Success(w, twoFA)
}

func (s *UserService) Info(w http.ResponseWriter, r *http.Request) {
	userID := uint(biz.OperatorID(r.Context()))
	if userID == 0 {
		ErrorSystem(w)
		return
	}

	user, err := s.userRepo.Get(userID)
	if err != nil {
		ErrorSystem(w)
		return
	}

	Success(w, chix.M{
		"id":       user.ID,
		"role":     []string{"admin"},
		"username": user.Username,
		"email":    user.Email,
	})
}

func (s *UserService) List(w http.ResponseWriter, r *http.Request) {
	req, err := Bind[request.Paginate](r)
	if err != nil {
		Error(w, http.StatusUnprocessableEntity, "%v", err)
		return
	}

	users, total, err := s.userRepo.List(r.Context(), req.Page, req.Limit)
	if err != nil {
		Error(w, http.StatusInternalServerError, "%v", err)
		return
	}

	Success(w, chix.M{
		"total": total,
		"items": users,
	})
}

func (s *UserService) Create(w http.ResponseWriter, r *http.Request) {
	req, err := Bind[request.UserCreate](r)
	if err != nil {
		Error(w, http.StatusUnprocessableEntity, "%v", err)
		return
	}

	user, err := s.userRepo.Create(r.Context(), req.Username, req.Password, req.Email)
	if err != nil {
		Error(w, http.StatusInternalServerError, "%v", err)
		return
	}

	Success(w, user)
}

func (s *UserService) UpdateUsername(w http.ResponseWriter, r *http.Request) {
	req, err := Bind[request.UserUpdateUsername](r)
	if err != nil {
		Error(w, http.StatusUnprocessableEntity, "%v", err)
		return
	}

	if err = s.userRepo.UpdateUsername(r.Context(), req.ID, req.Username); err != nil {
		Error(w, http.StatusInternalServerError, "%v", err)
		return
	}

	Success(w, nil)
}

func (s *UserService) UpdatePassword(w http.ResponseWriter, r *http.Request) {
	req, err := Bind[request.UserUpdatePassword](r)
	if err != nil {
		Error(w, http.StatusUnprocessableEntity, "%v", err)
		return
	}

	if err = s.userRepo.UpdatePassword(r.Context(), req.ID, req.Password); err != nil {
		Error(w, http.StatusInternalServerError, "%v", err)
		return
	}

	Success(w, nil)
}

func (s *UserService) UpdateEmail(w http.ResponseWriter, r *http.Request) {
	req, err := Bind[request.UserUpdateEmail](r)
	if err != nil {
		Error(w, http.StatusUnprocessableEntity, "%v", err)
		return
	}

	if err = s.userRepo.UpdateEmail(r.Context(), req.ID, req.Email); err != nil {
		Error(w, http.StatusInternalServerError, "%v", err)
		return
	}

	Success(w, nil)
}

func (s *UserService) GenerateTwoFA(w http.ResponseWriter, r *http.Request) {
	req, err := Bind[request.UserID](r)
	if err != nil {
		Error(w, http.StatusUnprocessableEntity, "%v", err)
		return
	}

	img, url, secret, err := s.userRepo.GenerateTwoFA(req.ID)
	if err != nil {
		Error(w, http.StatusInternalServerError, "%v", err)
		return
	}

	buf := new(bytes.Buffer)
	if err = png.Encode(buf, img); err != nil {
		Error(w, http.StatusInternalServerError, "%v", err)
		return
	}

	Success(w, chix.M{
		"img":    base64.StdEncoding.EncodeToString(buf.Bytes()),
		"url":    url,
		"secret": secret,
	})
}

func (s *UserService) UpdateTwoFA(w http.ResponseWriter, r *http.Request) {
	req, err := Bind[request.UserUpdateTwoFA](r)
	if err != nil {
		Error(w, http.StatusUnprocessableEntity, "%v", err)
		return
	}

	if err = s.userRepo.UpdateTwoFA(r.Context(), req.ID, req.Code, req.Secret); err != nil {
		Error(w, http.StatusInternalServerError, "%v", err)
		return
	}

	Success(w, nil)
}

func (s *UserService) Delete(w http.ResponseWriter, r *http.Request) {
	req, err := Bind[request.UserID](r)
	if err != nil {
		Error(w, http.StatusUnprocessableEntity, "%v", err)
		return
	}

	if err = s.userRepo.Delete(r.Context(), req.ID); err != nil {
		Error(w, http.StatusInternalServerError, "%v", err)
		return
	}

	Success(w, nil)
}

// loginFailed 记录登录失败，失败过多时发送告警
func (s *UserService) loginFailed(r *http.Request, ip, username string) {
	s.log.Warn(s.t.Get("user login failed"), slog.String("type", biz.OperationTypeUser), slog.Uint64("operator_id", 0), slog.String("username", username), slog.String("ip", ip))

	count, exceeded := s.guard.Fail(ip)
	if !exceeded {
		return
	}

	s.notifyRepo.SendEvent(biz.NotifyEventLoginFailed, s.t.Get("[AcePanel] Suspicious Login Attempts"), biz.NotifyBody(s.t.Get("too many failed panel login attempts"), [][2]string{
		{s.t.Get("IP"), ip},
		{s.t.Get("Username"), username},
		{s.t.Get("Failed Attempts"), cast.ToString(count)},
		{s.t.Get("User Agent"), r.UserAgent()},
		{s.t.Get("Time"), time.Now().Format(time.DateTime)},
	}))
}
