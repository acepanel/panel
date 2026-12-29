package acme

import (
	"context"
	"crypto"
	"crypto/ecdsa"
	"crypto/elliptic"
	"crypto/mldsa"
	"crypto/rand"
	"crypto/rsa"
	"errors"
	"log/slog"
	"net/http"
	"slices"
	"strings"

	"github.com/mholt/acmez/v3"
	"github.com/mholt/acmez/v3/acme"

	"github.com/acepanel/panel/v3/pkg/cert"
)

const (
	CAGoogleCN           = "https://gts.rat.dev/directory"
	CAGoogle             = "https://dv.acme-v02.api.pki.goog/directory"
	CALetsEncryptStaging = "https://acme-staging-v02.api.letsencrypt.org/directory"
	CALetsEncrypt        = "https://acme-v02.api.letsencrypt.org/directory"
	CALiteSSL            = "https://acme.litessl.com/acme/v2/directory"
	CAZeroSSL            = "https://acme.zerossl.com/v2/DV90"
	CASSLcom             = "https://acme.ssl.com/sslcom-dv-rsa"
)

type KeyType string

const (
	KeyP384    = KeyType("P384")
	KeyRSA3072 = KeyType("3072")
	KeyRSA4096 = KeyType("4096")
	KeyMLDSA44 = KeyType("MLDSA44")
	KeyMLDSA65 = KeyType("MLDSA65")
	KeyMLDSA87 = KeyType("MLDSA87")
)

// AccountKeyTypes 仅用于 ACME 账户，首项为新账户默认值
func AccountKeyTypes(directory string) []KeyType {
	classic := []KeyType{KeyP384, KeyRSA3072, KeyRSA4096}
	switch directory {
	case CALetsEncrypt, CALetsEncryptStaging:
		return append([]KeyType{KeyMLDSA44}, classic...)
	case CAGoogle, CAGoogleCN:
		return append([]KeyType{KeyMLDSA44, KeyMLDSA65, KeyMLDSA87}, classic...)
	default:
		return classic
	}
}

func GenerateAccountKey(directory string, keyType KeyType) (crypto.Signer, error) {
	if !slices.Contains(AccountKeyTypes(directory), keyType) {
		return nil, errors.New("unsupported account key type for this CA")
	}
	switch keyType {
	case KeyMLDSA44:
		return mldsa.GenerateKey(mldsa.MLDSA44())
	case KeyMLDSA65:
		return mldsa.GenerateKey(mldsa.MLDSA65())
	case KeyMLDSA87:
		return mldsa.GenerateKey(mldsa.MLDSA87())
	default:
		return generatePrivateKey(keyType)
	}
}

type EAB = acme.EAB

func NewRegisterAccount(
	ctx context.Context,
	email, ca string,
	eab *EAB,
	keyType KeyType,
	log *slog.Logger,
) (*Client, error) {
	client := getClient(ca, log)

	accountPrivateKey, err := GenerateAccountKey(ca, keyType)
	if err != nil {
		return nil, err
	}
	account := acme.Account{
		Contact:              []string{"mailto:" + email},
		TermsOfServiceAgreed: true,
		PrivateKey:           accountPrivateKey,
	}
	if eab != nil {
		err = account.SetExternalAccountBinding(ctx, client.Client, *eab)
		if err != nil {
			return nil, err
		}
	}

	account, err = client.NewAccount(ctx, account)
	if err != nil {
		return nil, err
	}

	return &Client{Account: account, zClient: client}, nil
}

// NewPrivateKeyAccount 查询已有账户只需私钥，EAB 仅在首次注册时提交
func NewPrivateKeyAccount(ctx context.Context, privateKey, ca string, log *slog.Logger) (*Client, error) {
	key, err := cert.ParseKey([]byte(privateKey))
	if err != nil {
		return nil, err
	}

	client := getClient(ca, log)
	account, err := client.GetAccount(ctx, acme.Account{PrivateKey: key})
	if err != nil {
		return nil, err
	}

	return &Client{Account: account, zClient: client}, nil
}

// ChangeAccountKey 双签名轮换账户密钥，不创建新的 CA 账户
func (c *Client) ChangeAccountKey(ctx context.Context, key crypto.Signer) error {
	account := c.Account
	if account.Location == "" {
		return errors.New("missing ACME account URL")
	}
	// keyChange 的内层负载也必须使用 GTS 原始账户地址
	if path, ok := strings.CutPrefix(account.Location, "https://gts.rat.dev/"); ok {
		account.Location = "https://dv.acme-v02.api.pki.goog/" + path
	}
	updated, err := c.zClient.AccountKeyRollover(ctx, account, key)
	if err != nil {
		return err
	}
	c.Account = updated
	return nil
}

func (c *Client) UpdateContact(ctx context.Context, email string) error {
	account := acme.Account{
		Location:   c.Account.Location,
		PrivateKey: c.Account.PrivateKey,
		Contact:    []string{"mailto:" + email},
	}
	if _, err := c.zClient.UpdateAccount(ctx, account); err != nil {
		return err
	}
	c.Account.Contact = account.Contact
	return nil
}

func generatePrivateKey(keyType KeyType) (crypto.Signer, error) {
	switch keyType {
	case KeyP384:
		return ecdsa.GenerateKey(elliptic.P384(), rand.Reader)
	case KeyRSA3072:
		return rsa.GenerateKey(rand.Reader, 3072)
	case KeyRSA4096:
		return rsa.GenerateKey(rand.Reader, 4096)
	default:
		return nil, errors.New("unsupported key type")
	}
}

func getClient(ca string, log *slog.Logger) acmez.Client {
	return acmez.Client{
		Client: &acme.Client{
			Directory:  ca,
			HTTPClient: http.DefaultClient,
			Logger:     log,
		},
	}
}
