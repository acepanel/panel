package biz

import (
	"context"
	"errors"
	"log/slog"
	"slices"
	"time"

	"github.com/leonelquinteros/gotext"
	"github.com/samber/lo"
	lop "github.com/samber/lo/parallel"
	"gorm.io/gorm"

	"github.com/acepanel/panel/v3/internal/request"
	"github.com/acepanel/panel/v3/pkg/db"
)

type DatabaseUser struct {
	ID       uint   `gorm:"primaryKey" json:"id"`
	ServerID uint   `gorm:"not null;default:0;uniqueIndex:idx_database_users_account" json:"server_id"`
	Username string `gorm:"not null;default:'';uniqueIndex:idx_database_users_account" json:"username"`
	Password string `gorm:"not null;default:''" json:"password"`
	Host     string `gorm:"not null;default:'';uniqueIndex:idx_database_users_account" json:"host"` // 仅 MySQL，见 DatabaseServer.userHost
	Remark   string `gorm:"not null;default:''" json:"remark"`
	// 以下读自引擎，仅 List、Get 填充
	Missing    bool      `gorm:"-:all" json:"missing"`    // 引擎里没有这个账号
	Privileges []string  `gorm:"-:all" json:"privileges"` // 面板授权的库
	Owned      []string  `gorm:"-:all" json:"owned"`      // 它是属主的库
	Others     []string  `gorm:"-:all" json:"others"`     // 面板不管理的其余授权，引擎原文
	Error      string    `gorm:"-:all" json:"error"`      // 现状没读出来的原因
	CreatedAt  time.Time `json:"created_at"`
	UpdatedAt  time.Time `json:"updated_at"`

	Server *DatabaseServer `gorm:"foreignKey:ServerID;references:ID" json:"server"`
}

func (r *DatabaseUser) BeforeSave(tx *gorm.DB) error {
	return encryptFields(&r.Password)
}

func (r *DatabaseUser) AfterFind(tx *gorm.DB) error {
	return decryptFields(&r.Password)
}

// account 记录对应的引擎账号
func (r *DatabaseUser) account() db.User {
	return db.User{Name: r.Username, Host: r.Host}
}

type DatabaseUserRepo interface {
	// List 只读记录并预加载 Server，服务器已不存在的记录不返回
	List(page, limit uint) ([]*DatabaseUser, int64, error)
	// Find 预加载 Server，服务器已不存在时视为记录不存在
	Find(id uint) (*DatabaseUser, error)
	ListByNames(serverID uint, names []string) ([]*DatabaseUser, error)
	Upsert(user *DatabaseUser) error
	Save(user *DatabaseUser) error
	UpdateRemark(req *request.DatabaseUserUpdateRemark) error
	DeleteByID(id uint) error
	DeleteByServerNames(serverID uint, names []string) error
}

// DatabaseUserUsecase 数据库用户业务用例
type DatabaseUserUsecase struct {
	repo   DatabaseUserRepo
	server DatabaseServerRepo
	t      *gotext.Locale
	log    *slog.Logger
}

func NewDatabaseUserUsecase(
	t *gotext.Locale,
	log *slog.Logger,
	databaseServerRepo DatabaseServerRepo,
	databaseUserRepo DatabaseUserRepo,
) *DatabaseUserUsecase {
	return &DatabaseUserUsecase{
		repo:   databaseUserRepo,
		server: databaseServerRepo,
		t:      t,
		log:    log,
	}
}

// List 读回这一页用户的现状，某台服务器读不出来时它的用户带上原因，不让整页失败
func (uc *DatabaseUserUsecase) List(ctx context.Context, page, limit uint) ([]*DatabaseUser, int64, error) {
	users, total, err := uc.repo.List(page, limit)
	if err != nil {
		return nil, 0, err
	}

	for _, user := range users {
		user.Privileges, user.Owned, user.Others = []string{}, []string{}, []string{}
	}
	// 每台服务器一条连接读完它的一批用户，各服务器并发，连不上的服务器只拖慢自己那一组
	groups := lo.Values(lo.GroupBy(users, func(user *DatabaseUser) uint { return user.ServerID }))
	lop.ForEach(groups, func(group []*DatabaseUser, _ int) {
		if err := uc.fill(ctx, group[0].Server, group); err != nil {
			for _, user := range group {
				user.Error = err.Error()
			}
		}
	})

	return users, total, nil
}

// Get 读回单个用户的现状，读不出来时返回错误
func (uc *DatabaseUserUsecase) Get(ctx context.Context, id uint) (*DatabaseUser, error) {
	user, err := uc.repo.Find(id)
	if err != nil {
		return nil, err
	}
	if err = uc.fill(ctx, user.Server, []*DatabaseUser{user}); err != nil {
		return nil, err
	}

	return user, nil
}

// fill 用一条管理连接读回同一台服务器上一批用户的现状
func (uc *DatabaseUserUsecase) fill(ctx context.Context, server *DatabaseServer, users []*DatabaseUser) error {
	manager, err := uc.server.Manager(ctx, server)
	if err != nil {
		return err
	}
	defer manager.Close()

	states, err := manager.UserStates(ctx, lo.Map(users, func(user *DatabaseUser, _ int) db.User { return user.account() }))
	if err != nil {
		return err
	}
	for i, user := range users {
		state := states[i]
		user.Missing = !state.Exists
		// nil 换成空切片，响应里是 [] 而不是 null
		user.Privileges = append([]string{}, state.Granted...)
		user.Owned = append([]string{}, state.Owned...)
		user.Others = append([]string{}, state.Others...)
	}

	return nil
}

// Exists 面板里是否已有该服务器下的同名用户记录
func (uc *DatabaseUserUsecase) Exists(serverID uint, username string) (bool, error) {
	users, err := uc.repo.ListByNames(serverID, []string{username})
	return len(users) > 0, err
}

func (uc *DatabaseUserUsecase) Create(ctx context.Context, req *request.DatabaseUserCreate) error {
	server, err := uc.server.Find(req.ServerID)
	if err != nil {
		return err
	}
	req.Host = server.userHost(req.Host)

	manager, err := uc.server.Manager(ctx, server)
	if err != nil {
		return err
	}
	defer manager.Close()

	granter, canGrant := manager.(DatabaseGranter)
	if len(req.Privileges) > 0 && !canGrant {
		return errors.New(uc.t.Get("%s does not support database privileges", server.Type))
	}

	// 建用户 → 建库 → 授权 → 落库是一个整体，中途取消会留下没有权限的用户
	ctx = context.WithoutCancel(ctx)
	account := db.User{Name: req.Username, Host: req.Host}

	// 创建用户
	if err = manager.UserCreate(ctx, account, req.Password); err != nil {
		return err
	}

	// 创建数据库并授权
	for name := range slices.Values(req.Privileges) {
		if err = manager.DatabaseCreate(ctx, name); err != nil {
			return err
		}
		if err = granter.Grant(ctx, account, name); err != nil {
			return err
		}
	}

	user := &DatabaseUser{
		ServerID: req.ServerID,
		Username: req.Username,
		Host:     req.Host,
		Password: req.Password,
		Remark:   req.Remark,
	}

	if err = uc.repo.Upsert(user); err != nil {
		return err
	}

	// 记录日志
	uc.log.Info(uc.t.Get("database user created"), slog.String("type", OperationTypeDatabaseUser), slog.Uint64("operator_id", OperatorID(ctx)), slog.Uint64("id", uint64(user.ID)), slog.String("username", req.Username), slog.String("host", req.Host), slog.Uint64("server_id", uint64(req.ServerID)), slog.String("server", server.Name), slog.String("server_type", string(server.Type)), slog.Any("privileges", req.Privileges))

	return nil
}

func (uc *DatabaseUserUsecase) Update(ctx context.Context, req *request.DatabaseUserUpdate) error {
	user, err := uc.repo.Find(req.ID)
	if err != nil {
		return err
	}
	server := user.Server

	manager, err := uc.server.Manager(ctx, server)
	if err != nil {
		return err
	}
	defer manager.Close()

	granter, ok := manager.(DatabaseGranter)
	if !ok {
		return errors.New(uc.t.Get("%s does not support database privileges", server.Type))
	}

	// 改密码 → 撤权 → 重新授权 → 落库是一个整体，中途取消会让面板记录与实际权限不一致
	ctx = context.WithoutCancel(ctx)
	account := user.account()

	// 更新密码
	if req.Password != "" {
		if err = manager.UserPassword(ctx, account, req.Password); err != nil {
			return err
		}
		user.Password = req.Password
	}

	// 撤销被移除的权限，读不回现状时不撤
	if states, statesErr := manager.UserStates(ctx, []db.User{account}); statesErr == nil {
		for name := range slices.Values(states[0].Granted) {
			if !slices.Contains(req.Privileges, name) {
				_ = granter.Revoke(ctx, account, name)
			}
		}
	}

	// 创建数据库并授权
	for name := range slices.Values(req.Privileges) {
		if err = manager.DatabaseCreate(ctx, name); err != nil {
			return err
		}
		if err = granter.Grant(ctx, account, name); err != nil {
			return err
		}
	}

	user.Remark = req.Remark

	if err = uc.repo.Save(user); err != nil {
		return err
	}

	uc.log.Info(uc.t.Get("database user updated"), slog.String("type", OperationTypeDatabaseUser), slog.Uint64("operator_id", OperatorID(ctx)), slog.Uint64("id", uint64(user.ID)), slog.String("username", user.Username), slog.String("host", user.Host), slog.Uint64("server_id", uint64(user.ServerID)), slog.String("server", server.Name), slog.Bool("password_changed", req.Password != ""), slog.Any("privileges", req.Privileges))

	return nil
}

func (uc *DatabaseUserUsecase) UpdateRemark(ctx context.Context, req *request.DatabaseUserUpdateRemark) error {
	user, err := uc.repo.Find(req.ID)
	if err != nil {
		return err
	}

	if err = uc.repo.UpdateRemark(req); err != nil {
		return err
	}

	uc.log.Info(uc.t.Get("database user remark updated"), slog.String("type", OperationTypeDatabaseUser), slog.Uint64("operator_id", OperatorID(ctx)), slog.Uint64("id", uint64(req.ID)), slog.String("username", user.Username), slog.Uint64("server_id", uint64(user.ServerID)), slog.String("remark", req.Remark))

	return nil
}

func (uc *DatabaseUserUsecase) Delete(ctx context.Context, id uint) error {
	user, err := uc.repo.Find(id)
	if err != nil {
		return err
	}
	server := user.Server

	manager, err := uc.server.Manager(ctx, server)
	if err != nil {
		return err
	}
	defer manager.Close()

	// 删引擎用户 → 删面板记录是一个整体，中途取消会让面板记录已删而引擎里的用户残留
	ctx = context.WithoutCancel(ctx)

	_ = manager.UserDrop(ctx, user.account())

	if err = uc.repo.DeleteByID(id); err != nil {
		return err
	}

	// 记录日志
	uc.log.Warn(uc.t.Get("database user deleted"), slog.String("type", OperationTypeDatabaseUser), slog.Uint64("operator_id", OperatorID(ctx)), slog.Uint64("id", uint64(id)), slog.String("username", user.Username), slog.String("host", user.Host), slog.Uint64("server_id", uint64(user.ServerID)), slog.String("server", server.Name))

	return nil
}

func (uc *DatabaseUserUsecase) DeleteByNames(ctx context.Context, serverID uint, names []string) error {
	server, err := uc.server.Find(serverID)
	if err != nil {
		return err
	}

	manager, err := uc.server.Manager(ctx, server)
	if err != nil {
		return err
	}
	defer manager.Close()

	ctx = context.WithoutCancel(ctx)

	switch server.Type {
	case DatabaseTypeMysql:
		users, err := uc.repo.ListByNames(serverID, names)
		if err != nil {
			return err
		}
		for name := range slices.Values(names) {
			host := "localhost"
			for u := range slices.Values(users) {
				if u.Username == name {
					host = u.Host
					break
				}
			}
			_ = manager.UserDrop(ctx, db.User{Name: name, Host: host})
		}
	case DatabaseTypePostgresql, DatabaseTypeClickHouse:
		for name := range slices.Values(names) {
			_ = manager.UserDrop(ctx, db.User{Name: name})
		}
	default:
	}

	return uc.repo.DeleteByServerNames(serverID, names)
}
