package data

import (
	"context"
	"fmt"

	lop "github.com/samber/lo/parallel"
	"gorm.io/gorm"

	"github.com/acepanel/panel/v3/internal/app"
	"github.com/acepanel/panel/v3/internal/biz"
	"github.com/acepanel/panel/v3/internal/request"
	"github.com/acepanel/panel/v3/pkg/db"
)

type databaseServerRepo struct {
	db *gorm.DB
}

func NewDatabaseServerRepo(db *gorm.DB) biz.DatabaseServerRepo {
	return &databaseServerRepo{
		db: db,
	}
}

func (r *databaseServerRepo) List(
	ctx context.Context,
	page, limit uint,
	typ string,
) ([]*biz.DatabaseServer, int64, error) {
	databaseServer := make([]*biz.DatabaseServer, 0)
	var total int64
	query := r.db.Model(&biz.DatabaseServer{}).Order("id desc")
	if typ != "" {
		query = query.Where("type = ?", typ)
	}
	err := query.Count(&total).Offset(int((page - 1) * limit)).Limit(int(limit)).Find(&databaseServer).Error

	// 并发探测
	lop.ForEach(databaseServer, func(server *biz.DatabaseServer, _ int) {
		r.CheckServer(ctx, server)
	})

	return databaseServer, total, err
}

func (r *databaseServerRepo) All(typ string) ([]*biz.DatabaseServer, error) {
	servers := make([]*biz.DatabaseServer, 0)
	query := r.db.Order("id desc")
	if typ != "" {
		query = query.Where("type = ?", typ)
	}
	err := query.Find(&servers).Error
	return servers, err
}

func (r *databaseServerRepo) Get(ctx context.Context, id uint) (*biz.DatabaseServer, error) {
	databaseServer, err := r.Find(id)
	if err != nil {
		return nil, err
	}

	r.CheckServer(ctx, databaseServer)

	return databaseServer, nil
}

func (r *databaseServerRepo) Find(id uint) (*biz.DatabaseServer, error) {
	server := new(biz.DatabaseServer)
	if err := r.db.Where("id = ?", id).First(server).Error; err != nil {
		return nil, err
	}

	return server, nil
}

func (r *databaseServerRepo) FindByName(name string) (*biz.DatabaseServer, error) {
	server := new(biz.DatabaseServer)
	if err := r.db.Where("name = ?", name).First(server).Error; err != nil {
		return nil, err
	}

	return server, nil
}

// Create 创建服务器记录
func (r *databaseServerRepo) Create(server *biz.DatabaseServer) error {
	return r.db.Create(server).Error
}

// Save 保存服务器记录
func (r *databaseServerRepo) Save(server *biz.DatabaseServer) error {
	return r.db.Save(server).Error
}

func (r *databaseServerRepo) UpdateRemark(req *request.DatabaseServerUpdateRemark) error {
	return r.db.Model(&biz.DatabaseServer{}).Where("id = ?", req.ID).Update("remark", req.Remark).Error
}

func (r *databaseServerRepo) UpdatePassword(name string, password string) error {
	server, err := r.FindByName(name)
	if err != nil {
		return err
	}

	server.Password = password

	return r.db.Save(server).Error
}

func (r *databaseServerRepo) UpdatePort(name string, port uint) error {
	return r.db.Model(&biz.DatabaseServer{}).Where("name = ?", name).Update("port", port).Error
}

func (r *databaseServerRepo) Delete(id uint) error {
	// 只删面板里的用户记录，不动数据库里的实际用户
	if err := r.db.Where("server_id = ?", id).Delete(&biz.DatabaseUser{}).Error; err != nil {
		return err
	}

	return r.db.Where("id = ?", id).Delete(&biz.DatabaseServer{}).Error
}

// ListUsers 查询指定服务器的本地用户记录
func (r *databaseServerRepo) ListUsers(serverID uint) ([]*biz.DatabaseUser, error) {
	users := make([]*biz.DatabaseUser, 0)
	if err := r.db.Where("server_id = ?", serverID).Find(&users).Error; err != nil {
		return nil, err
	}

	return users, nil
}

// CreateUser 创建同步用户记录
func (r *databaseServerRepo) CreateUser(user *biz.DatabaseUser) error {
	return r.db.Create(user).Error
}

// Manager 获取库与账号的管理句柄
func (r *databaseServerRepo) Manager(ctx context.Context, server *biz.DatabaseServer) (biz.DatabaseManager, error) {
	return newManager(ctx, server)
}

// CheckServer 检查服务器连接，ctx 取消时立即放弃探测
func (r *databaseServerRepo) CheckServer(ctx context.Context, server *biz.DatabaseServer) bool {
	switch server.Type {
	case biz.DatabaseTypeMysql, biz.DatabaseTypePostgresql, biz.DatabaseTypeClickHouse:
		manager, err := newManager(ctx, server)
		if err == nil {
			manager.Close()
			server.Status = biz.DatabaseServerStatusValid
			return true
		}
	case biz.DatabaseTypeRedis:
		redis, err := db.NewRedis(ctx, server.Username, server.Password, fmt.Sprintf("%s:%d", server.Host, server.Port))
		if err == nil {
			redis.Close()
			server.Status = biz.DatabaseServerStatusValid
			return true
		}
	case biz.DatabaseTypeMongoDB:
		mongo, err := db.NewMongoDB(ctx, server.Username, server.Password, fmt.Sprintf("%s:%d", server.Host, server.Port))
		if err == nil {
			mongo.Close()
			server.Status = biz.DatabaseServerStatusValid
			return true
		}
	case biz.DatabaseTypeSQLite:
		sqlite, err := db.NewSQLite(ctx, server.Host)
		if err == nil {
			sqlite.Close()
			server.Status = biz.DatabaseServerStatusValid
			return true
		}
	case biz.DatabaseTypeElasticsearch:
		es, err := db.NewElasticsearch(ctx, fmt.Sprintf("%s:%d", server.Host, server.Port), server.Username, server.Password)
		if err == nil {
			es.Close()
			server.Status = biz.DatabaseServerStatusValid
			return true
		}
	}

	server.Status = biz.DatabaseServerStatusInvalid
	return false
}

// 引擎类型与接口的对应由编译器守着
var (
	_ biz.DatabaseManager   = (*db.MySQL)(nil)
	_ biz.DatabaseGranter   = (*db.MySQL)(nil)
	_ biz.DatabaseManager   = (*db.Postgres)(nil)
	_ biz.DatabaseGranter   = (*db.Postgres)(nil)
	_ biz.DatabaseCommenter = (*db.Postgres)(nil)
	_ biz.DatabaseManager   = (*db.ClickHouse)(nil)
	_ biz.DatabaseGranter   = (*db.ClickHouse)(nil)
)

// newManager 按服务器类型构建管理句柄；每个分支先判 err，否则 nil 指针会被装进非 nil 的接口
func newManager(ctx context.Context, server *biz.DatabaseServer) (biz.DatabaseManager, error) {
	switch server.Type {
	case biz.DatabaseTypeMysql:
		// 本地 MySQL 优先使用 unix socket 连接：开启 skip-name-resolve 后 TCP 127.0.0.1 无法反解为 localhost，默认的 root@localhost 账户会匹配失败
		if sock := localMySQLSocket(server.Host); sock != "" {
			if mysql, err := db.NewMySQL(ctx, server.Username, server.Password, sock, "unix"); err == nil {
				return mysql, nil
			}
		}
		mysql, err := db.NewMySQL(ctx, server.Username, server.Password, fmt.Sprintf("%s:%d", server.Host, server.Port))
		if err != nil {
			return nil, err
		}
		return mysql, nil
	case biz.DatabaseTypePostgresql:
		postgres, err := db.NewPostgres(ctx, server.Username, server.Password, server.Host, server.Port)
		if err != nil {
			return nil, err
		}
		return postgres, nil
	case biz.DatabaseTypeClickHouse:
		clickhouse, err := db.NewClickHouse(ctx, server.Username, server.Password, fmt.Sprintf("%s:%d", server.Host, server.Port))
		if err != nil {
			return nil, err
		}
		return clickhouse, nil
	default:
		return nil, fmt.Errorf("unsupported database type: %s", server.Type)
	}
}

// localMySQLSocket 返回本地 MySQL 的 unix socket 路径，非本地或未探测到返回空
func localMySQLSocket(host string) string {
	if host != "127.0.0.1" && host != "localhost" && host != "::1" {
		return ""
	}
	return db.MySQLSocket(app.Root)
}
