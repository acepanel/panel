package biz

import (
	"time"
)

type UserSession struct {
	ID           uint      `gorm:"primaryKey" json:"id"`
	UserID       uint      `gorm:"not null;index" json:"user_id"`
	Token        string    `gorm:"not null;uniqueIndex" json:"-"`         // 令牌的 SHA-256
	IP           string    `gorm:"not null;default:''" json:"ip"`         // 登录时的 IP
	UserAgent    string    `gorm:"not null;default:''" json:"user_agent"` // 登录时的 UA
	Safe         bool      `gorm:"not null;default:false" json:"safe"`    // 只接受登录时的 IP
	LastActiveAt time.Time `gorm:"not null;index" json:"last_active_at"`  // 超过登录超时未活跃即过期
	CreatedAt    time.Time `json:"created_at"`
}

type UserSessionRepo interface {
	Create(userID uint, ip, userAgent string, safe bool) (string, error)
	Authenticate(token, ip string) (*UserSession, error)
	Delete(token string) error
	ClearExpired() (int64, error)
}

type UserSessionUsecase struct {
	repo    UserSessionRepo
	summary *DailySummaryUsecase
}

func NewUserSessionUsecase(dailySummaryUsecase *DailySummaryUsecase, repo UserSessionRepo) *UserSessionUsecase {
	return &UserSessionUsecase{
		repo:    repo,
		summary: dailySummaryUsecase,
	}
}

// Create 创建会话，返回令牌原值
func (uc *UserSessionUsecase) Create(userID uint, ip, userAgent string, safe bool) (string, error) {
	token, err := uc.repo.Create(userID, ip, userAgent, safe)
	if err != nil {
		return "", err
	}
	uc.summary.Count(DailyMetricLogin, "", 1)

	return token, nil
}

// Authenticate 校验令牌并刷新活跃时间
func (uc *UserSessionUsecase) Authenticate(token, ip string) (*UserSession, error) {
	return uc.repo.Authenticate(token, ip)
}

func (uc *UserSessionUsecase) Delete(token string) error {
	return uc.repo.Delete(token)
}

func (uc *UserSessionUsecase) ClearExpired() (int64, error) {
	return uc.repo.ClearExpired()
}
