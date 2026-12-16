package biz

import (
	"context"
	"errors"
	"log/slog"
	"slices"
	"strings"

	"github.com/leonelquinteros/gotext"
	"github.com/samber/lo"
	lop "github.com/samber/lo/parallel"

	"github.com/acepanel/panel/v3/internal/request"
	"github.com/acepanel/panel/v3/pkg/db"
)

type DatabaseType string

const (
	DatabaseTypeMysql         DatabaseType = "mysql"
	DatabaseTypePostgresql    DatabaseType = "postgresql"
	DatabaseTypeMongoDB       DatabaseType = "mongodb"
	DatabaseTypeClickHouse    DatabaseType = "clickhouse"
	DatabaseTypeSQLite        DatabaseType = "sqlite"
	DatabaseTypeRedis         DatabaseType = "redis"
	DatabaseTypeElasticsearch DatabaseType = "elasticsearch"
)

type Database struct {
	Type     DatabaseType `json:"type"`
	Name     string       `json:"name"`
	Server   string       `json:"server"`
	ServerID uint         `json:"server_id"`
	Encoding string       `json:"encoding"`
	Comment  string       `json:"comment"`
	Owner    string       `json:"owner"` // 仅 PostgreSQL
}

// DatabaseFailure 列库失败的服务器
type DatabaseFailure struct {
	ServerID uint   `json:"server_id"`
	Server   string `json:"server"`
	Error    string `json:"error"`
}

type DatabaseUsecase struct {
	server DatabaseServerRepo
	user   *DatabaseUserUsecase
	t      *gotext.Locale
	log    *slog.Logger
}

func NewDatabaseUsecase(
	databaseUserUsecase *DatabaseUserUsecase,
	t *gotext.Locale,
	log *slog.Logger,
	databaseServerRepo DatabaseServerRepo,
) *DatabaseUsecase {
	return &DatabaseUsecase{
		server: databaseServerRepo,
		user:   databaseUserUsecase,
		t:      t,
		log:    log,
	}
}

// List 按关键字筛选数据库，并返回列库失败的服务器
func (uc *DatabaseUsecase) List(
	ctx context.Context,
	page, limit uint,
	typ, keyword string,
) ([]*Database, int64, []*DatabaseFailure, error) {
	servers, err := uc.server.All(typ)
	if err != nil {
		return nil, 0, nil, err
	}

	// 并发连接，避免逐台累加连接超时
	results := lop.Map(servers, func(server *DatabaseServer, _ int) lo.Tuple2[[]*Database, error] {
		return lo.T2(uc.databasesOf(ctx, server))
	})
	databases := make([]*Database, 0)
	failed := make([]*DatabaseFailure, 0)
	for i, result := range results {
		switch {
		case result.B == nil:
			databases = append(databases, result.A...)
		case errors.Is(result.B, errors.ErrUnsupported):
			// 不管理库的类型没有库可列
		default:
			failed = append(failed, &DatabaseFailure{ServerID: servers[i].ID, Server: servers[i].Name, Error: result.B.Error()})
		}
	}

	keyword = strings.ToLower(keyword)
	database := lo.Filter(databases, func(item *Database, _ int) bool {
		return strings.Contains(strings.ToLower(item.Name), keyword) || strings.Contains(strings.ToLower(item.Comment), keyword) || strings.Contains(strings.ToLower(item.Owner), keyword)
	})

	start := min(int((page-1)*limit), len(database))
	end := min(start+int(limit), len(database))
	return database[start:end], int64(len(database)), failed, nil
}

// databasesOf 列出一台服务器上的库
func (uc *DatabaseUsecase) databasesOf(ctx context.Context, server *DatabaseServer) ([]*Database, error) {
	manager, err := uc.server.Manager(ctx, server)
	if err != nil {
		return nil, err
	}
	defer manager.Close()

	databases, err := manager.Databases(ctx)
	if err != nil {
		return nil, err
	}

	return lo.Map(databases, func(item db.Database, _ int) *Database {
		return &Database{
			Type:     server.Type,
			Name:     item.Name,
			Server:   server.Name,
			ServerID: server.ID,
			Encoding: item.CharSet,
			Comment:  item.Comment,
			Owner:    item.Owner,
		}
	}), nil
}

func (uc *DatabaseUsecase) Create(ctx context.Context, req *request.DatabaseCreate) error {
	server, err := uc.server.Find(req.ServerID)
	if err != nil {
		return err
	}

	manager, err := uc.server.Manager(ctx, server)
	if err != nil {
		return err
	}
	defer manager.Close()

	granter, canGrant := manager.(DatabaseGranter)
	owner, canOwn := manager.(DatabaseOwner)
	if req.Username != "" && !canGrant && !canOwn {
		return errors.New(uc.t.Get("%s does not support database privileges", server.Type))
	}

	databases, err := manager.Databases(ctx)
	if err != nil {
		return err
	}
	if slices.ContainsFunc(databases, func(database db.Database) bool { return database.Name == req.Name }) {
		// 不带用户时库已存在视为成功，兼容面板间推送
		if req.Username == "" {
			return nil
		}
		return errors.New(uc.t.Get("database %s already exists", req.Name))
	}

	// MySQL 同名用户的每个 host 都授权
	var accounts []db.User
	if req.Username != "" && !req.CreateUser {
		users, err := manager.Users(ctx)
		if err != nil {
			return err
		}
		accounts = lo.Filter(users, func(user db.User, _ int) bool { return user.Name == req.Username })
		if len(accounts) == 0 {
			return errors.New(uc.t.Get("database user %s does not exist", req.Username))
		}
	}

	// 建用户、建库、授权需整体完成，不随请求取消
	ctx = context.WithoutCancel(ctx)

	if req.CreateUser {
		account, err := uc.user.create(ctx, server, manager, &request.DatabaseUserCreate{
			ServerID: req.ServerID,
			Username: req.Username,
			Password: req.Password,
			Host:     req.Host,
		})
		if err != nil {
			return err
		}
		accounts = []db.User{account}
	}
	if err = manager.DatabaseCreate(ctx, req.Name); err != nil {
		return err
	}
	if canGrant {
		for _, account := range accounts {
			if err = granter.Grant(ctx, account, req.Name); err != nil {
				return err
			}
		}
	} else if len(accounts) > 0 {
		if err = owner.DatabaseOwner(ctx, req.Name, accounts[0].Name); err != nil {
			return err
		}
	}
	if commenter, ok := manager.(DatabaseCommenter); ok && req.Comment != "" {
		if err = commenter.DatabaseComment(ctx, req.Name, req.Comment); err != nil {
			return err
		}
	}

	uc.log.Info(uc.t.Get("database created"), slog.String("type", OperationTypeDatabase), slog.Uint64("operator_id", OperatorID(ctx)), slog.String("name", req.Name), slog.Uint64("server_id", uint64(req.ServerID)), slog.String("server", server.Name), slog.String("server_type", string(server.Type)), slog.String("username", req.Username))

	return nil
}

func (uc *DatabaseUsecase) Delete(ctx context.Context, serverID uint, name string) error {
	server, err := uc.server.Find(serverID)
	if err != nil {
		return err
	}

	// 删库逐表进行，中途取消会留下半删的 schema
	ctx = context.WithoutCancel(ctx)

	manager, err := uc.server.Manager(ctx, server)
	if err != nil {
		return err
	}
	defer manager.Close()

	if err = manager.DatabaseDrop(ctx, name); err != nil {
		return err
	}
	if granter, ok := manager.(DatabaseGranter); ok {
		uc.revokeDropped(ctx, server, manager, granter, name)
	}

	uc.log.Warn(uc.t.Get("database deleted"), slog.String("type", OperationTypeDatabase), slog.Uint64("operator_id", OperatorID(ctx)), slog.String("name", name), slog.Uint64("server_id", uint64(serverID)), slog.String("server", server.Name), slog.String("server_type", string(server.Type)))

	return nil
}

// revokeDropped 收回面板账号在已删除库上的授权
func (uc *DatabaseUsecase) revokeDropped(ctx context.Context, server *DatabaseServer, manager DatabaseManager, granter DatabaseGranter, name string) {
	warn := func(err error, account db.User) {
		uc.log.Warn(uc.t.Get("failed to revoke privileges on the deleted database"), slog.String("type", OperationTypeDatabase), slog.Uint64("operator_id", OperatorID(ctx)), slog.String("name", name), slog.Uint64("server_id", uint64(server.ID)), slog.String("server", server.Name), slog.String("username", account.Name), slog.String("host", account.Host), slog.Any("err", err))
	}

	users, err := uc.server.ListUsers(server.ID)
	if err != nil {
		warn(err, db.User{})
		return
	}
	if len(users) == 0 {
		return
	}

	accounts := lo.Map(users, func(user *DatabaseUser, _ int) db.User { return user.account() })
	states, err := manager.UserStates(ctx, accounts)
	if err != nil {
		warn(err, db.User{})
		return
	}
	for i, state := range states {
		if !slices.Contains(state.Granted, name) {
			continue
		}
		if err = granter.Revoke(ctx, accounts[i], name); err != nil {
			warn(err, accounts[i])
		}
	}
}

// Owner 把库交给另一个账号，只改库本身的属主
func (uc *DatabaseUsecase) Owner(ctx context.Context, req *request.DatabaseOwner) error {
	server, err := uc.server.Find(req.ServerID)
	if err != nil {
		return err
	}

	manager, err := uc.server.Manager(ctx, server)
	if err != nil {
		return err
	}
	defer manager.Close()

	owner, ok := manager.(DatabaseOwner)
	if !ok {
		return errors.New(uc.t.Get("%s does not support database owner", server.Type))
	}
	if err = owner.DatabaseOwner(ctx, req.Name, req.Owner); err != nil {
		return err
	}

	uc.log.Info(uc.t.Get("database owner updated"), slog.String("type", OperationTypeDatabase), slog.Uint64("operator_id", OperatorID(ctx)), slog.String("name", req.Name), slog.Uint64("server_id", uint64(req.ServerID)), slog.String("server", server.Name), slog.String("server_type", string(server.Type)), slog.String("owner", req.Owner))

	return nil
}

func (uc *DatabaseUsecase) Comment(ctx context.Context, req *request.DatabaseComment) error {
	server, err := uc.server.Find(req.ServerID)
	if err != nil {
		return err
	}

	manager, err := uc.server.Manager(ctx, server)
	if err != nil {
		return err
	}
	defer manager.Close()

	commenter, ok := manager.(DatabaseCommenter)
	if !ok {
		return errors.New(uc.t.Get("%s does not support database comment", server.Type))
	}
	if err = commenter.DatabaseComment(ctx, req.Name, req.Comment); err != nil {
		return err
	}

	uc.log.Info(uc.t.Get("database comment updated"), slog.String("type", OperationTypeDatabase), slog.Uint64("operator_id", OperatorID(ctx)), slog.String("name", req.Name), slog.Uint64("server_id", uint64(req.ServerID)), slog.String("server", server.Name), slog.String("server_type", string(server.Type)), slog.String("comment", req.Comment))

	return nil
}
