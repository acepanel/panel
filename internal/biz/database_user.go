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

	manager, err := uc.server.Manager(ctx, server)
	if err != nil {
		return err
	}
	defer manager.Close()

	// 建账号 → 落记录 → 建库授权是一个整体，中途取消会留下没有权限的账号
	_, err = uc.create(context.WithoutCancel(ctx), server, manager, req)
	return err
}

// create 建账号、立刻落记录、再授权，返回规范化后的账号；建库流程与它共用同一个管理句柄
func (uc *DatabaseUserUsecase) create(ctx context.Context, server *DatabaseServer, manager DatabaseManager, req *request.DatabaseUserCreate) (db.User, error) {
	granter, canGrant := manager.(DatabaseGranter)
	if len(req.Privileges) > 0 && !canGrant {
		return db.User{}, errors.New(uc.t.Get("%s does not support database privileges", server.Type))
	}

	account := db.User{Name: req.Username, Host: server.userHost(req.Host)}
	if err := manager.UserCreate(ctx, account, req.Password); err != nil {
		return db.User{}, err
	}

	// 账号已在引擎里生效，先落记录，后面授权失败时它仍在面板里可见可删
	user := &DatabaseUser{
		ServerID: server.ID,
		Username: account.Name,
		Host:     account.Host,
		Password: req.Password,
		Remark:   req.Remark,
	}
	if err := uc.repo.Upsert(user); err != nil {
		return db.User{}, err
	}

	if err := uc.grant(ctx, manager, granter, account, req.Privileges); err != nil {
		return db.User{}, err
	}

	uc.log.Info(uc.t.Get("database user created"), slog.String("type", OperationTypeDatabaseUser), slog.Uint64("operator_id", OperatorID(ctx)), slog.Uint64("id", uint64(user.ID)), slog.String("username", account.Name), slog.String("host", account.Host), slog.Uint64("server_id", uint64(server.ID)), slog.String("server", server.Name), slog.String("server_type", string(server.Type)), slog.Any("privileges", req.Privileges))

	return account, nil
}

// grant 把库逐个授给账号，不在可管理的库里的先建出来；建库是严格的，系统库在这一步报错
func (uc *DatabaseUserUsecase) grant(ctx context.Context, manager DatabaseManager, granter DatabaseGranter, account db.User, names []string) error {
	if len(names) == 0 {
		return nil
	}

	databases, err := manager.Databases(ctx)
	if err != nil {
		return err
	}
	for _, name := range lo.Uniq(names) {
		if !slices.ContainsFunc(databases, func(database db.Database) bool { return database.Name == name }) {
			if err = manager.DatabaseCreate(ctx, name); err != nil {
				return err
			}
		}
		if err = granter.Grant(ctx, account, name); err != nil {
			return err
		}
	}

	return nil
}

// Update 只执行请求里明确的改密、撤权与授权，不读回现状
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

	granter, canGrant := manager.(DatabaseGranter)
	if (len(req.Grant) > 0 || len(req.Revoke) > 0) && !canGrant {
		return errors.New(uc.t.Get("%s does not support database privileges", server.Type))
	}

	// 改密码 → 落记录 → 撤权 → 授权是一个整体，中途取消会让面板记录与引擎不一致
	ctx = context.WithoutCancel(ctx)
	account := user.account()

	if req.Password != "" {
		if err = manager.UserPassword(ctx, account, req.Password); err != nil {
			return err
		}
		user.Password = req.Password
	}
	user.Remark = req.Remark

	// 密码已在引擎里生效，先落记录，后面撤权或授权失败时记录里仍是新密码
	if err = uc.repo.Save(user); err != nil {
		return err
	}

	for _, name := range lo.Uniq(req.Revoke) {
		if err = granter.Revoke(ctx, account, name); err != nil {
			return err
		}
	}
	if err = uc.grant(ctx, manager, granter, account, req.Grant); err != nil {
		return err
	}

	uc.log.Info(uc.t.Get("database user updated"), slog.String("type", OperationTypeDatabaseUser), slog.Uint64("operator_id", OperatorID(ctx)), slog.Uint64("id", uint64(user.ID)), slog.String("username", user.Username), slog.String("host", user.Host), slog.Uint64("server_id", uint64(user.ServerID)), slog.String("server", server.Name), slog.Bool("password_changed", req.Password != ""), slog.Any("granted", req.Grant), slog.Any("revoked", req.Revoke))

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

// Delete 先删引擎里的账号，删掉了才删面板记录；账号本就不存在时照常删记录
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

	// 删引擎账号 → 删面板记录是一个整体，中途取消会让引擎账号已删而面板记录残留
	ctx = context.WithoutCancel(ctx)

	// 服务器记录自己的连接账号只删面板记录：PostgreSQL 的逐库清理会先删光它的对象，再报当前账号不能删
	if user.Username != server.Username {
		if err = manager.UserDrop(ctx, user.account()); err != nil {
			return err
		}
	}
	if err = uc.repo.DeleteByID(id); err != nil {
		return err
	}

	// 记录日志
	uc.log.Warn(uc.t.Get("database user deleted"), slog.String("type", OperationTypeDatabaseUser), slog.Uint64("operator_id", OperatorID(ctx)), slog.Uint64("id", uint64(id)), slog.String("username", user.Username), slog.String("host", user.Host), slog.Uint64("server_id", uint64(user.ServerID)), slog.String("server", server.Name))

	return nil
}

// DeleteByName 删除面板在该服务器上登记的同名账号，没有登记的不动
func (uc *DatabaseUserUsecase) DeleteByName(ctx context.Context, serverID uint, username string) error {
	users, err := uc.repo.ListByNames(serverID, []string{username})
	if err != nil {
		return err
	}

	errs := make([]error, 0, len(users))
	for _, user := range users {
		errs = append(errs, uc.Delete(ctx, user.ID))
	}

	return errors.Join(errs...)
}
