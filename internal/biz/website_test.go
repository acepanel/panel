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
	"github.com/acepanel/panel/v3/pkg/db"
	"github.com/acepanel/panel/v3/pkg/types"
	"github.com/acepanel/panel/v3/pkg/websitestat"
)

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
		{name: "own acme cert without dns choice", bound: &biz.Cert{ID: 3, Type: "P384", Account: account, DNSID: 9, Websites: []*biz.Website{site}}, reuse: true, wantDNS: 9},
		{name: "shared cert", bound: &biz.Cert{ID: 3, Type: "P384", Account: account, Websites: []*biz.Website{site, other}}, dnsID: 5, wantDNS: 5},
		{name: "uploaded cert", bound: &biz.Cert{ID: 3, Type: "upload", Websites: []*biz.Website{site}}, dnsID: 5, wantDNS: 5},
		{name: "cert without account", bound: &biz.Cert{ID: 3, Type: "P384", Websites: []*biz.Website{site}}, dnsID: 5, wantDNS: 5},
		{name: "issued before failure", bound: &biz.Cert{ID: 3, Type: "upload", Websites: []*biz.Website{site}}, dnsID: 5, wantDNS: 5, issued: true},
		{name: "rebind fails", bound: &biz.Cert{ID: 3, Type: "upload", Websites: []*biz.Website{site}}, dnsID: 5, wantDNS: 5, rebindErr: errors.New("db")},
	}
	for _, tt := range tests {
		t.Run(tt.name, func(t *testing.T) {
			// 只为预期路径设桩，调错方法即 panic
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
				biz.NewCertUsecase(nil, locale, logger, certRepo, &mocks.SettingRepo{}),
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

func TestWebsiteDeleteDatabase(t *testing.T) {
	locale, logger := gotext.NewLocale("", "en"), slog.New(slog.DiscardHandler)
	var dropped []string
	manager := &mocks.DatabaseManager{
		DatabaseDropFunc: func(_ context.Context, name string) error {
			dropped = append(dropped, name)
			return nil
		},
		DatabasesFunc: func(context.Context) ([]db.Database, error) {
			return []db.Database{{Name: "my_blog_example_com"}, {Name: "other"}}, nil
		},
		CloseFunc: func() {},
	}
	serverRepo := &mocks.DatabaseServerRepo{
		FindByNameFunc: func(name string) (*biz.DatabaseServer, error) {
			if name != "local_mysql" {
				return nil, gorm.ErrRecordNotFound
			}
			return &biz.DatabaseServer{ID: 1}, nil
		},
		FindFunc:    func(id uint) (*biz.DatabaseServer, error) { return &biz.DatabaseServer{ID: id}, nil },
		ManagerFunc: func(context.Context, *biz.DatabaseServer) (biz.DatabaseManager, error) { return manager, nil },
	}
	userRepo := &mocks.DatabaseUserRepo{
		ListByNamesFunc: func(uint, []string) ([]*biz.DatabaseUser, error) { return nil, nil },
	}
	websiteRepo := &mocks.WebsiteRepo{
		GetForDeleteFunc:    func(uint) (*biz.Website, error) { return &biz.Website{ID: 1, Name: "my-blog.example.com"}, nil },
		RemoveFilesFunc:     func(context.Context, string, bool) error { return nil },
		DeleteFunc:          func(*biz.Website) error { return nil },
		ReloadWebServerFunc: func(context.Context) error { return nil },
	}
	statRepo := &mocks.WebsiteStatRepo{DeleteBySiteFunc: func(string) error { return nil }}
	databaseUser := biz.NewDatabaseUserUsecase(locale, logger, serverRepo, userRepo)
	usecase := biz.NewWebsiteUsecase(
		nil, nil, biz.NewDatabaseUsecase(databaseUser, locale, logger, serverRepo), databaseUser, nil,
		biz.NewWebsiteStatUsecase(locale, logger, statRepo, websitestat.NewAggregator()),
		locale, logger, serverRepo, websiteRepo,
	)

	must.NoError(t, usecase.Delete(t.Context(), &request.WebsiteDelete{ID: 1, DB: true}))
	check.DeepEqual(t, dropped, []string{"my_blog_example_com"})
}
