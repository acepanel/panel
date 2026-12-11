package migration

import (
	"testing"

	"github.com/libtnb/assert/check"
	"github.com/libtnb/assert/must"
	"github.com/libtnb/sqlite"
	"github.com/samber/lo"
	"gorm.io/gorm"

	"github.com/acepanel/panel/v3/internal/app"
	"github.com/acepanel/panel/v3/internal/biz"
)

// 规范 host 后指向同一账号的记录只留一条，再建唯一索引；重跑不出错
func TestNormalizeDatabaseUsers(t *testing.T) {
	// 密码落库前会用 app.Key 加密
	app.Key = "0123456789abcdef0123456789abcdef"
	db, err := gorm.Open(sqlite.Open("file::memory:"), &gorm.Config{SkipDefaultTransaction: true})
	must.NoError(t, err)
	// file::memory: 每连接独立库，和面板库一样用单连接
	sqlDB, err := db.DB()
	must.NoError(t, err)
	sqlDB.SetMaxOpenConns(1)
	must.NoError(t, db.AutoMigrate(&biz.DatabaseServer{}, &biz.DatabaseUser{}))
	// 存量库还没有唯一索引
	must.NoError(t, db.Migrator().DropIndex(&biz.DatabaseUser{}, "idx_database_users_account"))

	servers := []*biz.DatabaseServer{
		{Name: "pg", Type: biz.DatabaseTypePostgresql},
		{Name: "mysql", Type: biz.DatabaseTypeMysql},
		{Name: "ch", Type: biz.DatabaseTypeClickHouse},
	}
	must.NoError(t, db.Create(servers).Error)
	pg, mysql, ch := servers[0].ID, servers[1].ID, servers[2].ID

	users := []*biz.DatabaseUser{
		{ServerID: pg, Username: "pg_user", Host: "localhost", Password: "p1"},
		{ServerID: mysql, Username: "app", Host: "%"},
		{ServerID: mysql, Username: "app", Password: "p2"},
		{ServerID: ch, Username: "ch_user", Host: "localhost", Password: "p3"},
		{ServerID: ch, Username: "ch_user", Password: "p4"},
		{ServerID: mysql, Username: "web", Host: "localhost", Password: "p5"},
	}
	for _, user := range users {
		must.NoError(t, db.Create(user).Error)
	}

	type row struct {
		ID       uint
		Host     string
		Password string
	}
	rows := func() []row {
		var got []*biz.DatabaseUser
		must.NoError(t, db.Order("id").Find(&got).Error)
		return lo.Map(got, func(user *biz.DatabaseUser, _ int) row {
			return row{ID: user.ID, Host: user.Host, Password: user.Password}
		})
	}
	want := []row{
		{ID: users[0].ID, Host: "", Password: "p1"},
		// 有密码的优先于 id 小的
		{ID: users[2].ID, Host: "%", Password: "p2"},
		// 都有密码时留 id 小的
		{ID: users[3].ID, Host: "", Password: "p3"},
		{ID: users[5].ID, Host: "localhost", Password: "p5"},
	}

	must.NoError(t, normalizeDatabaseUsers(db))
	check.DeepEqual(t, rows(), want)
	check.True(t, db.Migrator().HasIndex(&biz.DatabaseUser{}, "idx_database_users_account"))
	check.Error(t, db.Create(&biz.DatabaseUser{ServerID: mysql, Username: "web", Host: "localhost"}).Error)

	must.NoError(t, normalizeDatabaseUsers(db))
	check.DeepEqual(t, rows(), want)
}
