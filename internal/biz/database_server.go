package biz

import (
	"context"
	"errors"
	"fmt"
	"log/slog"
	"net"
	"slices"
	"strconv"
	"strings"
	"time"

	"github.com/leonelquinteros/gotext"
	"gorm.io/gorm"

	"github.com/acepanel/panel/v3/internal/app"
	"github.com/acepanel/panel/v3/internal/request"
	"github.com/acepanel/panel/v3/pkg/db"
)

// builtInDatabaseServers 数据库应用安装时经命令行登记的服务器名，凭据和端口随应用设置同步
var builtInDatabaseServers = []string{
	"local_mysql",
	"local_postgresql",
	"local_redis",
	"local_valkey",
	"local_clickhouse",
	"local_mongodb",
	"local_elasticsearch",
	"local_opensearch",
}

type DatabaseServer struct {
	ID        uint         `gorm:"primaryKey" json:"id"`
	Name      string       `gorm:"not null;default:'';unique" json:"name"`
	Type      DatabaseType `gorm:"not null;default:''" json:"type"`
	Host      string       `gorm:"not null;default:''" json:"host"`
	Port      uint         `gorm:"not null;default:0" json:"port"`
	Username  string       `gorm:"not null;default:''" json:"username"`
	Password  string       `gorm:"not null;default:''" json:"password"`
	BuiltIn   bool         `gorm:"-:all" json:"built_in"`
	Remark    string       `gorm:"not null;default:''" json:"remark"`
	CreatedAt time.Time    `json:"created_at"`
	UpdatedAt time.Time    `json:"updated_at"`
}

func (r *DatabaseServer) BeforeSave(tx *gorm.DB) error {
	return encryptFields(&r.Password)
}

func (r *DatabaseServer) AfterFind(tx *gorm.DB) error {
	r.BuiltIn = slices.Contains(builtInDatabaseServers, r.Name)
	return decryptFields(&r.Password)
}

// Address 主机加端口的连接地址，IPv6 主机带方括号
func (r *DatabaseServer) Address() string {
	// 主机可能已按 URL 习惯写成 [::1]，JoinHostPort 不识别已有的方括号
	host := strings.TrimSuffix(strings.TrimPrefix(r.Host, "["), "]")
	return net.JoinHostPort(host, strconv.FormatUint(uint64(r.Port), 10))
}

// DatabaseServerStatus 连通性探测结果
type DatabaseServerStatus struct {
	Valid bool   `json:"valid"`
	Error string `json:"error"` // 连不上的原因
}

// DatabaseManager 一台服务器上库与账号的管理句柄；方法跟随 ctx 取消，需要整体做完的多步操作由用例在动手前断开取消链
type DatabaseManager interface {
	Close()

	Databases(ctx context.Context) ([]db.Database, error)
	DatabaseCreate(ctx context.Context, name string) error
	DatabaseDrop(ctx context.Context, name string) error

	Users(ctx context.Context) ([]db.User, error)
	UserCreate(ctx context.Context, user db.User, password string) error
	UserPassword(ctx context.Context, user db.User, password string) error
	UserDrop(ctx context.Context, user db.User) error
	// UserStates 读回各账号的现状，返回值与 users 等长同序
	UserStates(ctx context.Context, users []db.User) ([]db.UserState, error)
}

// DatabaseGranter 库级全权授权，账号与库多对多
type DatabaseGranter interface {
	Grant(ctx context.Context, user db.User, database string) error
	Revoke(ctx context.Context, user db.User, database string) error
}

// DatabaseCommenter 库注释，仅 PostgreSQL 实现
type DatabaseCommenter interface {
	DatabaseComment(ctx context.Context, database, comment string) error
}

type DatabaseServerRepo interface {
	List(page, limit uint) ([]*DatabaseServer, int64, error)
	// All typ 为空时返回全部
	All(typ string) ([]*DatabaseServer, error)
	Find(id uint) (*DatabaseServer, error)
	FindByName(name string) (*DatabaseServer, error)
	Create(server *DatabaseServer) error
	Save(server *DatabaseServer) error
	UpdateRemark(req *request.DatabaseServerUpdateRemark) error
	UpdatePassword(name string, password string) error
	UpdatePort(name string, port uint) error
	// Delete 连同该服务器的用户记录一起删除，不动引擎里的账号
	Delete(id uint) error
	ListUsers(serverID uint) ([]*DatabaseUser, error)
	CreateUser(user *DatabaseUser) error
	// Manager 连接服务器并返回管理句柄，不支持库与账号管理的类型返回错误
	Manager(ctx context.Context, server *DatabaseServer) (DatabaseManager, error)
	// CheckServer 建一次连接探测连通性，连不上时返回原因
	CheckServer(ctx context.Context, server *DatabaseServer) error
}

// DatabaseServerUsecase 数据库服务器业务用例
type DatabaseServerUsecase struct {
	repo DatabaseServerRepo
	t    *gotext.Locale
	log  *slog.Logger
}

func NewDatabaseServerUsecase(
	t *gotext.Locale,
	log *slog.Logger,
	databaseServerRepo DatabaseServerRepo,
) *DatabaseServerUsecase {
	return &DatabaseServerUsecase{
		repo: databaseServerRepo,
		t:    t,
		log:  log,
	}
}

func (uc *DatabaseServerUsecase) List(page, limit uint) ([]*DatabaseServer, int64, error) {
	return uc.repo.List(page, limit)
}

// Status 探测一次服务器的连通性
func (uc *DatabaseServerUsecase) Status(ctx context.Context, id uint) (*DatabaseServerStatus, error) {
	server, err := uc.repo.Find(id)
	if err != nil {
		return nil, err
	}

	// 连不上是探测结果而不是请求失败
	status := new(DatabaseServerStatus)
	if err = uc.repo.CheckServer(ctx, server); err != nil {
		status.Error = err.Error()
	}
	status.Valid = err == nil

	return status, nil
}

func (uc *DatabaseServerUsecase) FindByName(name string) (*DatabaseServer, error) {
	return uc.repo.FindByName(name)
}

func (uc *DatabaseServerUsecase) Create(ctx context.Context, req *request.DatabaseServerCreate) error {
	// 内置名只留给数据库应用的安装脚本经命令行登记
	if !app.IsCli && slices.Contains(builtInDatabaseServers, req.Name) {
		return errors.New(uc.t.Get("the name is reserved by AcePanel"))
	}

	databaseServer := &DatabaseServer{
		Name:     req.Name,
		Type:     DatabaseType(req.Type),
		Host:     req.Host,
		Port:     req.Port,
		Username: req.Username,
		Password: req.Password,
		Remark:   req.Remark,
	}

	if err := uc.repo.CheckServer(ctx, databaseServer); err != nil {
		return fmt.Errorf("%s: %w", uc.t.Get("check server connection failed"), err)
	}

	if err := uc.repo.Create(databaseServer); err != nil {
		return err
	}

	uc.log.Info(uc.t.Get("database server created"), slog.String("type", OperationTypeDatabaseServer), slog.Uint64("operator_id", OperatorID(ctx)), slog.Uint64("id", uint64(databaseServer.ID)), slog.String("name", databaseServer.Name), slog.String("server_type", string(databaseServer.Type)), slog.String("host", databaseServer.Host), slog.Uint64("port", uint64(databaseServer.Port)), slog.String("username", databaseServer.Username))

	return nil
}

func (uc *DatabaseServerUsecase) Update(ctx context.Context, req *request.DatabaseServerUpdate) error {
	server, err := uc.repo.Find(req.ID)
	if err != nil {
		return err
	}
	if server.BuiltIn {
		return errors.New(uc.t.Get("built-in servers are managed by the panel, please modify them in the corresponding app"))
	}

	server.Host = req.Host
	server.Port = req.Port
	server.Username = req.Username
	server.Password = req.Password
	server.Remark = req.Remark

	if err = uc.repo.CheckServer(ctx, server); err != nil {
		return fmt.Errorf("%s: %w", uc.t.Get("check server connection failed"), err)
	}

	if err = uc.repo.Save(server); err != nil {
		return err
	}

	uc.log.Info(uc.t.Get("database server updated"), slog.String("type", OperationTypeDatabaseServer), slog.Uint64("operator_id", OperatorID(ctx)), slog.Uint64("id", uint64(server.ID)), slog.String("name", server.Name), slog.String("server_type", string(server.Type)), slog.String("host", server.Host), slog.Uint64("port", uint64(server.Port)), slog.String("username", server.Username))

	return nil
}

func (uc *DatabaseServerUsecase) UpdateRemark(ctx context.Context, req *request.DatabaseServerUpdateRemark) error {
	server, err := uc.repo.Find(req.ID)
	if err != nil {
		return err
	}

	if err = uc.repo.UpdateRemark(req); err != nil {
		return err
	}

	uc.log.Info(uc.t.Get("database server remark updated"), slog.String("type", OperationTypeDatabaseServer), slog.Uint64("operator_id", OperatorID(ctx)), slog.Uint64("id", uint64(req.ID)), slog.String("name", server.Name), slog.String("remark", req.Remark))

	return nil
}

func (uc *DatabaseServerUsecase) Delete(ctx context.Context, id uint) error {
	server, err := uc.repo.Find(id)
	if err != nil {
		return err
	}
	// 内置服务器由数据库应用的卸载脚本经命令行删除
	if !app.IsCli && server.BuiltIn {
		return errors.New(uc.t.Get("built-in servers are managed by the panel, please uninstall the corresponding app to remove them"))
	}

	if err = uc.repo.Delete(id); err != nil {
		return err
	}

	uc.log.Warn(uc.t.Get("database server deleted"), slog.String("type", OperationTypeDatabaseServer), slog.Uint64("operator_id", OperatorID(ctx)), slog.Uint64("id", uint64(id)), slog.String("name", server.Name), slog.String("server_type", string(server.Type)), slog.String("host", server.Host), slog.Uint64("port", uint64(server.Port)))

	return nil
}

func (uc *DatabaseServerUsecase) Sync(ctx context.Context, id uint) error {
	// databaseUserSync 各类型同步用户时跳过的内置用户，以及是否按 host 区分用户
	databaseUserSync := map[DatabaseType]struct {
		system    []string
		matchHost bool
	}{
		DatabaseTypeMysql:      {system: []string{"root", "mysql.sys", "mysql.session", "mysql.infoschema"}, matchHost: true},
		DatabaseTypePostgresql: {system: []string{"postgres"}, matchHost: false},
		DatabaseTypeClickHouse: {system: []string{"default"}, matchHost: false},
	}

	server, err := uc.repo.Find(id)
	if err != nil {
		return err
	}

	// 没有管理句柄的类型不支持用户同步
	rule, ok := databaseUserSync[server.Type]
	if !ok {
		return fmt.Errorf("sync is not supported for %s", server.Type)
	}

	users, err := uc.repo.ListUsers(id)
	if err != nil {
		return err
	}

	manager, err := uc.repo.Manager(ctx, server)
	if err != nil {
		return err
	}
	defer manager.Close()

	allUsers, err := manager.Users(ctx)
	if err != nil {
		return err
	}

	synced := 0
	for user := range slices.Values(allUsers) {
		if slices.Contains(rule.system, user.Name) || slices.ContainsFunc(users, func(a *DatabaseUser) bool {
			return a.Username == user.Name && (!rule.matchHost || a.Host == user.Host)
		}) {
			continue
		}
		newUser := &DatabaseUser{
			ServerID: id,
			Username: user.Name,
			Host:     user.Host,
			Remark:   uc.t.Get("sync from server %s", server.Name),
		}
		if err = uc.repo.CreateUser(newUser); err != nil {
			uc.log.Warn(uc.t.Get("failed to sync database users"), slog.String("type", OperationTypeDatabaseServer), slog.Uint64("operator_id", OperatorID(ctx)), slog.Uint64("id", uint64(server.ID)), slog.String("name", server.Name), slog.String("server_type", string(server.Type)), slog.String("username", user.Name), slog.Any("err", err))
			continue
		}
		synced++
	}

	uc.log.Info(uc.t.Get("database server users synced"), slog.String("type", OperationTypeDatabaseServer), slog.Uint64("operator_id", OperatorID(ctx)), slog.Uint64("id", uint64(server.ID)), slog.String("name", server.Name), slog.String("server_type", string(server.Type)), slog.Int("synced", synced))

	return nil
}
