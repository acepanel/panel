package data

import (
	"context"
	"errors"
	"fmt"
	"os"

	"gorm.io/gorm"

	"github.com/acepanel/panel/v3/internal/app"
	"github.com/acepanel/panel/v3/internal/biz"
	"github.com/acepanel/panel/v3/internal/request"
	"github.com/acepanel/panel/v3/pkg/db"
	"github.com/acepanel/panel/v3/pkg/tools"
)

var (
	_ biz.DatabaseManager   = (*db.MySQL)(nil)
	_ biz.DatabaseGranter   = (*db.MySQL)(nil)
	_ biz.DatabaseManager   = (*db.Postgres)(nil)
	_ biz.DatabaseOwner     = (*db.Postgres)(nil)
	_ biz.DatabaseCommenter = (*db.Postgres)(nil)
	_ biz.DatabaseManager   = (*db.ClickHouse)(nil)
	_ biz.DatabaseGranter   = (*db.ClickHouse)(nil)
	_ biz.DatabaseManager   = (*db.MongoDB)(nil)
	_ biz.DatabaseGranter   = (*db.MongoDB)(nil)
)

type databaseServerRepo struct {
	db *gorm.DB
}

func NewDatabaseServerRepo(db *gorm.DB) biz.DatabaseServerRepo {
	return &databaseServerRepo{
		db: db,
	}
}

func (r *databaseServerRepo) List(page, limit uint) ([]*biz.DatabaseServer, int64, error) {
	servers := make([]*biz.DatabaseServer, 0)
	var total int64
	err := r.db.Model(&biz.DatabaseServer{}).Order("id desc").Count(&total).Offset(int((page - 1) * limit)).Limit(int(limit)).Find(&servers).Error
	return servers, total, err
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

func (r *databaseServerRepo) Create(server *biz.DatabaseServer) error {
	return r.db.Create(server).Error
}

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
	return r.db.Transaction(func(tx *gorm.DB) error {
		if err := tx.Where("server_id = ?", id).Delete(&biz.DatabaseUser{}).Error; err != nil {
			return err
		}
		return tx.Where("id = ?", id).Delete(&biz.DatabaseServer{}).Error
	})
}

// ListUsers 查询指定服务器的本地用户记录
func (r *databaseServerRepo) ListUsers(serverID uint) ([]*biz.DatabaseUser, error) {
	users := make([]*biz.DatabaseUser, 0)
	if err := r.db.Where("server_id = ?", serverID).Find(&users).Error; err != nil {
		return nil, err
	}

	return users, nil
}

func (r *databaseServerRepo) CreateUser(user *biz.DatabaseUser) error {
	return r.db.Create(user).Error
}

// Manager 获取库与账号的管理句柄
func (r *databaseServerRepo) Manager(ctx context.Context, server *biz.DatabaseServer) (biz.DatabaseManager, error) {
	return newManager(ctx, server)
}

// CheckServer 建立一次连接以探测连通性
func (r *databaseServerRepo) CheckServer(ctx context.Context, server *biz.DatabaseServer) error {
	switch server.Type {
	case biz.DatabaseTypeRedis:
		redis, err := db.NewRedis(ctx, server.Username, server.Password, server.Address(), server.TLSMode())
		if err != nil {
			return err
		}
		redis.Close()
	case biz.DatabaseTypeElasticsearch:
		es, err := db.NewElasticsearch(ctx, server.Address(), server.Username, server.Password, server.TLSMode())
		if err != nil {
			return err
		}
		es.Close()
	case biz.DatabaseTypeMongoDB:
		return db.NewMongoDB(server.Username, server.Password, server.Address(), server.TLSMode()).Ping(ctx)
	case biz.DatabaseTypeSQLite:
		// 打开不存在的路径会建出空库
		info, err := os.Stat(server.Host)
		if err != nil {
			return err
		}
		if !info.Mode().IsRegular() {
			return fmt.Errorf("%s is not a regular file", server.Host)
		}
	default:
		manager, err := newManager(ctx, server)
		if err != nil {
			return err
		}
		manager.Close()
	}

	return nil
}

// newManager 出错时须返回 nil 接口
func newManager(ctx context.Context, server *biz.DatabaseServer) (biz.DatabaseManager, error) {
	switch server.Type {
	case biz.DatabaseTypeMysql:
		// skip-name-resolve 下 TCP 匹配不到 root@localhost
		if server.Name == "local_mysql" {
			if sock := db.MySQLSocket(app.Root); sock != "" {
				if mysql, err := db.NewMySQL(ctx, server.Username, server.Password, sock, db.TLSDisabled, "unix"); err == nil {
					return mysql, nil
				}
			}
		}
		mysql, err := db.NewMySQL(ctx, server.Username, server.Password, server.Address(), server.TLSMode())
		if err != nil {
			return nil, err
		}
		return mysql, nil
	case biz.DatabaseTypePostgresql:
		postgres, err := db.NewPostgres(ctx, server.Username, server.Password, tools.UnwrapIPv6(server.Host), server.Port, server.TLSMode())
		if err != nil {
			return nil, err
		}
		return postgres, nil
	case biz.DatabaseTypeClickHouse:
		clickhouse, err := db.NewClickHouse(ctx, server.Username, server.Password, server.Address(), server.TLSMode())
		if err != nil {
			return nil, err
		}
		return clickhouse, nil
	case biz.DatabaseTypeMongoDB:
		return db.NewMongoDB(server.Username, server.Password, server.Address(), server.TLSMode()), nil
	default:
		return nil, fmt.Errorf("database type %s: %w", server.Type, errors.ErrUnsupported)
	}
}
