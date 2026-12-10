package biz_test

import (
	"context"
	"errors"
	"log/slog"
	"testing"

	"github.com/leonelquinteros/gotext"
	"github.com/libtnb/assert/check"
	"github.com/libtnb/assert/must"
	"github.com/samber/lo"
	"gorm.io/gorm"

	"github.com/acepanel/panel/v3/internal/biz"
	mocks "github.com/acepanel/panel/v3/internal/mocks/biz"
	"github.com/acepanel/panel/v3/internal/request"
	"github.com/acepanel/panel/v3/pkg/acme"
	"github.com/acepanel/panel/v3/pkg/types"
)

// 只有专属于本站、带 ACME 账户的证书才原地改写复用，其余新建一张且没签出来时撤销，不能改动别的网站在用的证书
func TestWebsiteObtainCertReuse(t *testing.T) {
	account := &biz.CertAccount{ID: 7}
	site := &biz.Website{ID: 1}
	other := &biz.Website{ID: 2}
	errStop := errors.New("stop")

	tests := []struct {
		name      string
		bound     *biz.Cert
		dnsID     uint
		reuse     bool
		wantDNS   uint
		issued    bool
		rebindErr error
	}{
		{name: "unbound", dnsID: 5, wantDNS: 5},
		{name: "own acme cert", bound: &biz.Cert{ID: 3, Type: "P384", Account: account, DNSID: 9, Websites: []*biz.Website{site}}, dnsID: 5, reuse: true, wantDNS: 5},
		// 没选 DNS 提供商时保留证书原有的 DNS 验证
		{name: "own acme cert without dns choice", bound: &biz.Cert{ID: 3, Type: "P384", Account: account, DNSID: 9, Websites: []*biz.Website{site}}, reuse: true, wantDNS: 9},
		{name: "shared cert", bound: &biz.Cert{ID: 3, Type: "P384", Account: account, Websites: []*biz.Website{site, other}}, dnsID: 5, wantDNS: 5},
		{name: "uploaded cert", bound: &biz.Cert{ID: 3, Type: "upload", Websites: []*biz.Website{site}}, dnsID: 5, wantDNS: 5},
		{name: "cert without account", bound: &biz.Cert{ID: 3, Type: "P384", Websites: []*biz.Website{site}}, dnsID: 5, wantDNS: 5},
		// 签出后部署失败时新证书已落库，保留它和本站的绑定
		{name: "issued before failure", bound: &biz.Cert{ID: 3, Type: "upload", Websites: []*biz.Website{site}}, dnsID: 5, wantDNS: 5, issued: true},
		// 绑不回原证书时保留新证书，仍返回签发错误
		{name: "rebind fails", bound: &biz.Cert{ID: 3, Type: "upload", Websites: []*biz.Website{site}}, dnsID: 5, wantDNS: 5, rebindErr: errors.New("db")},
	}
	for _, tt := range tests {
		t.Run(tt.name, func(t *testing.T) {
			// 复用时 Create、撤销和账户查询没有桩，新建时 Save 没有桩，调错就 panic
			certRepo := &mocks.CertRepo{
				GetByWebsiteFunc: func(uint) (*biz.Cert, error) {
					if tt.bound == nil {
						return new(biz.Cert), gorm.ErrRecordNotFound
					}
					cert := *tt.bound
					return &cert, nil
				},
				GetFunc: func(id uint) (*biz.Cert, error) {
					return &biz.Cert{ID: id, Cert: lo.Ternary(tt.issued, "CERT", "")}, nil
				},
				GetClientFunc: func(context.Context, *biz.Cert) (*acme.Client, error) { return nil, errStop },
			}
			accountRepo, userRepo := &mocks.CertAccountRepo{}, &mocks.UserRepo{}
			if tt.reuse {
				certRepo.SaveFunc = func(*biz.Cert) error { return nil }
			} else {
				certRepo.CreateFunc = func(*request.CertCreate) (*biz.Cert, error) { return &biz.Cert{ID: 4}, nil }
				certRepo.RebindWebsiteFunc = func(uint, uint, uint) error { return tt.rebindErr }
				certRepo.DeleteFunc = func(uint) error { return nil }
				accountRepo.GetByCAEmailFunc = func(string, string) (*biz.CertAccount, error) { return account, nil }
				userRepo.GetFunc = func(uint) (*biz.User, error) { return new(biz.User), nil }
			}
			websiteRepo := &mocks.WebsiteRepo{
				GetFunc: func(id uint) (*types.WebsiteSetting, error) {
					return &types.WebsiteSetting{ID: id, Domains: []string{"example.com"}}, nil
				},
			}
			locale := gotext.NewLocale("", "en")
			logger := slog.New(slog.DiscardHandler)
			usecase := biz.NewWebsiteUsecase(
				biz.NewCertAccountUsecase(locale, logger, accountRepo, userRepo),
				biz.NewCertUsecase(locale, logger, certRepo, &mocks.SettingRepo{}),
				nil, nil, nil, nil, locale, logger, nil, websiteRepo,
			)

			must.ErrorIs(t, usecase.ObtainCert(t.Context(), site.ID, tt.dnsID), errStop)

			if tt.reuse {
				must.Len(t, certRepo.SaveCalls(), 1)
				saved := certRepo.SaveCalls()[0].Cert
				check.Equal(t, saved.ID, tt.bound.ID)
				check.DeepEqual(t, saved.Domains, []string{"example.com"})
				check.Equal(t, saved.DNSID, tt.wantDNS)
				check.Equal(t, certRepo.GetCalls()[0].ID, tt.bound.ID)
				return
			}
			must.Len(t, certRepo.CreateCalls(), 1)
			check.DeepEqual(t, certRepo.CreateCalls()[0].Req, &request.CertCreate{
				Type:        string(acme.KeyP384),
				Domains:     []string{"example.com"},
				AutoRenewal: true,
				AccountID:   account.ID,
				DNSID:       tt.wantDNS,
				WebsiteIDs:  []uint{site.ID},
			})
			check.Equal(t, certRepo.GetCalls()[0].ID, uint(4))

			if tt.issued {
				check.Len(t, certRepo.RebindWebsiteCalls(), 0)
				check.Len(t, certRepo.DeleteCalls(), 0)
				return
			}
			// 本站绑回原证书，原本没绑证书的绑回 0
			var prevID uint
			if tt.bound != nil {
				prevID = tt.bound.ID
			}
			must.Len(t, certRepo.RebindWebsiteCalls(), 1)
			rebind := certRepo.RebindWebsiteCalls()[0]
			check.Equal(t, rebind.WebsiteID, site.ID)
			check.Equal(t, rebind.FromCertID, uint(4))
			check.Equal(t, rebind.ToCertID, prevID)
			if tt.rebindErr != nil {
				check.Len(t, certRepo.DeleteCalls(), 0)
				return
			}
			must.Len(t, certRepo.DeleteCalls(), 1)
			check.Equal(t, certRepo.DeleteCalls()[0].ID, uint(4))
		})
	}
}
