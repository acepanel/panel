package data

import (
	"testing"

	"github.com/leonelquinteros/gotext"
	"github.com/libtnb/assert/check"
	"github.com/libtnb/assert/must"
	"github.com/libtnb/sqlite"
	"github.com/samber/lo"
	"gorm.io/gorm"

	"github.com/acepanel/panel/v3/internal/biz"
	"github.com/acepanel/panel/v3/pkg/api"
)

func TestAppPreCheckPending(t *testing.T) {
	db, err := gorm.Open(sqlite.Open("file::memory:"), &gorm.Config{SkipDefaultTransaction: true})
	must.NoError(t, err)
	must.NoError(t, db.AutoMigrate(&biz.App{}))
	repo := &appRepo{t: gotext.NewLocale("", "en"), db: db}

	apache := &api.App{Slug: "apache", Name: "Apache", Depends: `let c = find(["nginx", "openresty"], # in installed); c == nil ? "ok" : "can't coexist with " + c`}
	phpmyadmin := &api.App{Slug: "phpmyadmin", Name: "phpMyAdmin", Depends: `("nginx" in installed || "openresty" in installed) ? "ok" : "requires a Web server"`}

	check.NoError(t, repo.PreCheck(apache, nil, nil))
	check.ErrorContains(t, repo.PreCheck(apache, nil, []string{"openresty"}), "can't coexist with openresty")
	check.ErrorContains(t, repo.PreCheck(phpmyadmin, nil, []string{"openresty"}), "requires a Web server")

	must.NoError(t, db.Create(&biz.App{Slug: "openresty"}).Error)
	check.NoError(t, repo.PreCheck(phpmyadmin, nil, nil))
	check.ErrorContains(t, repo.PreCheck(apache, nil, nil), "can't coexist with openresty")
}

func TestAppUpdateShowOrder(t *testing.T) {
	db, err := gorm.Open(sqlite.Open("file::memory:"), &gorm.Config{SkipDefaultTransaction: true})
	must.NoError(t, err)
	// file::memory: 每连接独立库
	sqlDB, err := db.DB()
	must.NoError(t, err)
	sqlDB.SetMaxOpenConns(1)
	must.NoError(t, db.AutoMigrate(&biz.App{}))
	repo := &appRepo{db: db}
	shown := func() []string {
		apps, err := repo.ListHomeShow()
		must.NoError(t, err)
		return lo.Map(apps, func(item *biz.App, _ int) string { return item.Slug })
	}

	for _, slug := range []string{"redis", "nginx", "docker"} {
		must.NoError(t, db.Create(&biz.App{Slug: slug}).Error)
	}
	for _, slug := range []string{"nginx", "docker", "redis"} {
		must.NoError(t, repo.UpdateShow(slug, true))
	}
	check.DeepEqual(t, shown(), []string{"nginx", "docker", "redis"})

	must.NoError(t, repo.UpdateOrder([]string{"redis", "nginx", "docker"}))
	must.NoError(t, repo.UpdateShow("redis", true))
	check.DeepEqual(t, shown(), []string{"redis", "nginx", "docker"})

	must.NoError(t, repo.UpdateShow("redis", false))
	must.NoError(t, repo.UpdateShow("redis", true))
	check.DeepEqual(t, shown(), []string{"nginx", "docker", "redis"})
}
