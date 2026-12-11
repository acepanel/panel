package data

import (
	"gorm.io/gorm"

	"github.com/acepanel/panel/v3/internal/biz"
	"github.com/acepanel/panel/v3/internal/request"
)

type databaseUserRepo struct {
	db *gorm.DB
}

func NewDatabaseUserRepo(db *gorm.DB) biz.DatabaseUserRepo {
	return &databaseUserRepo{
		db: db,
	}
}

func (r *databaseUserRepo) List(page, limit uint) ([]*biz.DatabaseUser, int64, error) {
	users := make([]*biz.DatabaseUser, 0)
	var total int64
	err := r.withServer(func(tx *gorm.DB) error {
		return tx.Order("id desc").Count(&total).Offset(int((page - 1) * limit)).Limit(int(limit)).Find(&users).Error
	})
	return users, total, err
}

func (r *databaseUserRepo) Find(id uint) (*biz.DatabaseUser, error) {
	user := new(biz.DatabaseUser)
	if err := r.withServer(func(tx *gorm.DB) error {
		return tx.Where("id = ?", id).First(user).Error
	}); err != nil {
		return nil, err
	}

	return user, nil
}

// withServer 预加载服务器并跳过服务器已不存在的记录，读出的 Server 恒非空
func (r *databaseUserRepo) withServer(query func(tx *gorm.DB) error) error {
	// Preload 是主查询之后的另一条语句，不在同一事务里时中间删掉的服务器会读成 nil
	return r.db.Transaction(func(tx *gorm.DB) error {
		return query(tx.Model(&biz.DatabaseUser{}).Preload("Server").Where("server_id IN (?)", tx.Model(&biz.DatabaseServer{}).Select("id")))
	})
}

// ListByNames 查询指定服务器下匹配用户名的用户记录
func (r *databaseUserRepo) ListByNames(serverID uint, names []string) ([]*biz.DatabaseUser, error) {
	users := make([]*biz.DatabaseUser, 0)
	if err := r.db.Where("server_id = ? AND username IN ?", serverID, names).Find(&users).Error; err != nil {
		return nil, err
	}

	return users, nil
}

// Upsert 按 (server_id, username, host) 创建或更新用户记录（FirstOrInit + Save，非原子保留）
func (r *databaseUserRepo) Upsert(user *biz.DatabaseUser) error {
	// 条件用 map：结构体条件会跳过空 host，从而匹配到同名的其他 host
	key := map[string]any{"server_id": user.ServerID, "username": user.Username, "host": user.Host}
	record := new(biz.DatabaseUser)
	if err := r.db.Where(key).FirstOrInit(record).Error; err != nil {
		return err
	}

	record.Password = user.Password
	record.Remark = user.Remark
	if err := r.db.Save(record).Error; err != nil {
		return err
	}
	user.ID = record.ID

	return nil
}

// Save 保存用户记录
func (r *databaseUserRepo) Save(user *biz.DatabaseUser) error {
	return r.db.Omit("Server").Save(user).Error
}

func (r *databaseUserRepo) UpdateRemark(req *request.DatabaseUserUpdateRemark) error {
	return r.db.Model(&biz.DatabaseUser{}).Where("id = ?", req.ID).Update("remark", req.Remark).Error
}

// DeleteByID 按 ID 删除用户记录
func (r *databaseUserRepo) DeleteByID(id uint) error {
	return r.db.Where("id = ?", id).Delete(&biz.DatabaseUser{}).Error
}

// DeleteByServerNames 按服务器与用户名删除用户记录
func (r *databaseUserRepo) DeleteByServerNames(serverID uint, names []string) error {
	return r.db.Where("server_id = ? AND username IN ?", serverID, names).Delete(&biz.DatabaseUser{}).Error
}
