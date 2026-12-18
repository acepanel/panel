package stalwart

import (
	"context"
	"log/slog"
	"net/http"
	"strings"

	"github.com/samber/lo"
	"github.com/spf13/cast"

	"github.com/acepanel/panel/v3/internal/biz"
	"github.com/acepanel/panel/v3/internal/service"
	"github.com/acepanel/panel/v3/pkg/firewall"
	"github.com/acepanel/panel/v3/pkg/systemctl"
)

const relayRoute = "smarthost"

// GetSettings 返回主机名、证书、监听器与中继设置
func (s *App) GetSettings(w http.ResponseWriter, r *http.Request) {
	c, err := s.adminClient()
	if err != nil {
		service.Error(w, http.StatusUnprocessableEntity, "%v", err)
		return
	}
	ctx := r.Context()

	system, err := getOne[swSystemSettings](ctx, c, "SystemSettings", singleton)
	if err != nil {
		service.Error(w, http.StatusInternalServerError, "%v", err)
		return
	}
	listeners, err := get[swListener](ctx, c, "NetworkListener", nil, []string{"name"})
	if err != nil {
		service.Error(w, http.StatusInternalServerError, "%v", err)
		return
	}
	relay, err := s.readRelay(ctx, c)
	if err != nil {
		service.Error(w, http.StatusInternalServerError, "%v", err)
		return
	}
	certID, _ := s.settingRepo.GetInt(biz.SettingKeyStalwartCertID)

	names := lo.Map(listeners, func(l swListener, _ int) string { return l.Name })
	s.log.Info(s.t.Get("mail server settings viewed"), slog.String("type", biz.OperationTypeApp), slog.Uint64("operator_id", biz.OperatorID(ctx)), slog.String("app", slug))
	service.Success(w, Settings{
		Hostname: system.DefaultHostname,
		CertID:   uint(certID),
		Listeners: Listeners{
			Submission: lo.Contains(names, "submission"),
			IMAP:       lo.Contains(names, "imap"),
			POP3:       lo.Contains(names, "pop3"),
		},
		Relay: *relay,
	})
}

// UpdateHostname 修改用于 EHLO 与 MX 的对外主机名
func (s *App) UpdateHostname(w http.ResponseWriter, r *http.Request) {
	req, err := service.Bind[SettingHostname](r)
	if err != nil {
		service.Error(w, http.StatusUnprocessableEntity, "%v", err)
		return
	}
	c, err := s.adminClient()
	if err != nil {
		service.Error(w, http.StatusUnprocessableEntity, "%v", err)
		return
	}

	hostname := strings.ToLower(req.Hostname)
	if err = c.update(r.Context(), "SystemSettings", singleton, map[string]any{"defaultHostname": hostname}); err != nil {
		service.Error(w, http.StatusInternalServerError, "%v", err)
		return
	}
	if err = c.action(r.Context(), "ReloadSettings"); err != nil {
		service.Error(w, http.StatusInternalServerError, "%v", err)
		return
	}

	s.log.Info(s.t.Get("mail server hostname updated"), slog.String("type", biz.OperationTypeApp), slog.Uint64("operator_id", biz.OperatorID(r.Context())), slog.String("app", slug), slog.String("hostname", hostname))
	service.Success(w, nil)
}

// UpdateCert 绑定默认 TLS 证书，cert_id 为 0 时解绑
func (s *App) UpdateCert(w http.ResponseWriter, r *http.Request) {
	req, err := service.Bind[SettingCert](r)
	if err != nil {
		service.Error(w, http.StatusUnprocessableEntity, "%v", err)
		return
	}
	c, err := s.adminClient()
	if err != nil {
		service.Error(w, http.StatusUnprocessableEntity, "%v", err)
		return
	}
	ctx := r.Context()

	if req.CertID == 0 {
		if err = s.unbindCert(ctx, c); err != nil {
			service.Error(w, http.StatusInternalServerError, "%v", err)
			return
		}
		s.log.Info(s.t.Get("mail server cert unbound"), slog.String("type", biz.OperationTypeApp), slog.Uint64("operator_id", biz.OperatorID(ctx)), slog.String("app", slug))
		service.Success(w, nil)
		return
	}

	cert, err := s.certRepo.Get(req.CertID)
	if err != nil {
		service.Error(w, http.StatusNotFound, "%v", err)
		return
	}
	if cert.Cert == "" || cert.Key == "" {
		service.Error(w, http.StatusUnprocessableEntity, s.t.Get("this certificate has not been obtained successfully"))
		return
	}
	if err = s.pushCert(ctx, c, cert); err != nil {
		service.Error(w, http.StatusInternalServerError, "%v", err)
		return
	}
	if err = s.settingRepo.Set(biz.SettingKeyStalwartCertID, cast.ToString(cert.ID)); err != nil {
		service.Error(w, http.StatusInternalServerError, "%v", err)
		return
	}

	s.log.Info(s.t.Get("mail server cert bound"), slog.String("type", biz.OperationTypeApp), slog.Uint64("operator_id", biz.OperatorID(ctx)), slog.String("app", slug), slog.Uint64("cert_id", uint64(cert.ID)), slog.Any("domains", cert.Domains))
	service.Success(w, nil)
}

// UpdateListeners 开关 STARTTLS 监听器，需重启生效
func (s *App) UpdateListeners(w http.ResponseWriter, r *http.Request) {
	req, err := service.Bind[SettingListeners](r)
	if err != nil {
		service.Error(w, http.StatusUnprocessableEntity, "%v", err)
		return
	}
	c, err := s.adminClient()
	if err != nil {
		service.Error(w, http.StatusUnprocessableEntity, "%v", err)
		return
	}
	// 监听器与防火墙须同步修改，不跟随请求取消
	ctx := context.WithoutCancel(r.Context())

	listeners, err := get[swListener](ctx, c, "NetworkListener", nil, []string{"name"})
	if err != nil {
		service.Error(w, http.StatusInternalServerError, "%v", err)
		return
	}
	existing := lo.SliceToMap(listeners, func(l swListener) (string, string) { return l.Name, l.ID })
	desired := map[string]bool{"submission": req.Submission, "imap": req.IMAP, "pop3": req.POP3}

	var opened []uint
	for name, want := range desired {
		id, has := existing[name]
		switch {
		case want && !has:
			if _, err = c.create(ctx, "NetworkListener", s.listenerSpec(name)); err != nil {
				service.Error(w, http.StatusInternalServerError, "%v", err)
				return
			}
			if _, err = firewall.OpenPort(ctx, s.listenerPort(name), firewall.ProtocolTCP); err != nil {
				service.Error(w, http.StatusInternalServerError, "%v", err)
				return
			}
			opened = append(opened, s.listenerPort(name))
		case !want && has:
			if err = c.destroy(ctx, "NetworkListener", []string{id}); err != nil {
				service.Error(w, http.StatusInternalServerError, "%v", err)
				return
			}
		}
	}

	if err = systemctl.Restart(ctx, unit); err != nil {
		service.Error(w, http.StatusInternalServerError, "%v", err)
		return
	}

	s.log.Info(s.t.Get("mail server listeners updated"), slog.String("type", biz.OperationTypeApp), slog.Uint64("operator_id", biz.OperatorID(r.Context())), slog.String("app", slug), slog.Bool("submission", req.Submission), slog.Bool("imap", req.IMAP), slog.Bool("pop3", req.POP3), slog.Any("ports_opened", opened))
	service.Success(w, nil)
}

// UpdateRelay 维护 smarthost 路由并设为出站兜底路由
func (s *App) UpdateRelay(w http.ResponseWriter, r *http.Request) {
	req, err := service.Bind[SettingRelay](r)
	if err != nil {
		service.Error(w, http.StatusUnprocessableEntity, "%v", err)
		return
	}
	c, err := s.adminClient()
	if err != nil {
		service.Error(w, http.StatusUnprocessableEntity, "%v", err)
		return
	}
	ctx := r.Context()

	route, err := s.findRelayRoute(ctx, c)
	if err != nil {
		service.Error(w, http.StatusInternalServerError, "%v", err)
		return
	}

	if req.Enabled {
		obj := map[string]any{
			"@type":       "Relay",
			"name":        relayRoute,
			"description": "Panel smarthost",
			"host":        strings.TrimSpace(req.Host),
			"port":        req.Port,
			"implicitTls": req.ImplicitTLS,
		}
		switch {
		case req.Username == "":
			obj["auth"] = map[string]any{"@type": "None"}
		case req.Password != "":
			obj["auth"] = map[string]any{
				"@type":    "Basic",
				"username": req.Username,
				"secret":   map[string]any{"@type": "Value", "secret": req.Password},
			}
		case route != nil && route.Auth.Type == "Basic":
			// 密码留空则保留原密码
			obj["auth/username"] = req.Username
		default:
			service.Error(w, http.StatusUnprocessableEntity, s.t.Get("relay password is required"))
			return
		}
		if route == nil {
			if _, err = c.create(ctx, "MtaRoute", obj); err != nil {
				service.Error(w, http.StatusInternalServerError, "%v", err)
				return
			}
		} else {
			delete(obj, "@type")
			delete(obj, "name")
			if err = c.update(ctx, "MtaRoute", route.ID, obj); err != nil {
				service.Error(w, http.StatusInternalServerError, "%v", err)
				return
			}
		}
	}

	// 本地域本地投递，其余走中继或直连 MX
	target := lo.Ternary(req.Enabled, "'"+relayRoute+"'", "'mx'")
	expr := map[string]any{
		"match": map[string]any{"0": map[string]any{"if": "is_local_domain(rcpt_domain)", "then": "'local'"}},
		"else":  target,
	}
	if err = c.update(ctx, "MtaOutboundStrategy", singleton, map[string]any{"route": expr}); err != nil {
		service.Error(w, http.StatusInternalServerError, "%v", err)
		return
	}
	if err = c.action(ctx, "ReloadSettings"); err != nil {
		service.Error(w, http.StatusInternalServerError, "%v", err)
		return
	}

	s.log.Info(s.t.Get("mail server relay updated"), slog.String("type", biz.OperationTypeApp), slog.Uint64("operator_id", biz.OperatorID(ctx)), slog.String("app", slug), slog.Bool("enabled", req.Enabled), slog.String("host", req.Host), slog.Uint64("port", uint64(req.Port)), slog.String("username", req.Username), slog.Bool("implicit_tls", req.ImplicitTLS))
	service.Success(w, nil)
}

// readRelay 兜底路由指向 smarthost 即视为启用中继
func (s *App) readRelay(ctx context.Context, c *client) (*Relay, error) {
	strategy, err := getOne[swOutboundStrategy](ctx, c, "MtaOutboundStrategy", singleton)
	if err != nil {
		return nil, err
	}
	relay := &Relay{Enabled: strings.Contains(strategy.Route.Else, relayRoute), Port: 587}
	route, err := s.findRelayRoute(ctx, c)
	if err != nil {
		return nil, err
	}
	if route != nil {
		relay.Host = route.Host
		relay.Port = route.Port
		relay.Username = route.Auth.Username
		relay.ImplicitTLS = route.ImplicitTLS
	}
	return relay, nil
}

func (s *App) findRelayRoute(ctx context.Context, c *client) (*swRoute, error) {
	routes, err := get[swRoute](ctx, c, "MtaRoute", nil, []string{"name", "host", "port", "auth", "implicitTls", "@type"})
	if err != nil {
		return nil, err
	}
	for _, route := range routes {
		if route.Name == relayRoute {
			return &route, nil
		}
	}
	return nil, nil
}

func (s *App) unbindCert(ctx context.Context, c *client) error {
	if err := c.update(ctx, "SystemSettings", singleton, map[string]any{"defaultCertificateId": nil}); err != nil {
		return err
	}
	if objectID, _ := s.settingRepo.Get(biz.SettingKeyStalwartCertObject); objectID != "" {
		if err := c.destroy(ctx, "Certificate", []string{objectID}); err != nil {
			return err
		}
	}
	if err := c.action(ctx, "ReloadTlsCertificates"); err != nil {
		return err
	}
	if err := s.settingRepo.Delete(biz.SettingKeyStalwartCertID); err != nil {
		return err
	}
	return s.settingRepo.Delete(biz.SettingKeyStalwartCertObject)
}

// pushCert 写入证书对象并设为默认后热加载
func (s *App) pushCert(ctx context.Context, c *client, cert *biz.Cert) error {
	obj := map[string]any{
		"certificate": map[string]any{"@type": "Text", "value": cert.Cert},
		"privateKey":  map[string]any{"@type": "Text", "secret": cert.Key},
	}
	objectID, _ := s.settingRepo.Get(biz.SettingKeyStalwartCertObject)
	if objectID != "" {
		if err := c.update(ctx, "Certificate", objectID, obj); err != nil {
			// 对象可能已在 WebUI 中被删除
			objectID = ""
		}
	}
	if objectID == "" {
		id, err := c.create(ctx, "Certificate", obj)
		if err != nil {
			return err
		}
		objectID = id
		if err = s.settingRepo.Set(biz.SettingKeyStalwartCertObject, objectID); err != nil {
			return err
		}
	}
	if err := c.update(ctx, "SystemSettings", singleton, map[string]any{"defaultCertificateId": objectID}); err != nil {
		return err
	}
	return c.action(ctx, "ReloadTlsCertificates")
}

// onCertRenewed 把续签后的已绑定证书同步到邮件服务
func (s *App) onCertRenewed(ctx context.Context, cert *biz.Cert) error {
	boundID, _ := s.settingRepo.GetInt(biz.SettingKeyStalwartCertID)
	if boundID == 0 || uint(boundID) != cert.ID {
		return nil
	}
	c, err := s.adminClient()
	if err != nil {
		return nil //nolint:nilerr
	}
	if err = s.pushCert(ctx, c, cert); err != nil {
		return err
	}
	s.log.Info(s.t.Get("mail server cert synced"), slog.String("type", biz.OperationTypeApp), slog.Uint64("operator_id", biz.OperatorID(ctx)), slog.String("app", slug), slog.Uint64("cert_id", uint64(cert.ID)), slog.Any("domains", cert.Domains))
	return nil
}
