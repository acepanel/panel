package data

import (
	"testing"

	"github.com/leonelquinteros/gotext"
	"github.com/libtnb/assert/check"
	"github.com/libtnb/assert/must"
	"github.com/libtnb/sqlite"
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
	// 排队中的互斥应用同样拦截
	check.ErrorContains(t, repo.PreCheck(apache, nil, []string{"openresty"}), "can't coexist with openresty")
	// 排队中的依赖还没装好，不算满足
	check.ErrorContains(t, repo.PreCheck(phpmyadmin, nil, []string{"openresty"}), "requires a Web server")

	must.NoError(t, db.Create(&biz.App{Slug: "openresty"}).Error)
	check.NoError(t, repo.PreCheck(phpmyadmin, nil, nil))
	check.ErrorContains(t, repo.PreCheck(apache, nil, nil), "can't coexist with openresty")
}
