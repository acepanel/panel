package biz_test

import (
	"context"
	"errors"
	"io"
	"log/slog"
	"net/http"
	"strings"
	"testing"

	"github.com/leonelquinteros/gotext"
	"github.com/libtnb/assert/check"
	"github.com/libtnb/assert/must"
	mholtacme "github.com/mholt/acmez/v3/acme"

	"github.com/acepanel/panel/v3/internal/biz"
	mocks "github.com/acepanel/panel/v3/internal/mocks/biz"
	"github.com/acepanel/panel/v3/internal/request"
	"github.com/acepanel/panel/v3/pkg/acme"
	"github.com/acepanel/panel/v3/pkg/cert"
)

func TestCertAccountAlgorithms(t *testing.T) {
	repo := &mocks.CertAccountRepo{
		CreateFunc:        func(*biz.CertAccount) error { return nil },
		GetGoogleEABFunc:  func() (*acme.EAB, error) { return &acme.EAB{KeyID: "kid", MACKey: "mac"}, nil },
		GetZeroSSLEABFunc: func(string) (*acme.EAB, error) { return &acme.EAB{KeyID: "kid", MACKey: "mac"}, nil },
		RegisterAccountFunc: func(_ context.Context, _ string, directory string, eab *acme.EAB, typ acme.KeyType) (*acme.Client, error) {
			if directory == acme.CALetsEncrypt {
				check.Nil(t, eab)
			} else {
				must.NotNil(t, eab)
				check.Equal(t, eab.KeyID, "kid")
				check.Equal(t, eab.MACKey, "mac")
			}
			key, err := acme.GenerateAccountKey(directory, typ)
			return &acme.Client{Account: mholtacme.Account{PrivateKey: key}}, err
		},
	}
	uc := biz.NewCertAccountUsecase(gotext.NewLocale("", "en"), slog.New(slog.DiscardHandler), repo, nil)
	for _, tt := range []struct{ ca, requested, expected string }{
		{"letsencrypt", "", "MLDSA44"},
		{"letsencrypt", "P384", "P384"},
		{"google", "", "MLDSA44"},
		{"googlecn", "", "MLDSA44"},
		{"google", "P384", "P384"},
		{"googlecn", "MLDSA65", "MLDSA65"},
		{"google", "MLDSA87", "MLDSA87"},
		{"litessl", "", "P384"},
		{"sslcom", "", "P384"},
		{"zerossl", "", "P384"},
		{"zerossl", "MLDSA44", ""},
		{"letsencrypt", "MLDSA65", ""},
		{"googlecn", "2048", ""},
	} {
		account, err := uc.Create(t.Context(), &request.CertAccountCreate{CA: tt.ca, KeyType: tt.requested, Email: "account@example.test", Kid: "kid", HmacEncoded: "mac"})
		if tt.expected == "" {
			check.Error(t, err)
			continue
		}
		must.NoError(t, err)
		check.Equal(t, account.KeyType, tt.expected)
		_, err = cert.ParseKey([]byte(account.PrivateKey))
		check.NoError(t, err)
	}
	check.Len(t, repo.GetGoogleEABCalls(), 2)
	check.Len(t, repo.GetZeroSSLEABCalls(), 1)
	check.Len(t, repo.RegisterAccountCalls(), 10)
}

func TestCertAccountKeepLegacyKey(t *testing.T) {
	account := &biz.CertAccount{ID: 1, CA: "letsencrypt", Email: "old@example.test", KeyType: "P256"}
	repo := &mocks.CertAccountRepo{GetFunc: func(uint) (*biz.CertAccount, error) { return account, nil }}
	uc := biz.NewCertAccountUsecase(gotext.NewLocale("", "en"), slog.New(slog.DiscardHandler), repo, nil)
	req := &request.CertAccountUpdate{ID: account.ID, CertAccountCreate: request.CertAccountCreate{CA: account.CA, Email: account.Email}}
	check.NoError(t, uc.Update(t.Context(), req))
	check.Equal(t, account.KeyType, "P256")

	req.KeyType = "MLDSA87"
	check.ErrorContains(t, uc.Update(t.Context(), req), "unsupported account key type")
	check.Empty(t, repo.SaveCalls())
	check.Empty(t, repo.RegisterAccountCalls())
}

type acmeTransport func(*http.Request) (*http.Response, error)

func (f acmeTransport) RoundTrip(r *http.Request) (*http.Response, error) { return f(r) }

func TestCertAccountRollsBackKeyWhenSaveFails(t *testing.T) {
	var changes int
	endpoint := strings.TrimSuffix(acme.CALetsEncrypt, "/directory")
	old := http.DefaultClient
	t.Cleanup(func() { http.DefaultClient = old })
	http.DefaultClient = &http.Client{Transport: acmeTransport(func(r *http.Request) (*http.Response, error) {
		body := `{"status":"valid"}`
		switch {
		case r.Method == http.MethodGet:
			body = `{"newOrder":"` + endpoint + `/order","newNonce":"` + endpoint + `/nonce","newAccount":"` + endpoint + `/new","keyChange":"` + endpoint + `/change"}`
		case strings.HasSuffix(r.URL.Path, "/change"):
			changes++
		}
		header := http.Header{"Content-Type": {"application/json"}, "Replay-Nonce": {"nonce"}, "Location": {endpoint + "/account"}}
		return &http.Response{StatusCode: http.StatusOK, Header: header, Body: io.NopCloser(strings.NewReader(body))}, nil
	})}

	key, err := acme.GenerateAccountKey(acme.CALetsEncrypt, acme.KeyP384)
	must.NoError(t, err)
	encoded, err := cert.EncodeKey(key)
	must.NoError(t, err)
	account := &biz.CertAccount{ID: 1, CA: "letsencrypt", Email: "a@example.test", KeyType: "P384", PrivateKey: string(encoded)}
	diskFull := errors.New("disk full")
	repo := &mocks.CertAccountRepo{
		GetFunc:  func(uint) (*biz.CertAccount, error) { return account, nil },
		SaveFunc: func(*biz.CertAccount) error { return diskFull },
	}
	uc := biz.NewCertAccountUsecase(gotext.NewLocale("", "en"), slog.New(slog.DiscardHandler), repo, nil)
	req := &request.CertAccountUpdate{ID: 1, CertAccountCreate: request.CertAccountCreate{CA: "letsencrypt", Email: account.Email, KeyType: "MLDSA44"}}
	check.ErrorIs(t, uc.Update(t.Context(), req), diskFull)
	check.Equal(t, changes, 2)
}
