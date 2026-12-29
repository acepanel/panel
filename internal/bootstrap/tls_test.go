package bootstrap

import (
	"os"
	"path/filepath"
	"testing"

	"github.com/libtnb/assert/check"
	"github.com/libtnb/assert/must"
	"github.com/libtnb/sqlite"
	"gorm.io/gorm"

	"github.com/acepanel/panel/v3/internal/biz"
	"github.com/acepanel/panel/v3/pkg/config"
	"github.com/acepanel/panel/v3/pkg/tlscert"
)

func TestPanelTLSUpgrade(t *testing.T) {
	db, err := gorm.Open(sqlite.Open(":memory:"))
	must.NoError(t, err)
	sqlDB, err := db.DB()
	must.NoError(t, err)
	t.Cleanup(func() { _ = sqlDB.Close() })
	must.NoError(t, db.AutoMigrate(&biz.UserSession{}))

	dir := t.TempDir()
	crt, key := filepath.Join(dir, "cert.pem"), filepath.Join(dir, "cert.key")
	conf := config.HTTPConfig{TLS: "off", BindDomain: []string{"panel.test"}}
	must.NoError(t, db.Create(&biz.UserSession{Token: "old"}).Error)
	must.NoError(t, preparePanelTLS(&conf, db, crt, key))
	check.Equal(t, conf.TLS, "self-signed")
	var count int64
	must.NoError(t, db.Model(&biz.UserSession{}).Count(&count).Error)
	check.Zero(t, count)
	first, err := tlscert.LoadPair(crt, key)
	must.NoError(t, err)
	check.NoError(t, first.Leaf.VerifyHostname("panel.test"))

	must.NoError(t, db.Create(&biz.UserSession{Token: "new"}).Error)
	must.NoError(t, preparePanelTLS(&conf, db, crt, key))
	second, err := tlscert.LoadPair(crt, key)
	must.NoError(t, err)
	check.True(t, first.Leaf.Equal(second.Leaf))
	check.NoError(t, db.Where("token = ?", "new").First(&biz.UserSession{}).Error)

	must.NoError(t, os.WriteFile(key, []byte("broken"), 0600))
	conf.TLS = "custom"
	check.Error(t, preparePanelTLS(&conf, db, crt, key))
	got, err := os.ReadFile(key)
	must.NoError(t, err)
	check.Equal(t, string(got), "broken")
}
