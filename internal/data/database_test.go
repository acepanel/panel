package data

import (
	"testing"
	"time"

	"github.com/libtnb/assert/check"
	"github.com/libtnb/assert/must"
	"github.com/libtnb/sqlite"
	"gorm.io/gorm"

	"github.com/acepanel/panel/v3/internal/app"
	"github.com/acepanel/panel/v3/internal/biz"
	"github.com/acepanel/panel/v3/internal/request"
)

func newDatabaseDBForTest(t *testing.T) *gorm.DB {
	t.Helper()
	// 密码落库前会用 app.Key 加密
	app.Key = "0123456789abcdef0123456789abcdef"
	db, err := gorm.Open(sqlite.Open("file::memory:"), &gorm.Config{SkipDefaultTransaction: true})
	must.NoError(t, err)
	must.NoError(t, db.AutoMigrate(&biz.DatabaseServer{}, &biz.DatabaseUser{}))
	must.NoError(t, db.Create(&biz.DatabaseServer{Name: "local_mysql", Type: biz.DatabaseTypeMysql, Password: "old"}).Error)
	return db
}

// 同一 (server_id, username, host) 重复 Upsert 只更新已有记录，不新增
func TestDatabaseUserUpsert(t *testing.T) {
	repo := &databaseUserRepo{db: newDatabaseDBForTest(t)}

	first := &biz.DatabaseUser{ServerID: 1, Username: "app", Host: "localhost", Password: "old", Remark: "a"}
	must.NoError(t, repo.Upsert(first))
	must.NotZero(t, first.ID)

	second := &biz.DatabaseUser{ServerID: 1, Username: "app", Host: "localhost", Password: "new", Remark: "b"}
	must.NoError(t, repo.Upsert(second))
	check.Equal(t, second.ID, first.ID)

	// 空 host 也是键的一部分，不能并到同名的其他 host 上
	other := &biz.DatabaseUser{ServerID: 1, Username: "app", Password: "any"}
	must.NoError(t, repo.Upsert(other))
	check.NotEqual(t, other.ID, first.ID)

	users, err := repo.ListByNames(1, []string{"app"})
	must.NoError(t, err)
	must.Len(t, users, 2)
	for _, user := range users {
		if user.ID == first.ID {
			check.Equal(t, user.Password, "new")
			check.Equal(t, user.Remark, "b")
			check.False(t, user.CreatedAt.IsZero())
		}
	}
}

// 改备注只动 remark 列，不连数据库，密码原样保留
func TestDatabaseUserUpdateRemark(t *testing.T) {
	repo := &databaseUserRepo{db: newDatabaseDBForTest(t)}

	user := &biz.DatabaseUser{ServerID: 1, Username: "app", Host: "localhost", Password: "secret", Remark: "a"}
	must.NoError(t, repo.Upsert(user))
	must.NoError(t, repo.UpdateRemark(&request.DatabaseUserUpdateRemark{ID: user.ID, Remark: "b"}))

	found, err := repo.Find(user.ID)
	must.NoError(t, err)
	check.Equal(t, found.Remark, "b")
	check.Equal(t, found.Password, "secret")

	_, err = repo.Find(user.ID + 1)
	check.ErrorIs(t, err, gorm.ErrRecordNotFound)
}

// 列表和单条都带上解密后的服务器记录，服务器已不存在的记录不返回
func TestDatabaseUserListWithServer(t *testing.T) {
	db := newDatabaseDBForTest(t)
	repo := &databaseUserRepo{db: db}

	must.NoError(t, repo.Upsert(&biz.DatabaseUser{ServerID: 1, Username: "a", Host: "%"}))
	must.NoError(t, repo.Upsert(&biz.DatabaseUser{ServerID: 1, Username: "b", Host: "%"}))
	orphan := &biz.DatabaseUser{ServerID: 9, Username: "c"}
	must.NoError(t, repo.Upsert(orphan))

	users, total, err := repo.List(1, 1)
	must.NoError(t, err)
	check.Equal(t, total, int64(2))
	must.Len(t, users, 1)
	check.Equal(t, users[0].Username, "b")
	must.NotNil(t, users[0].Server)
	check.Equal(t, users[0].Server.Password, "old")

	found, err := repo.Find(users[0].ID)
	must.NoError(t, err)
	must.NotNil(t, found.Server)
	check.Equal(t, found.Server.Name, "local_mysql")

	_, err = repo.Find(orphan.ID)
	check.ErrorIs(t, err, gorm.ErrRecordNotFound)
}

// 主查询之后、Preload 之前有人删掉服务器，读出的 Server 也不能是 nil
func TestDatabaseUserServerDeletedDuringRead(t *testing.T) {
	reads := map[string]func(repo *databaseUserRepo) ([]*biz.DatabaseUser, error){
		"list": func(repo *databaseUserRepo) ([]*biz.DatabaseUser, error) {
			users, _, err := repo.List(1, 20)
			return users, err
		},
		"find": func(repo *databaseUserRepo) ([]*biz.DatabaseUser, error) {
			user, err := repo.Find(1)
			return []*biz.DatabaseUser{user}, err
		},
	}
	for name, read := range reads {
		t.Run(name, func(t *testing.T) {
			db := newDatabaseDBForTest(t)
			sqlDB, err := db.DB()
			must.NoError(t, err)
			sqlDB.SetMaxOpenConns(1) // 与面板一致，内存库的每条新连接都是空库
			must.NoError(t, db.Create(&biz.DatabaseUser{ServerID: 1, Username: "app"}).Error)

			deleted := make(chan error, 1)
			injected := false
			must.NoError(t, db.Callback().Query().After("gorm:query").Before("gorm:preload").Register("test:delete_server", func(tx *gorm.DB) {
				if _, isCount := tx.Statement.Dest.(*int64); injected || isCount || tx.Statement.Table != "database_users" {
					return
				}
				injected = true
				waits := sqlDB.Stats().WaitCount
				go func() { deleted <- (&databaseServerRepo{db: db}).Delete(1) }()
				// 删除要么已经完成，要么在排队等连接
				for len(deleted) == 0 && sqlDB.Stats().WaitCount == waits {
					time.Sleep(time.Millisecond)
				}
			}))

			users, err := read(&databaseUserRepo{db: db})
			must.NoError(t, err)
			must.True(t, injected)
			must.Len(t, users, 1)
			check.NotNil(t, users[0].Server)
			must.NoError(t, <-deleted)
		})
	}
}

// 改密要经过加密钩子，库里不能留明文
func TestDatabaseServerUpdatePassword(t *testing.T) {
	db := newDatabaseDBForTest(t)
	repo := &databaseServerRepo{db: db}

	must.NoError(t, repo.UpdatePassword("local_mysql", "new"))

	var stored string
	must.NoError(t, db.Table("database_servers").Where("name = ?", "local_mysql").Pluck("password", &stored).Error)
	check.NotEqual(t, stored, "new")

	server, err := repo.FindByName("local_mysql")
	must.NoError(t, err)
	check.Equal(t, server.Password, "new")

	check.ErrorIs(t, repo.UpdatePassword("missing", "new"), gorm.ErrRecordNotFound)

	// 库里已有的明文密码照样能读出来
	must.NoError(t, db.Table("database_servers").Where("name = ?", "local_mysql").Update("password", "plain").Error)
	server, err = repo.FindByName("local_mysql")
	must.NoError(t, err)
	check.Equal(t, server.Password, "plain")
}
