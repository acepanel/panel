package frp

import (
	"context"
	"fmt"
	"log/slog"
	"net/http"

	"github.com/go-chi/chi/v5"
	"github.com/leonelquinteros/gotext"
	"github.com/libtnb/chix/v2"
	"github.com/samber/lo"

	"github.com/acepanel/panel/v3/internal/apps/common"
	"github.com/acepanel/panel/v3/internal/apps/confval"
	"github.com/acepanel/panel/v3/internal/biz"
	"github.com/acepanel/panel/v3/internal/service"
	"github.com/acepanel/panel/v3/pkg/io"
	"github.com/acepanel/panel/v3/pkg/systemctl"
	"github.com/acepanel/panel/v3/pkg/types"
)

type App struct {
	t   *gotext.Locale
	log *slog.Logger
}

func NewApp(t *gotext.Locale, log *slog.Logger) *App {
	return &App{
		t:   t,
		log: log,
	}
}

func (s *App) Route(r chi.Router) {
	r.Get("/config", s.GetConfig)
	r.Post("/config", s.UpdateConfig)
	r.Get("/user", s.GetUser)
	r.Post("/user", s.UpdateUser)
	r.Get("/server", s.GetServer)
	r.Post("/server", s.UpdateServer)
	r.Get("/client", s.GetClient)
	r.Post("/client", s.UpdateClient)
	r.Get("/proxies", s.Proxies)
	r.Post("/proxies", s.CreateProxy)
	r.Get("/proxies/{name}", s.GetProxy)
	r.Post("/proxies/{name}", s.UpdateProxy)
	r.Delete("/proxies/{name}", s.DeleteProxy)
	r.Get("/visitors", s.Visitors)
	r.Post("/visitors", s.CreateVisitor)
	r.Get("/visitors/{name}", s.GetVisitor)
	r.Post("/visitors/{name}", s.UpdateVisitor)
	r.Delete("/visitors/{name}", s.DeleteVisitor)
}

func (s *App) Status(ctx context.Context) string {
	frps, _ := systemctl.Status(ctx, "frps")
	frpc, _ := systemctl.Status(ctx, "frpc")
	return types.AggregateAppStatus(frps, frpc)
}

func (s *App) GetConfig(w http.ResponseWriter, r *http.Request) {
	req, err := service.Bind[Name](r)
	if err != nil {
		service.Error(w, http.StatusUnprocessableEntity, "%v", err)
		return
	}

	path := s.confPath(req.Name)
	config, err := io.Read(path)
	if err != nil {
		service.Error(w, http.StatusInternalServerError, "%v", err)
		return
	}

	s.log.Info(s.t.Get("app config viewed"), slog.String("type", biz.OperationTypeApp), slog.Uint64("operator_id", biz.OperatorID(r.Context())), slog.String("app", "frp"), slog.String("service", req.Name), slog.String("path", path))

	service.Success(w, config)
}

func (s *App) UpdateConfig(w http.ResponseWriter, r *http.Request) {
	req, err := service.Bind[UpdateConfig](r)
	if err != nil {
		service.Error(w, http.StatusUnprocessableEntity, "%v", err)
		return
	}

	common.WriteConfig(w, r, s.log, s.t, "frp", s.confPath(req.Name), req.Config, 0644, common.Restart(req.Name))
}

func (s *App) GetUser(w http.ResponseWriter, r *http.Request) {
	req, err := service.Bind[Name](r)
	if err != nil {
		service.Error(w, http.StatusUnprocessableEntity, "%v", err)
		return
	}

	servicePath := fmt.Sprintf("/etc/systemd/system/%s.service", req.Name)
	content, err := io.Read(servicePath)
	if err != nil {
		service.Error(w, http.StatusInternalServerError, "%v", err)
		return
	}

	userInfo := UserInfo{
		User:  unitFile.GetIn(content, "Service", "User"),
		Group: unitFile.GetIn(content, "Service", "Group"),
	}

	s.log.Info(s.t.Get("app config viewed"), slog.String("type", biz.OperationTypeApp), slog.Uint64("operator_id", biz.OperatorID(r.Context())), slog.String("app", "frp"), slog.String("service", req.Name), slog.String("path", servicePath))

	service.Success(w, userInfo)
}

func (s *App) UpdateUser(w http.ResponseWriter, r *http.Request) {
	req, err := service.Bind[UpdateUser](r)
	if err != nil {
		service.Error(w, http.StatusUnprocessableEntity, "%v", err)
		return
	}

	servicePath := fmt.Sprintf("/etc/systemd/system/%s.service", req.Name)
	content, err := io.Read(servicePath)
	if err != nil {
		service.Error(w, http.StatusInternalServerError, "%v", err)
		return
	}

	content = unitFile.SetIn(content, "Service", "User", req.User)
	content = unitFile.SetIn(content, "Service", "Group", req.Group)

	if err = io.Write(servicePath, content, 0644); err != nil {
		service.Error(w, http.StatusInternalServerError, "%v", err)
		return
	}

	if err = systemctl.DaemonReload(r.Context()); err != nil {
		service.Error(w, http.StatusInternalServerError, "%v", err)
		return
	}
	if err = systemctl.Restart(r.Context(), req.Name); err != nil {
		service.Error(w, http.StatusInternalServerError, "%v", err)
		return
	}

	s.log.Info(s.t.Get("frp service user updated"), slog.String("type", biz.OperationTypeApp), slog.Uint64("operator_id", biz.OperatorID(r.Context())), slog.String("app", "frp"), slog.String("service", req.Name), slog.String("user", req.User), slog.String("group", req.Group))

	service.Success(w, nil)
}

// GetServer 获取 frps 可视化参数
func (s *App) GetServer(w http.ResponseWriter, r *http.Request) {
	path := s.confPath("frps")
	config, err := io.Read(path)
	if err != nil {
		service.Error(w, http.StatusInternalServerError, "%v", err)
		return
	}

	tune := new(ServerTune)
	confval.ReadTOML(config, s.serverFields(tune))

	s.log.Info(s.t.Get("app config viewed"), slog.String("type", biz.OperationTypeApp), slog.Uint64("operator_id", biz.OperatorID(r.Context())), slog.String("app", "frp"), slog.String("service", "frps"), slog.String("path", path))

	service.Success(w, tune)
}

// UpdateServer 更新 frps 可视化参数
func (s *App) UpdateServer(w http.ResponseWriter, r *http.Request) {
	req, err := service.Bind[ServerTune](r)
	if err != nil {
		service.Error(w, http.StatusUnprocessableEntity, "%v", err)
		return
	}

	path := s.confPath("frps")
	config, err := io.Read(path)
	if err != nil {
		service.Error(w, http.StatusInternalServerError, "%v", err)
		return
	}

	common.WriteTune(w, r, s.log, s.t, "frp", path, confval.WriteTOML(config, s.serverFields(req)), 0644, common.Restart("frps"), slog.String("service", "frps"), slog.String("bind_port", req.BindPort), slog.String("vhost_http_port", req.VhostHTTPPort), slog.String("vhost_https_port", req.VhostHTTPSPort))
}

// GetClient 获取 frpc 可视化公共参数
func (s *App) GetClient(w http.ResponseWriter, r *http.Request) {
	path := s.confPath("frpc")
	config, err := io.Read(path)
	if err != nil {
		service.Error(w, http.StatusInternalServerError, "%v", err)
		return
	}

	tune := new(ClientTune)
	confval.ReadTOML(config, s.clientFields(tune))

	s.log.Info(s.t.Get("app config viewed"), slog.String("type", biz.OperationTypeApp), slog.Uint64("operator_id", biz.OperatorID(r.Context())), slog.String("app", "frp"), slog.String("service", "frpc"), slog.String("path", path))

	service.Success(w, tune)
}

// UpdateClient 更新 frpc 可视化公共参数
func (s *App) UpdateClient(w http.ResponseWriter, r *http.Request) {
	req, err := service.Bind[ClientTune](r)
	if err != nil {
		service.Error(w, http.StatusUnprocessableEntity, "%v", err)
		return
	}

	path := s.confPath("frpc")
	config, err := io.Read(path)
	if err != nil {
		service.Error(w, http.StatusInternalServerError, "%v", err)
		return
	}

	common.WriteTune(w, r, s.log, s.t, "frp", path, confval.WriteTOML(config, s.clientFields(req)), 0644, common.Restart("frpc"), slog.String("service", "frpc"), slog.String("server_addr", req.ServerAddr), slog.String("server_port", req.ServerPort))
}

// itemKind 描述 conf.d 里的一类条目，代理与访问者的增删改查流程相同，只有文件名前缀、所在字段、日志字段与文案不同
type itemKind[T any] struct {
	prefix string
	name   func(*T) string
	wrap   func(T) ConfD
	pick   func(ConfD) []T
	// attrs 新增与更新日志里的业务字段
	attrs func(*T) []any

	// 以下文案都是未带参数的翻译模板
	listViewed, viewed        string
	exists, notFound          string
	created, updated, deleted string
}

func (s *App) proxyKind() itemKind[Proxy] {
	return itemKind[Proxy]{
		prefix: proxyPrefix,
		name:   func(proxy *Proxy) string { return proxy.Name },
		wrap:   func(proxy Proxy) ConfD { return ConfD{Proxies: []Proxy{proxy}} },
		pick:   func(confD ConfD) []Proxy { return confD.Proxies },
		attrs: func(proxy *Proxy) []any {
			return []any{slog.String("proxy_type", proxy.Type), slog.String("local_ip", proxy.LocalIP), slog.Int("local_port", proxy.LocalPort), slog.Int("remote_port", proxy.RemotePort), slog.Any("custom_domains", proxy.CustomDomains), slog.String("subdomain", proxy.Subdomain), slog.Bool("enabled", lo.FromPtrOr(proxy.Enabled, true))}
		},
		listViewed: s.t.Get("frp proxy list viewed"),
		viewed:     s.t.Get("frp proxy viewed"),
		exists:     s.t.Get("proxy %s already exists"),
		notFound:   s.t.Get("proxy %s does not exist"),
		created:    s.t.Get("frp proxy created"),
		updated:    s.t.Get("frp proxy updated"),
		deleted:    s.t.Get("frp proxy deleted"),
	}
}

func (s *App) visitorKind() itemKind[Visitor] {
	return itemKind[Visitor]{
		prefix: visitorPrefix,
		name:   func(visitor *Visitor) string { return visitor.Name },
		wrap:   func(visitor Visitor) ConfD { return ConfD{Visitors: []Visitor{visitor}} },
		pick:   func(confD ConfD) []Visitor { return confD.Visitors },
		attrs: func(visitor *Visitor) []any {
			return []any{slog.String("visitor_type", visitor.Type), slog.String("server_name", visitor.ServerName), slog.String("bind_addr", visitor.BindAddr), slog.Int("bind_port", visitor.BindPort), slog.Bool("enabled", lo.FromPtrOr(visitor.Enabled, true))}
		},
		listViewed: s.t.Get("frp visitor list viewed"),
		viewed:     s.t.Get("frp visitor viewed"),
		exists:     s.t.Get("visitor %s already exists"),
		notFound:   s.t.Get("visitor %s does not exist"),
		created:    s.t.Get("frp visitor created"),
		updated:    s.t.Get("frp visitor updated"),
		deleted:    s.t.Get("frp visitor deleted"),
	}
}

// Proxies 代理列表
func (s *App) Proxies(w http.ResponseWriter, r *http.Request) {
	listItems(s, s.proxyKind(), w, r)
}

// CreateProxy 新增代理
func (s *App) CreateProxy(w http.ResponseWriter, r *http.Request) {
	saveItem(s, s.proxyKind(), true, w, r)
}

// GetProxy 获取单个代理
func (s *App) GetProxy(w http.ResponseWriter, r *http.Request) {
	getItem(s, s.proxyKind(), w, r)
}

// UpdateProxy 更新代理
func (s *App) UpdateProxy(w http.ResponseWriter, r *http.Request) {
	saveItem(s, s.proxyKind(), false, w, r)
}

// DeleteProxy 删除代理
func (s *App) DeleteProxy(w http.ResponseWriter, r *http.Request) {
	deleteItem(s, s.proxyKind(), w, r)
}

// Visitors 访问者列表
func (s *App) Visitors(w http.ResponseWriter, r *http.Request) {
	listItems(s, s.visitorKind(), w, r)
}

// CreateVisitor 新增访问者
func (s *App) CreateVisitor(w http.ResponseWriter, r *http.Request) {
	saveItem(s, s.visitorKind(), true, w, r)
}

// GetVisitor 获取单个访问者
func (s *App) GetVisitor(w http.ResponseWriter, r *http.Request) {
	getItem(s, s.visitorKind(), w, r)
}

// UpdateVisitor 更新访问者
func (s *App) UpdateVisitor(w http.ResponseWriter, r *http.Request) {
	saveItem(s, s.visitorKind(), false, w, r)
}

// DeleteVisitor 删除访问者
func (s *App) DeleteVisitor(w http.ResponseWriter, r *http.Request) {
	deleteItem(s, s.visitorKind(), w, r)
}

func listItems[T any](s *App, k itemKind[T], w http.ResponseWriter, r *http.Request) {
	confD, err := s.listConfD()
	if err != nil {
		service.Error(w, http.StatusInternalServerError, "%v", err)
		return
	}

	paged, total := service.Paginate(r, k.pick(confD))

	s.log.Info(k.listViewed, slog.String("type", biz.OperationTypeApp), slog.Uint64("operator_id", biz.OperatorID(r.Context())), slog.String("app", "frp"))

	service.Success(w, chix.M{
		"total": total,
		"items": paged,
	})
}

func getItem[T any](s *App, k itemKind[T], w http.ResponseWriter, r *http.Request) {
	req, err := service.Bind[ItemName](r)
	if err != nil {
		service.Error(w, http.StatusUnprocessableEntity, "%v", err)
		return
	}

	path := s.itemPath(k.prefix, req.Name)
	confD, err := s.readConfD(path)
	items := k.pick(confD)
	if err != nil || len(items) == 0 {
		service.Error(w, http.StatusUnprocessableEntity, k.notFound, req.Name)
		return
	}

	s.log.Info(k.viewed, slog.String("type", biz.OperationTypeApp), slog.Uint64("operator_id", biz.OperatorID(r.Context())), slog.String("app", "frp"), slog.String("name", req.Name), slog.String("path", path))

	service.Success(w, items[0])
}

// saveItem 新增时条目不能已存在，更新时必须已存在
func saveItem[T any](s *App, k itemKind[T], create bool, w http.ResponseWriter, r *http.Request) {
	req, err := service.Bind[T](r)
	if err != nil {
		service.Error(w, http.StatusUnprocessableEntity, "%v", err)
		return
	}

	name := k.name(req)
	if io.Exists(s.itemPath(k.prefix, name)) == create {
		service.Error(w, http.StatusUnprocessableEntity, lo.Ternary(create, k.exists, k.notFound), name)
		return
	}

	if err = s.save(r.Context(), k.prefix, name, k.wrap(*req)); err != nil {
		service.Error(w, http.StatusInternalServerError, "%v", err)
		return
	}

	attrs := []any{slog.String("type", biz.OperationTypeApp), slog.Uint64("operator_id", biz.OperatorID(r.Context())), slog.String("app", "frp"), slog.String("name", name)}
	s.log.Info(lo.Ternary(create, k.created, k.updated), append(attrs, k.attrs(req)...)...)

	service.Success(w, nil)
}

func deleteItem[T any](s *App, k itemKind[T], w http.ResponseWriter, r *http.Request) {
	req, err := service.Bind[ItemName](r)
	if err != nil {
		service.Error(w, http.StatusUnprocessableEntity, "%v", err)
		return
	}

	// 配置已删除，重启不跟随请求取消，否则条目仍在运行的 frpc 里生效
	ctx := context.WithoutCancel(r.Context())
	path := s.itemPath(k.prefix, req.Name)
	if err = io.Remove(path); err != nil {
		service.Error(w, http.StatusInternalServerError, "%v", err)
		return
	}

	if err = systemctl.Restart(ctx, "frpc"); err != nil {
		service.Error(w, http.StatusInternalServerError, "%v", err)
		return
	}

	s.log.Warn(k.deleted, slog.String("type", biz.OperationTypeApp), slog.Uint64("operator_id", biz.OperatorID(r.Context())), slog.String("app", "frp"), slog.String("name", req.Name), slog.String("path", path))

	service.Success(w, nil)
}

func (s *App) save(ctx context.Context, prefix, name string, confD ConfD) error {
	if err := s.writeConfD(prefix, name, confD); err != nil {
		return err
	}

	return systemctl.Restart(ctx, "frpc")
}
