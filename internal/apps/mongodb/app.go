package mongodb

import (
	"cmp"
	"context"
	"encoding/json"
	"log/slog"
	"net"
	"net/http"
	"strconv"

	"github.com/go-chi/chi/v5"
	"github.com/leonelquinteros/gotext"
	"github.com/spf13/cast"
	"go.yaml.in/yaml/v4"

	"github.com/acepanel/panel/v3/internal/app"
	"github.com/acepanel/panel/v3/internal/apps/common"
	"github.com/acepanel/panel/v3/internal/apps/confval"
	"github.com/acepanel/panel/v3/internal/biz"
	"github.com/acepanel/panel/v3/internal/service"
	"github.com/acepanel/panel/v3/pkg/db"
	"github.com/acepanel/panel/v3/pkg/shell"
	"github.com/acepanel/panel/v3/pkg/systemctl"
	"github.com/acepanel/panel/v3/pkg/types"
)

type App struct {
	t                  *gotext.Locale
	log                *slog.Logger
	settingRepo        biz.SettingRepo
	databaseServerRepo biz.DatabaseServerRepo
}

func NewApp(
	t *gotext.Locale,
	log *slog.Logger,
	databaseServerRepo biz.DatabaseServerRepo,
	settingRepo biz.SettingRepo,
) *App {
	return &App{
		t:                  t,
		log:                log,
		settingRepo:        settingRepo,
		databaseServerRepo: databaseServerRepo,
	}
}

func (s *App) Route(r chi.Router) {
	r.Get("/load", s.Load)
	r.Get("/config", s.GetConfig)
	r.Post("/config", s.UpdateConfig)
	r.Get("/config_tune", s.GetConfigTune)
	r.Post("/config_tune", s.UpdateConfigTune)
	r.Get("/admin_password", s.GetAdminPassword)
	r.Post("/admin_password", s.SetAdminPassword)
}

func (s *App) Status(ctx context.Context) string {
	ok, _ := systemctl.Status(ctx, "mongod")
	return types.AggregateAppStatus(ok)
}

func (s *App) Load(w http.ResponseWriter, r *http.Request) {
	status, _ := systemctl.Status(r.Context(), "mongod")
	if !status {
		service.Success(w, []types.NV{})
		return
	}

	password, _ := s.settingRepo.Get(biz.SettingKeyMongoDBAdminPassword)
	raw, err := db.NewMongoDB("admin", password, s.address(), db.TLSDisabled).Eval(r.Context(), "db.serverStatus()")
	if err != nil {
		service.Success(w, []types.NV{})
		return
	}

	var status2 struct {
		Uptime      int `json:"uptime"`
		Connections struct {
			Current      int `json:"current"`
			TotalCreated int `json:"totalCreated"`
		} `json:"connections"`
		OpCounters struct {
			Query  int `json:"query"`
			Insert int `json:"insert"`
			Update int `json:"update"`
			Delete int `json:"delete"`
		} `json:"opcounters"`
		Mem struct {
			Resident int `json:"resident"`
		} `json:"mem"`
		StorageEngine struct {
			Name string `json:"name"`
		} `json:"storageEngine"`
		Version string `json:"version"`
	}
	if err = json.Unmarshal(raw, &status2); err != nil {
		service.Success(w, []types.NV{})
		return
	}

	data := []types.NV{
		{Name: s.t.Get("Version"), Value: status2.Version},
		{Name: s.t.Get("Uptime (seconds)"), Value: cast.ToString(status2.Uptime)},
		{Name: s.t.Get("Current Connections"), Value: cast.ToString(status2.Connections.Current)},
		{Name: s.t.Get("Total Connections Created"), Value: cast.ToString(status2.Connections.TotalCreated)},
		{Name: s.t.Get("Query Operations"), Value: cast.ToString(status2.OpCounters.Query)},
		{Name: s.t.Get("Insert Operations"), Value: cast.ToString(status2.OpCounters.Insert)},
		{Name: s.t.Get("Update Operations"), Value: cast.ToString(status2.OpCounters.Update)},
		{Name: s.t.Get("Delete Operations"), Value: cast.ToString(status2.OpCounters.Delete)},
		{Name: s.t.Get("Resident Memory (MB)"), Value: cast.ToString(status2.Mem.Resident)},
		{Name: s.t.Get("Storage Engine"), Value: status2.StorageEngine.Name},
	}

	service.Success(w, data)
}

func (s *App) GetConfig(w http.ResponseWriter, r *http.Request) {
	common.ServeConfig(w, r, s.log, s.t, "mongodb", s.configPath())
}

func (s *App) UpdateConfig(w http.ResponseWriter, r *http.Request) {
	common.SaveConfig(w, r, s.log, s.t, "mongodb", s.configPath(), 0644, s.apply)
}

func (s *App) GetConfigTune(w http.ResponseWriter, r *http.Request) {
	cfg, _ := confval.LoadYAML(s.configPath())

	tune := ConfigTune{
		DbPath:        confval.GetYAML(cfg, "storage.dbPath"),
		CacheSizeGB:   confval.GetYAML(cfg, "storage.wiredTiger.engineConfig.cacheSizeGB"),
		Port:          confval.GetYAML(cfg, "net.port"),
		BindIp:        confval.GetYAML(cfg, "net.bindIp"),
		SystemLogPath: confval.GetYAML(cfg, "systemLog.path"),
		Authorization: confval.GetYAML(cfg, "security.authorization"),
	}

	s.log.Info(s.t.Get("app config viewed"), slog.String("type", biz.OperationTypeApp), slog.Uint64("operator_id", biz.OperatorID(r.Context())), slog.String("app", "mongodb"), slog.String("path", s.configPath()))

	service.Success(w, tune)
}

func (s *App) UpdateConfigTune(w http.ResponseWriter, r *http.Request) {
	req, err := service.Bind[ConfigTune](r)
	if err != nil {
		service.Error(w, http.StatusUnprocessableEntity, "%v", err)
		return
	}

	cfg, err := confval.LoadYAML(s.configPath())
	if err != nil {
		service.Error(w, http.StatusInternalServerError, "%v", err)
		return
	}

	confval.SetYAMLNested(cfg, "storage.dbPath", req.DbPath)
	confval.SetYAMLNested(cfg, "storage.wiredTiger.engineConfig.cacheSizeGB", req.CacheSizeGB)
	confval.SetYAMLNested(cfg, "net.port", req.Port)
	confval.SetYAMLNested(cfg, "net.bindIp", req.BindIp)
	confval.SetYAMLNested(cfg, "systemLog.path", req.SystemLogPath)
	confval.SetYAMLNested(cfg, "security.authorization", req.Authorization)

	data, err := yaml.Marshal(cfg)
	if err != nil {
		service.Error(w, http.StatusInternalServerError, "%v", err)
		return
	}

	common.WriteTune(w, r, s.log, s.t, "mongodb", s.configPath(), string(data), 0644, s.apply, slog.String("db_path", req.DbPath), slog.String("cache_size_gb", req.CacheSizeGB), slog.String("port", req.Port), slog.String("bind_ip", req.BindIp), slog.String("system_log_path", req.SystemLogPath), slog.String("authorization", req.Authorization))
}

func (s *App) GetAdminPassword(w http.ResponseWriter, r *http.Request) {
	password, err := s.settingRepo.Get(biz.SettingKeyMongoDBAdminPassword)
	if err != nil {
		service.Error(w, http.StatusInternalServerError, s.t.Get("failed to get MongoDB admin password: %v", err))
		return
	}

	s.log.Info(s.t.Get("app password viewed"), slog.String("type", biz.OperationTypeApp), slog.Uint64("operator_id", biz.OperatorID(r.Context())), slog.String("app", "mongodb"), slog.String("username", "admin"))

	service.Success(w, password)
}

func (s *App) SetAdminPassword(w http.ResponseWriter, r *http.Request) {
	req, err := service.Bind[SetAdminPassword](r)
	if err != nil {
		service.Error(w, http.StatusUnprocessableEntity, "%v", err)
		return
	}

	oldPassword, _ := s.settingRepo.Get(biz.SettingKeyMongoDBAdminPassword)

	// 回退流程会临时启动无认证 mongod，不随请求取消
	ctx := context.WithoutCancel(r.Context())
	admin, address := db.User{Name: "admin"}, s.address()

	err = db.NewMongoDB("admin", oldPassword, address, db.TLSDisabled).UserPassword(ctx, admin, req.Password)
	fallback := err != nil
	if fallback {
		_ = systemctl.Stop(ctx, "mongod")
		_, _ = shell.Execf(ctx, `su -s /bin/bash mongod -c "mongod --config %s --noauth --fork"`, s.configPath())
		resetErr := db.NewMongoDB("", "", address, db.TLSDisabled).UserPassword(ctx, admin, req.Password)
		_, _ = shell.Execf(ctx, `su -s /bin/bash mongod -c "mongod --config %s --shutdown" 2>/dev/null; pkill -f 'mongod --config.*--noauth' 2>/dev/null`, s.configPath())
		_ = systemctl.Start(ctx, "mongod")
		if resetErr != nil {
			service.Error(w, http.StatusInternalServerError, s.t.Get("failed to set MongoDB admin password: %v", resetErr))
			return
		}
	}

	if err = s.settingRepo.Set(biz.SettingKeyMongoDBAdminPassword, req.Password); err != nil {
		service.Error(w, http.StatusInternalServerError, s.t.Get("failed to save MongoDB admin password: %v", err))
		return
	}

	_ = s.databaseServerRepo.UpdatePassword("local_mongodb", req.Password)

	s.log.Info(s.t.Get("app password updated"), slog.String("type", biz.OperationTypeApp), slog.Uint64("operator_id", biz.OperatorID(r.Context())), slog.String("app", "mongodb"), slog.String("username", "admin"), slog.Bool("fallback", fallback))

	service.Success(w, nil)
}

// apply 重启服务并同步端口到数据库服务器记录
func (s *App) apply(ctx context.Context) error {
	if err := systemctl.Restart(ctx, "mongod"); err != nil {
		return err
	}

	port, err := s.port()
	if err != nil {
		return err
	}

	return s.databaseServerRepo.UpdatePort("local_mongodb", port)
}

// address 返回本机 mongod 的连接地址
func (s *App) address() string {
	port, _ := s.port()
	return net.JoinHostPort("127.0.0.1", strconv.FormatUint(uint64(port), 10))
}

// port 返回 mongod 端口，读取失败时仍返回默认值
func (s *App) port() (uint, error) {
	cfg, err := confval.LoadYAML(s.configPath())
	return cmp.Or(cast.ToUint(confval.GetYAML(cfg, "net.port")), 27017), err
}

func (s *App) configPath() string {
	return app.Root + "/server/mongodb/mongod.conf"
}
