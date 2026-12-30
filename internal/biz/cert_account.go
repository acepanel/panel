package biz

import (
	"cmp"
	"context"
	"errors"
	"log/slog"
	"slices"
	"sync"
	"time"

	"github.com/leonelquinteros/gotext"

	"github.com/acepanel/panel/v3/internal/request"
	"github.com/acepanel/panel/v3/pkg/acme"
	"github.com/acepanel/panel/v3/pkg/cert"
)

type CertAccount struct {
	ID          uint      `gorm:"primaryKey" json:"id"`
	Email       string    `gorm:"not null;default:''" json:"email"`
	CA          string    `gorm:"not null;default:'letsencrypt'" json:"ca"`
	Kid         string    `gorm:"not null;default:''" json:"kid"`
	HmacEncoded string    `gorm:"not null;default:''" json:"hmac_encoded"`
	PrivateKey  string    `gorm:"not null;default:''" json:"private_key"`
	KeyType     string    `gorm:"not null;default:'P384'" json:"key_type"`
	CreatedAt   time.Time `json:"created_at"`
	UpdatedAt   time.Time `json:"updated_at"`

	Certs []*Cert `gorm:"foreignKey:AccountID" json:"-"`
}

// Directory 返回 ACME 目录，CA 不支持时为空
func (r *CertAccount) Directory() string {
	caDirectories := map[string]string{
		"googlecn":    acme.CAGoogleCN,
		"google":      acme.CAGoogle,
		"letsencrypt": acme.CALetsEncrypt,
		"litessl":     acme.CALiteSSL,
		"zerossl":     acme.CAZeroSSL,
		"sslcom":      acme.CASSLcom,
	}
	return caDirectories[r.CA]
}

type CertAccountRepo interface {
	List(page, limit uint) ([]*CertAccount, int64, error)
	Get(id uint) (*CertAccount, error)
	GetByCAEmail(ca, email string) (*CertAccount, error)
	Create(account *CertAccount) error
	Save(account *CertAccount) error
	Delete(id uint) error
	GetGoogleEAB() (*acme.EAB, error)
	GetZeroSSLEAB(email string) (*acme.EAB, error)
	RegisterAccount(ctx context.Context, email, ca string, eab *acme.EAB, keyType acme.KeyType) (*acme.Client, error)
}

type CertAccountUsecase struct {
	mu       sync.Mutex // 避免并发编辑用旧账户覆盖换钥结果
	repo     CertAccountRepo
	userRepo UserRepo
	t        *gotext.Locale
	log      *slog.Logger
}

func NewCertAccountUsecase(
	t *gotext.Locale,
	log *slog.Logger,
	certAccountRepo CertAccountRepo,
	userRepo UserRepo,
) *CertAccountUsecase {
	return &CertAccountUsecase{
		repo:     certAccountRepo,
		userRepo: userRepo,
		t:        t,
		log:      log,
	}
}

func (uc *CertAccountUsecase) List(page, limit uint) ([]*CertAccount, int64, error) {
	return uc.repo.List(page, limit)
}

func (uc *CertAccountUsecase) Get(id uint) (*CertAccount, error) {
	return uc.repo.Get(id)
}

func (uc *CertAccountUsecase) GetDefault(ctx context.Context, userID uint) (*CertAccount, error) {
	user, err := uc.userRepo.Get(userID)
	if err != nil {
		return nil, err
	}

	account, err := uc.repo.GetByCAEmail("letsencrypt", user.Email)
	if err == nil {
		return account, nil
	}

	return uc.Create(ctx, &request.CertAccountCreate{CA: "letsencrypt", Email: user.Email})
}

func (uc *CertAccountUsecase) Create(ctx context.Context, req *request.CertAccountCreate) (*CertAccount, error) {
	account := new(CertAccount)
	if err := uc.register(ctx, account, req); err != nil {
		return nil, err
	}

	if err := uc.repo.Create(account); err != nil {
		return nil, err
	}

	uc.log.Info(uc.t.Get("cert account created"), slog.String("type", OperationTypeCert), slog.Uint64("operator_id", OperatorID(ctx)), slog.Uint64("id", uint64(account.ID)), slog.String("ca", req.CA), slog.String("email", req.Email), slog.String("key_type", account.KeyType))

	return account, nil
}

func (uc *CertAccountUsecase) Update(ctx context.Context, req *request.CertAccountUpdate) error {
	uc.mu.Lock()
	defer uc.mu.Unlock()

	account, err := uc.repo.Get(req.ID)
	if err != nil {
		return err
	}

	if req.CA != account.CA {
		if err = uc.register(ctx, account, &req.CertAccountCreate); err != nil {
			return err
		}
		if err = uc.repo.Save(account); err != nil {
			return err
		}
	} else {
		keyType := cmp.Or(req.KeyType, account.KeyType)
		if keyType == account.KeyType && req.Email == account.Email {
			return nil
		}
		if err = uc.updateAccount(ctx, account, req.Email, keyType); err != nil {
			return err
		}
	}
	uc.log.Info(uc.t.Get("cert account updated"), slog.String("type", OperationTypeCert), slog.Uint64("operator_id", OperatorID(ctx)), slog.Uint64("id", uint64(req.ID)), slog.String("ca", req.CA), slog.String("email", req.Email), slog.String("key_type", account.KeyType))

	return nil
}

// EAB 仅在注册时使用，编辑同一 CA 的账户保留原有身份
func (uc *CertAccountUsecase) updateAccount(ctx context.Context, account *CertAccount, email, keyType string) error {
	directory := account.Directory()
	if keyType != account.KeyType && !slices.Contains(acme.AccountKeyTypes(directory), acme.KeyType(keyType)) {
		return errors.New(uc.t.Get("unsupported account key type for this CA"))
	}
	client, err := acme.NewPrivateKeyAccount(ctx, account.PrivateKey, directory, uc.log)
	if err != nil {
		return errors.New(uc.t.Get("failed to get ACME account: %v", err))
	}
	if account.Email != email {
		if err = client.UpdateContact(ctx, email); err != nil {
			return errors.New(uc.t.Get("failed to update ACME account contact: %v", err))
		}
		account.Email = email
	}
	if keyType == account.KeyType {
		return uc.repo.Save(account)
	}

	key, err := acme.GenerateAccountKey(directory, acme.KeyType(keyType))
	if err != nil {
		return errors.New(uc.t.Get("failed to generate account key: %v", err))
	}
	encoded, err := cert.EncodeKey(key)
	if err != nil {
		return errors.New(uc.t.Get("failed to get private key: %v", err))
	}
	// 请求中断时 CA 可能已换钥，须继续完成保存
	ctx = context.WithoutCancel(ctx)
	oldKey := client.Account.PrivateKey
	if err = client.ChangeAccountKey(ctx, key); err != nil {
		return errors.New(uc.t.Get("failed to rotate ACME account key: %v", err))
	}
	account.PrivateKey, account.KeyType = string(encoded), keyType
	if err = uc.repo.Save(account); err != nil {
		return errors.Join(err, client.ChangeAccountKey(ctx, oldKey))
	}
	return nil
}

func (uc *CertAccountUsecase) Delete(ctx context.Context, id uint) error {
	uc.mu.Lock()
	defer uc.mu.Unlock()

	account, err := uc.repo.Get(id)
	if err != nil {
		return err
	}

	if err = uc.repo.Delete(id); err != nil {
		return err
	}

	uc.log.Warn(uc.t.Get("cert account deleted"), slog.String("type", OperationTypeCert), slog.Uint64("operator_id", OperatorID(ctx)), slog.Uint64("id", uint64(id)), slog.String("email", account.Email), slog.String("ca", account.CA))

	return nil
}

// register 向 CA 注册账户并回填私钥
func (uc *CertAccountUsecase) register(ctx context.Context, account *CertAccount, req *request.CertAccountCreate) error {
	account.CA = req.CA
	account.Email = req.Email
	account.Kid, account.HmacEncoded = "", ""
	directory := account.Directory()
	if directory == "" {
		return errors.New(uc.t.Get("unsupported CA"))
	}

	algorithms := acme.AccountKeyTypes(directory)
	account.KeyType = cmp.Or(req.KeyType, string(algorithms[0]))
	if !slices.Contains(algorithms, acme.KeyType(account.KeyType)) {
		return errors.New(uc.t.Get("unsupported account key type for this CA"))
	}

	// letsencrypt 不需要 EAB
	var eab *acme.EAB
	var err error
	switch account.CA {
	case "letsencrypt":
	case "googlecn":
		eab, err = uc.repo.GetGoogleEAB()
	case "zerossl":
		eab, err = uc.repo.GetZeroSSLEAB(account.Email)
	default:
		eab = &acme.EAB{KeyID: req.Kid, MACKey: req.HmacEncoded}
	}
	if err != nil {
		return err
	}
	// 自动申请的凭据随账户保存
	if eab != nil {
		account.Kid = eab.KeyID
		account.HmacEncoded = eab.MACKey
	}

	client, err := uc.repo.RegisterAccount(ctx, account.Email, directory, eab, acme.KeyType(account.KeyType))
	if err != nil {
		return errors.New(uc.t.Get("failed to register account: %v", err))
	}

	privateKey, err := cert.EncodeKey(client.Account.PrivateKey)
	if err != nil {
		return errors.New(uc.t.Get("failed to get private key: %v", err))
	}
	account.PrivateKey = string(privateKey)

	return nil
}
