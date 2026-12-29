package request

type UserID struct {
	ID uint `json:"id" validate:"required && exists:users,id"`
}

type UserLogin struct {
	Nonce       string `json:"nonce" validate:"required"`
	Ciphertext  string `json:"ciphertext" validate:"required"` // Base64 编码的 HPKE 密文
	CaptchaID   string `json:"captcha_id"`
	CaptchaCode string `json:"captcha_code"`
}

type UserIsTwoFA struct {
	Username string `query:"username" validate:"required"`
}

type UserCreate struct {
	Username string `json:"username" validate:"required && not_exists:users,username && regex:\"^[a-zA-Z0-9_-]+$\""`
	Password string `json:"password" validate:"required && password"`
	Email    string `json:"email" validate:"required && email"`
}

type UserUpdateUsername struct {
	ID       uint   `json:"id" validate:"required && exists:users,id"`
	Username string `json:"username" validate:"required && not_exists:users,username && regex:\"^[a-zA-Z0-9_-]+$\""`
}

type UserUpdatePassword struct {
	ID       uint   `json:"id" validate:"required && exists:users,id"`
	Password string `json:"password" validate:"required && password"`
}

type UserUpdateEmail struct {
	ID    uint   `json:"id" validate:"required && exists:users,id"`
	Email string `json:"email" validate:"required && email"`
}

type UserUpdateTwoFA struct {
	ID     uint   `uri:"id" validate:"required && exists:users,id"`
	Secret string `json:"secret"`
	Code   string `json:"code"`
}
