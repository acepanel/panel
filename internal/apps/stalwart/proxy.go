package stalwart

import (
	"context"
	"encoding/json"
	"fmt"
	"log/slog"
	"net/http"
	"path/filepath"
	"slices"
	"strings"

	"github.com/libtnb/chix/v2"
	"github.com/samber/lo"
	"github.com/spf13/cast"

	"github.com/acepanel/panel/v3/internal/biz"
	"github.com/acepanel/panel/v3/internal/request"
	"github.com/acepanel/panel/v3/internal/service"
	"github.com/acepanel/panel/v3/pkg/types"
)

// CreateProxy 创建或同步反代站点，并按需部署证书
func (s *App) CreateProxy(w http.ResponseWriter, r *http.Request) {
	req, err := service.Bind[ProxyCreate](r)
	if err != nil {
		service.Error(w, http.StatusUnprocessableEntity, "%v", err)
		return
	}
	c, err := s.adminClient()
	if err != nil {
		service.Error(w, http.StatusUnprocessableEntity, "%v", err)
		return
	}
	hostname, domains, err := s.proxyDomains(r.Context(), c)
	if err != nil {
		service.Error(w, http.StatusInternalServerError, "%v", err)
		return
	}

	// 多步写入须完整执行，不跟随请求取消
	ctx := context.WithoutCancel(r.Context())
	var warnings []string
	website := s.proxyWebsite(hostname)
	created := website == nil
	if created {
		websitePath, _ := s.settingRepo.Get(biz.SettingKeyWebsitePath)
		w2, warns, err := s.website.Create(ctx, &request.WebsiteCreate{
			Type:    string(biz.WebsiteTypeProxy),
			Name:    hostname,
			Listens: []string{"80"},
			Domains: domains,
			Path:    filepath.Join(websitePath, hostname, "public"),
			Proxy:   s.proxyUpstream(),
			Remark:  s.t.Get("Stalwart mail server reverse proxy"),
		})
		if err != nil {
			service.Error(w, http.StatusInternalServerError, "%v", err)
			return
		}
		warnings = warns
		if err = s.settingRepo.Set(biz.SettingKeyStalwartProxyWebsite, cast.ToString(w2.ID)); err != nil {
			service.Error(w, http.StatusInternalServerError, "%v", err)
			return
		}
		if website, err = s.website.Get(w2.ID); err != nil {
			service.Error(w, http.StatusInternalServerError, "%v", err)
			return
		}
	} else if missing := lo.Filter(domains, func(d string, _ int) bool { return !slices.Contains(website.Domains, d) }); len(missing) > 0 {
		update, err := toWebsiteUpdate(website)
		if err != nil {
			service.Error(w, http.StatusInternalServerError, "%v", err)
			return
		}
		update.Domains = append(update.Domains, missing...)
		if err = s.website.Update(ctx, update); err != nil {
			service.Error(w, http.StatusInternalServerError, "%v", err)
			return
		}
	}

	certBound := false
	if req.CertID > 0 {
		if err = s.cert.Deploy(ctx, req.CertID, []uint{website.ID}, true); err != nil {
			service.Error(w, http.StatusInternalServerError, "%v", err)
			return
		}
		if bound, _ := s.settingRepo.GetInt(biz.SettingKeyStalwartCertID); bound == 0 {
			if cert, err := s.certRepo.Get(req.CertID); err == nil {
				if err = s.pushCert(ctx, c, cert); err != nil {
					warnings = append(warnings, s.t.Get("failed to bind certificate to mail server: %v", err))
				} else if err = s.settingRepo.Set(biz.SettingKeyStalwartCertID, cast.ToString(cert.ID)); err == nil {
					certBound = true
				}
			}
		}
	}

	s.log.Info(s.t.Get("mail server proxy website synced"), slog.String("type", biz.OperationTypeApp), slog.Uint64("operator_id", biz.OperatorID(r.Context())), slog.String("app", slug), slog.Bool("created", created), slog.Uint64("website_id", uint64(website.ID)), slog.String("name", website.Name), slog.Any("domains", domains), slog.Uint64("cert_id", uint64(req.CertID)), slog.Bool("cert_bound", certBound), slog.String("upstream", s.proxyUpstream()))
	service.Success(w, chix.M{"warnings": warnings})
}

func (s *App) fillProxyStatus(ctx context.Context, c *client, status *Status) {
	hostname, domains, err := s.proxyDomains(ctx, c)
	if err != nil {
		return
	}
	status.ProxyDomains = domains
	website := s.proxyWebsite(hostname)
	if website == nil {
		return
	}
	status.ProxyWebsiteID = website.ID
	status.ProxyWebsiteName = website.Name
	status.ProxyMissingDomains = lo.Filter(domains, func(d string, _ int) bool {
		return !slices.Contains(website.Domains, d)
	})
}

// proxyDomains 返回反代站点应覆盖的主机名
func (s *App) proxyDomains(ctx context.Context, c *client) (string, []string, error) {
	settings, err := getOne[swSystemSettings](ctx, c, "SystemSettings", singleton)
	if err != nil {
		return "", nil, err
	}
	domains, err := get[swDomain](ctx, c, "Domain", nil, []string{"name"})
	if err != nil {
		return "", nil, err
	}
	// 客户端自动配置与 MTA-STS 所需的子域
	proxySubdomains := []string{"autoconfig", "autodiscover", "mta-sts", "ua-auto-config"}
	hosts := []string{settings.DefaultHostname}
	for _, d := range domains {
		for _, sub := range proxySubdomains {
			hosts = append(hosts, sub+"."+d.Name)
		}
	}
	return settings.DefaultHostname, lo.Uniq(hosts), nil
}

// proxyWebsite 按记录的 ID 或主机名查找反代站点
func (s *App) proxyWebsite(hostname string) *types.WebsiteSetting {
	if id, _ := s.settingRepo.GetInt(biz.SettingKeyStalwartProxyWebsite); id > 0 {
		if website, err := s.website.Get(uint(id)); err == nil {
			return website
		}
	}
	if website, err := s.website.GetByName(hostname); err == nil {
		_ = s.settingRepo.Set(biz.SettingKeyStalwartProxyWebsite, cast.ToString(website.ID))
		return website
	}
	return nil
}

func (s *App) proxyUpstream() string { return fmt.Sprintf("http://127.0.0.1:%d", httpPort) }

// toWebsiteUpdate 经 JSON 把网站设置转为更新请求
func toWebsiteUpdate(setting *types.WebsiteSetting) (*request.WebsiteUpdate, error) {
	raw, err := json.Marshal(setting)
	if err != nil {
		return nil, err
	}
	var update request.WebsiteUpdate
	if err = json.Unmarshal(raw, &update); err != nil {
		return nil, err
	}
	update.Domains = lo.Uniq(lo.Map(update.Domains, func(d string, _ int) string { return strings.ToLower(d) }))
	return &update, nil
}
