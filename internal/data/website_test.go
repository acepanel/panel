package data

import (
	"context"
	"errors"
	"os"
	"path/filepath"
	"testing"

	"github.com/leonelquinteros/gotext"
	"github.com/libtnb/assert/check"
	"github.com/libtnb/assert/must"
	"github.com/libtnb/sqlite"
	"gorm.io/gorm"

	"github.com/acepanel/panel/v3/internal/app"
	"github.com/acepanel/panel/v3/internal/biz"
	"github.com/acepanel/panel/v3/internal/request"
	"github.com/acepanel/panel/v3/pkg/cert"
	"github.com/acepanel/panel/v3/pkg/io"
	"github.com/acepanel/panel/v3/pkg/types"
	webservertypes "github.com/acepanel/panel/v3/pkg/webserver/types"
)

type nginxSetting struct{ biz.SettingRepo }

func (nginxSetting) Get(biz.SettingKey, ...string) (string, error)          { return "nginx", nil }
func (nginxSetting) GetBool(biz.SettingKey, ...bool) (bool, error)          { return false, nil }
func (nginxSetting) GetSlice(biz.SettingKey, ...[]string) ([]string, error) { return nil, nil }

// newWebsiteRepoForTest 返回仓库和临时的 demo 站点目录
func newWebsiteRepoForTest(t *testing.T) (*websiteRepo, string) {
	t.Helper()
	root := t.TempDir()
	// TempDir 无法清理带 +i 的 .user.ini
	t.Cleanup(func() { _ = io.Remove(root) })
	oldRoot := app.Root
	app.Root = root
	t.Cleanup(func() { app.Root = oldRoot })

	db, err := gorm.Open(sqlite.Open("file::memory:"), &gorm.Config{SkipDefaultTransaction: true})
	must.NoError(t, err)
	must.NoError(t, db.AutoMigrate(&biz.Cert{}, &biz.Website{}))

	siteDir := filepath.Join(root, "sites", "demo")
	for _, scope := range []string{"site", "shared"} {
		must.NoError(t, os.MkdirAll(filepath.Join(siteDir, "config", scope), 0755))
	}

	return &websiteRepo{t: gotext.NewLocale("", "en"), db: db, setting: nginxSetting{}}, siteDir
}

func TestWebsiteDefaultSite(t *testing.T) {
	repo, _ := newWebsiteRepoForTest(t)
	d, err := repo.dialect()
	must.NoError(t, err)
	site := func(name string, isDefault bool) (*biz.Website, string) {
		t.Helper()
		configDir := filepath.Join(app.Root, "sites", name, "config")
		must.NoError(t, os.MkdirAll(configDir, 0755))
		website := &biz.Website{Name: name, Type: biz.WebsiteTypeStatic, Status: true}
		must.NoError(t, repo.db.Create(website).Error)
		vhost, err := d.NewVhost(configDir)
		must.NoError(t, err)
		must.NoError(t, vhost.SetDefault(isDefault))
		must.NoError(t, vhost.Save())
		return website, filepath.Join(configDir, d.ConfigFile())
	}
	read := func(path string) string {
		t.Helper()
		content, err := io.Read(path)
		must.NoError(t, err)
		return content
	}

	id, err := repo.GetDefaultSite()
	must.NoError(t, err)
	check.Equal(t, id, uint(0))

	holder, holderConf := site("holder", true)
	target, targetConf := site("target", false)
	stale := &biz.Website{Name: "stale", Type: biz.WebsiteTypeStatic, Status: true}
	must.NoError(t, repo.db.Create(stale).Error)
	holderOld, targetOld := read(holderConf), read(targetConf)

	id, err = repo.GetDefaultSite()
	must.NoError(t, err)
	check.Equal(t, id, holder.ID)

	t.Run("rejects missing or stale target", func(t *testing.T) {
		_, err := repo.UpdateDefaultSite(context.Background(), stale.ID+1)
		check.Error(t, err)
		_, err = repo.UpdateDefaultSite(context.Background(), stale.ID)
		check.Error(t, err)
		check.False(t, io.Exists(filepath.Join(app.Root, "sites", stale.Name, "config", d.ConfigFile())))
		check.Equal(t, read(holderConf), holderOld)
	})

	t.Run("restores site configs when built-in default site cannot be written", func(t *testing.T) {
		// 有 nginx 配置目录时会真的 reload nginx
		if io.Exists(filepath.Dir(d.DefaultSiteConf())) {
			t.Skip("本机存在 nginx 配置目录")
		}
		_, err := repo.UpdateDefaultSite(context.Background(), target.ID)
		check.Error(t, err)
		check.Equal(t, read(holderConf), holderOld)
		check.Equal(t, read(targetConf), targetOld)
	})

	t.Run("unsupported web server", func(t *testing.T) {
		repo.setting = apacheSetting{}
		id, err := repo.GetDefaultSite()
		must.NoError(t, err)
		check.Equal(t, id, uint(0))
		_, err = repo.UpdateDefaultSite(context.Background(), target.ID)
		check.Error(t, err)
	})
}

func TestWebsiteUpdateUserIni(t *testing.T) {
	repo, siteDir := newWebsiteRepoForTest(t)
	sitePath := filepath.Join(siteDir, "public")
	subRoot := filepath.Join(sitePath, "web")
	must.NoError(t, os.MkdirAll(subRoot, 0755))
	website := &biz.Website{Name: "demo", Type: biz.WebsiteTypePHP, Status: true, Path: sitePath}
	must.NoError(t, repo.db.Create(website).Error)

	// save 保存并返回 runRoot 下 .user.ini 的内容
	save := func(runRoot string) string {
		t.Helper()
		_, err := repo.Update(context.Background(), &request.WebsiteUpdate{
			ID:          website.ID,
			Listens:     []webservertypes.Listen{{Address: "80"}},
			Domains:     []string{"demo.test"},
			Path:        sitePath,
			Root:        runRoot,
			Index:       []string{"index.php"},
			OpenBasedir: true,
		})
		must.NoError(t, err)
		content, err := io.Read(filepath.Join(runRoot, ".user.ini"))
		must.NoError(t, err)
		return content
	}
	userIni := filepath.Join(sitePath, ".user.ini")
	generated := "open_basedir=" + sitePath + "/:" + sitePath + ":/tmp/"

	check.Equal(t, save(sitePath), generated)

	custom := generated + "\nupload_max_filesize=64M\n"
	must.NoError(t, io.Write(userIni, custom, 0644))
	check.Equal(t, save(sitePath), custom)

	check.Equal(t, save(subRoot), "open_basedir="+subRoot+"/:"+sitePath+":/tmp/")
	check.Equal(t, save(sitePath), generated)

	must.NoError(t, io.Write(userIni, "upload_max_filesize=64M\n", 0644))
	check.Equal(t, save(sitePath), generated)
}

func TestWebsiteUpdateSSLCert(t *testing.T) {
	repo, siteDir := newWebsiteRepoForTest(t)
	sitePath := filepath.Join(siteDir, "public")
	must.NoError(t, os.MkdirAll(sitePath, 0755))
	website := &biz.Website{Name: "demo", Type: biz.WebsiteTypeStatic, Status: true, Path: sitePath}
	must.NoError(t, repo.db.Create(website).Error)
	certPath := filepath.Join(siteDir, "config", "fullchain.pem")
	keyPath := filepath.Join(siteDir, "config", "private.key")
	must.NoError(t, io.Write(certPath, "old cert", 0600))
	must.NoError(t, io.Write(keyPath, "old key", 0600))

	crt, key, err := cert.GenerateSelfSigned([]string{"demo.test"})
	must.NoError(t, err)
	save := func(crt, key string) error {
		_, err := repo.Update(context.Background(), &request.WebsiteUpdate{
			ID:      website.ID,
			Listens: []webservertypes.Listen{{Address: "80"}},
			Domains: []string{"demo.test"},
			Path:    sitePath,
			Root:    sitePath,
			Index:   []string{"index.html"},
			SSL:     true,
			SSLCert: crt,
			SSLKey:  key,
		})
		return err
	}
	read := func(path string) string {
		content, _ := io.Read(path)
		return content
	}

	check.Error(t, save("broken", string(key)))
	check.Error(t, save(string(crt), "broken"))
	check.Equal(t, read(certPath), "old cert")
	check.Equal(t, read(keyPath), "old key")

	must.NoError(t, save(string(crt), string(key)))
	check.Equal(t, read(certPath), string(crt))
	check.Equal(t, read(keyPath), string(key))
	stored := new(biz.Cert)
	must.NoError(t, repo.db.First(stored).Error)
	check.DeepEqual(t, stored.Domains, []string{"demo.test"})
}

type apacheSetting struct{ nginxSetting }

func (apacheSetting) Get(biz.SettingKey, ...string) (string, error) { return "apache", nil }

func TestWebsiteUpdateHtaccess(t *testing.T) {
	repo, siteDir := newWebsiteRepoForTest(t)
	repo.setting = apacheSetting{}
	sitePath := filepath.Join(siteDir, "public")
	subRoot := filepath.Join(sitePath, "web")
	must.NoError(t, os.MkdirAll(subRoot, 0755))
	website := &biz.Website{Name: "demo", Type: biz.WebsiteTypePHP, Status: true, Path: sitePath}
	must.NoError(t, repo.db.Create(website).Error)

	save := func(runRoot string, rewrite *string) {
		t.Helper()
		_, err := repo.Update(context.Background(), &request.WebsiteUpdate{
			ID:      website.ID,
			Listens: []webservertypes.Listen{{Address: "80"}},
			Domains: []string{"demo.test"},
			Path:    sitePath,
			Root:    runRoot,
			Index:   []string{"index.php"},
			Rewrite: rewrite,
		})
		must.NoError(t, err)
	}
	read := func(dir string) string {
		t.Helper()
		content, _ := io.Read(filepath.Join(dir, ".htaccess"))
		return content
	}
	shipped := "RewriteEngine On\nRewriteRule ^ index.php [L]\n"
	must.NoError(t, io.Write(filepath.Join(sitePath, ".htaccess"), shipped, 0644))
	must.NoError(t, io.Write(filepath.Join(subRoot, ".htaccess"), "# web\n", 0644))

	save(sitePath, nil)
	check.Equal(t, read(sitePath), shipped)
	setting, err := repo.Get(website.ID)
	must.NoError(t, err)
	check.Equal(t, setting.Rewrite, shipped)

	edited := "RewriteEngine On\nRewriteRule ^ /index.php?s=/$1 [QSA,L]\n"
	save(sitePath, &edited)
	check.Equal(t, read(sitePath), edited)

	save(subRoot, &edited)
	check.Equal(t, read(subRoot), "# web\n")
	setting, err = repo.Get(website.ID)
	must.NoError(t, err)
	check.Equal(t, setting.Rewrite, "# web\n")

	empty := ""
	save(subRoot, &empty)
	check.False(t, io.Exists(filepath.Join(subRoot, ".htaccess")))
	check.Equal(t, read(sitePath), edited)
}

// 网站目录归 www 所有，其中的链接不能把 root 的读写引到目录外
func TestWebsiteSymlink(t *testing.T) {
	repo, siteDir := newWebsiteRepoForTest(t)
	sitePath := filepath.Join(siteDir, "public")
	subRoot := filepath.Join(sitePath, "web")
	outside := t.TempDir()
	must.NoError(t, os.MkdirAll(subRoot, 0755))
	website := &biz.Website{Name: "demo", Type: biz.WebsiteTypePHP, Status: true, Path: sitePath}
	must.NoError(t, repo.db.Create(website).Error)
	save := func(runRoot string) error {
		_, err := repo.Update(context.Background(), &request.WebsiteUpdate{
			ID:          website.ID,
			Listens:     []webservertypes.Listen{{Address: "80"}},
			Domains:     []string{"demo.test"},
			Path:        sitePath,
			Root:        runRoot,
			Index:       []string{"index.php"},
			OpenBasedir: true,
		})
		return err
	}
	must.NoError(t, save(sitePath))

	secret := filepath.Join(outside, "secret")
	must.NoError(t, io.Write(secret, "open_basedir secret", 0600))
	must.NoError(t, os.Symlink(secret, filepath.Join(subRoot, ".user.ini")))
	check.Error(t, save(subRoot))
	_, err := repo.backupConfig(website, &types.WebsiteSetting{Root: subRoot}, "test")
	check.Error(t, err)
	content, _ := io.Read(secret)
	check.Equal(t, content, "open_basedir secret")
}

func TestWebsiteCreateSymlink(t *testing.T) {
	if os.Geteuid() != 0 {
		t.Skip("需要 root")
	}
	repo, _ := newWebsiteRepoForTest(t)
	outside := t.TempDir()
	reused := filepath.Join(app.Root, "reused")
	must.NoError(t, os.MkdirAll(reused, 0755))
	files := []string{"index.html", "404.html", ".user.ini"}
	for _, name := range files {
		must.NoError(t, os.Symlink(filepath.Join(outside, name), filepath.Join(reused, name)))
	}
	_, err := repo.Create(context.Background(), &request.WebsiteCreate{
		Type: "php", Name: "new", Listens: []string{"80"}, Domains: []string{"new.test"}, Path: reused,
	})
	must.NoError(t, err)
	for _, name := range files {
		check.False(t, io.Exists(filepath.Join(outside, name)), check.Msgf("不应创建 %s", name))
	}
}

func TestWebsiteRestoreConfig(t *testing.T) {
	repo, siteDir := newWebsiteRepoForTest(t)
	configDir := filepath.Join(siteDir, "config")
	configFile := filepath.Join(configDir, "nginx.conf")
	userIni := filepath.Join(siteDir, "public", ".user.ini")
	must.NoError(t, io.Write(configFile, "old", 0600))
	must.NoError(t, io.Write(userIni, "old", 0644))
	website := &biz.Website{Name: "demo", Type: biz.WebsiteTypePHP, Status: true, Path: "/old", SSL: true, CertID: 3}
	must.NoError(t, repo.db.Create(website).Error)

	backup := &configBackup{
		website:       *website,
		configDir:     configDir,
		backupDir:     configDir + ".bak",
		userIni:       userIni,
		userIniData:   "old",
		userIniExists: true,
	}

	must.NoError(t, os.Rename(configDir, backup.backupDir))
	must.NoError(t, io.Write(configFile, "new", 0600))
	must.NoError(t, io.Write(userIni, "new", 0644))
	changed := *website
	changed.Type, changed.Status, changed.Path, changed.SSL, changed.CertID = biz.WebsiteTypeStatic, false, "/new", false, 0
	must.NoError(t, repo.db.Save(&changed).Error)

	cause := errors.New("rebuild failed")
	err := repo.restoreConfig(backup, cause)
	must.Error(t, err)
	check.Equal(t, err.Error(), cause.Error())

	content, _ := io.Read(configFile)
	check.Equal(t, content, "old")
	check.False(t, io.Exists(backup.backupDir))
	content, _ = io.Read(userIni)
	check.Equal(t, content, "old")

	restored := new(biz.Website)
	must.NoError(t, repo.db.First(restored, website.ID).Error)
	check.Equal(t, restored.Type, website.Type)
	check.Equal(t, restored.Status, website.Status)
	check.Equal(t, restored.Path, website.Path)
	check.Equal(t, restored.SSL, website.SSL)
	check.Equal(t, restored.CertID, website.CertID)
	check.True(t, restored.UpdatedAt.Equal(website.UpdatedAt))
}

func TestWebsiteRebuildPHPMyAdmin(t *testing.T) {
	// 配置目录权限为 0600，非 root 无法访问
	if os.Geteuid() != 0 {
		t.Skip("需要 root")
	}
	repo, _ := newWebsiteRepoForTest(t)
	configDir := filepath.Join(app.Root, "sites", "phpmyadmin", "config")
	oldConf := filepath.Join(configDir, "openlitespeed.conf")
	must.NoError(t, io.Write(filepath.Join(configDir, "openlitespeed.listen.conf"), "listen                   8888\ndomain                   *\n", 0644))
	must.NoError(t, io.Write(oldConf, "docRoot                  /opt/ace/server/phpmyadmin\n\nscripthandler {\n  include                /opt/ace/server/openlitespeed/conf/panel/php/83.conf\n}\n", 0644))

	rebuilt, err := repo.RebuildPHPMyAdmin()
	check.Error(t, err)
	check.False(t, rebuilt)
	check.True(t, io.Exists(oldConf))

	for _, version := range []string{"83", "84"} {
		must.NoError(t, io.Write(filepath.Join(app.Root, "server", "php", version, "bin", "php"), "", 0755))
	}
	rebuilt, err = repo.RebuildPHPMyAdmin()
	must.NoError(t, err)
	check.True(t, rebuilt)

	check.False(t, io.Exists(oldConf))
	check.False(t, io.Exists(filepath.Join(configDir, "openlitespeed.listen.conf")))

	d, err := repo.dialect()
	must.NoError(t, err)
	vhost, err := d.NewPHPVhost(configDir)
	must.NoError(t, err)
	check.DeepEqual(t, vhost.Listen(), []webservertypes.Listen{{Address: "8888", Args: []string{"default_server"}}})
	check.Equal(t, vhost.Root(), filepath.Join(app.Root, "server", "phpmyadmin"))
	check.DeepEqual(t, vhost.Index(), []string{"index.php"})
	check.Equal(t, vhost.PHP(), uint(84))
	check.Equal(t, vhost.AccessLog(), filepath.Join(app.Root, "sites", "phpmyadmin", "log", "phpmyadmin.log"))

	rebuilt, err = repo.RebuildPHPMyAdmin()
	must.NoError(t, err)
	check.False(t, rebuilt)
}

func TestWebsiteSwitchTypeSPAConfig(t *testing.T) {
	t.Run("static to proxy drops spa and preserves other custom configs", func(t *testing.T) {
		repo, siteDir := newWebsiteRepoForTest(t)
		sitePath := filepath.Join(siteDir, "public")
		must.NoError(t, os.MkdirAll(sitePath, 0755))
		website := &biz.Website{Name: "demo", Type: biz.WebsiteTypeStatic, Status: true, Path: sitePath}
		must.NoError(t, repo.db.Create(website).Error)

		d, err := repo.dialect()
		must.NoError(t, err)
		setting := &types.WebsiteSetting{
			ID:      website.ID,
			Name:    website.Name,
			Type:    string(biz.WebsiteTypeStatic),
			Listens: []webservertypes.Listen{{Address: "80"}},
			Domains: []string{"demo.test"},
			Path:    sitePath,
			Root:    sitePath,
			CustomConfigs: []types.WebsiteCustomConfig{
				{Name: "spa", Scope: "site", Content: d.SPAConf()},
				{Name: "cors", Scope: "site", Content: "add_header Access-Control-Allow-Origin *;\n"},
				{Name: "spa", Scope: "shared", Content: "# shared config\n"},
			},
		}

		req := &request.WebsiteSwitchType{ID: website.ID, Type: string(biz.WebsiteTypeProxy), Proxy: "http://127.0.0.1:3000"}
		update := repo.switchTypeUpdate(d, biz.WebsiteTypeStatic, biz.WebsiteTypeProxy, req, setting)
		website.Type = biz.WebsiteTypeProxy
		must.NoError(t, repo.rebuildVhost(d, website, update))

		configDir := filepath.Join(siteDir, "config")
		check.False(t, io.Exists(filepath.Join(configDir, "site", "800-spa.conf")))
		check.True(t, io.Exists(filepath.Join(configDir, "site", "200-proxy.conf")))
		check.True(t, io.Exists(filepath.Join(configDir, "site", "800-cors.conf")))
		check.True(t, io.Exists(filepath.Join(configDir, "shared", "800-spa.conf")))

		loaded, err := repo.Get(website.ID)
		must.NoError(t, err)
		check.DeepEqual(t, loaded.CustomConfigs, []types.WebsiteCustomConfig{
			{Name: "cors", Scope: "site", Content: "add_header Access-Control-Allow-Origin *;\n"},
			{Name: "spa", Scope: "shared", Content: "# shared config\n"},
		})
		must.Equal(t, len(loaded.Proxies), 1)
		check.Equal(t, loaded.Proxies[0].Location, "^~ /")
		check.Equal(t, loaded.Proxies[0].Pass, "http://127.0.0.1:3000")
	})

	t.Run("static to php drops edited spa config", func(t *testing.T) {
		repo, siteDir := newWebsiteRepoForTest(t)
		sitePath := filepath.Join(siteDir, "public")
		must.NoError(t, os.MkdirAll(sitePath, 0755))
		website := &biz.Website{Name: "demo", Type: biz.WebsiteTypeStatic, Status: true, Path: sitePath}
		must.NoError(t, repo.db.Create(website).Error)

		d, err := repo.dialect()
		must.NoError(t, err)
		setting := &types.WebsiteSetting{
			ID:      website.ID,
			Name:    website.Name,
			Type:    string(biz.WebsiteTypeStatic),
			Listens: []webservertypes.Listen{{Address: "80"}},
			Domains: []string{"demo.test"},
			Path:    sitePath,
			Root:    sitePath,
			CustomConfigs: []types.WebsiteCustomConfig{
				{Name: "spa", Scope: "site", Content: "location / {\n    try_files $uri $uri/ /app.html;\n}\n"},
				{Name: "cors", Scope: "site", Content: "add_header X-Test 1;\n"},
			},
		}

		req := &request.WebsiteSwitchType{ID: website.ID, Type: string(biz.WebsiteTypePHP), PHP: 84}
		update := repo.switchTypeUpdate(d, biz.WebsiteTypeStatic, biz.WebsiteTypePHP, req, setting)
		website.Type = biz.WebsiteTypePHP
		must.NoError(t, repo.rebuildVhost(d, website, update))

		configDir := filepath.Join(siteDir, "config")
		check.False(t, io.Exists(filepath.Join(configDir, "site", "800-spa.conf")))
		check.True(t, io.Exists(filepath.Join(configDir, "site", "010-cache.conf")))
		check.True(t, io.Exists(filepath.Join(configDir, "site", "800-cors.conf")))
	})

	t.Run("php to static numbers spa with existing custom configs without collision", func(t *testing.T) {
		repo, siteDir := newWebsiteRepoForTest(t)
		sitePath := filepath.Join(siteDir, "public")
		must.NoError(t, os.MkdirAll(sitePath, 0755))
		website := &biz.Website{Name: "demo", Type: biz.WebsiteTypePHP, Status: true, Path: sitePath}
		must.NoError(t, repo.db.Create(website).Error)

		d, err := repo.dialect()
		must.NoError(t, err)
		setting := &types.WebsiteSetting{
			ID:      website.ID,
			Name:    website.Name,
			Type:    string(biz.WebsiteTypePHP),
			Listens: []webservertypes.Listen{{Address: "80"}},
			Domains: []string{"demo.test"},
			Path:    sitePath,
			Root:    sitePath,
			CustomConfigs: []types.WebsiteCustomConfig{
				{Name: "cors", Scope: "site", Content: "add_header X-Test 1;\n"},
			},
		}

		req := &request.WebsiteSwitchType{ID: website.ID, Type: string(biz.WebsiteTypeStatic)}
		update := repo.switchTypeUpdate(d, biz.WebsiteTypePHP, biz.WebsiteTypeStatic, req, setting)
		website.Type = biz.WebsiteTypeStatic
		must.NoError(t, repo.rebuildVhost(d, website, update))

		configDir := filepath.Join(siteDir, "config")
		check.True(t, io.Exists(filepath.Join(configDir, "site", "800-spa.conf")))
		check.True(t, io.Exists(filepath.Join(configDir, "site", "801-cors.conf")))
		check.False(t, io.Exists(filepath.Join(configDir, "site", "800-cors.conf")))
	})

	t.Run("php to static preserves existing site spa without duplicating", func(t *testing.T) {
		repo, siteDir := newWebsiteRepoForTest(t)
		sitePath := filepath.Join(siteDir, "public")
		must.NoError(t, os.MkdirAll(sitePath, 0755))
		website := &biz.Website{Name: "demo", Type: biz.WebsiteTypePHP, Status: true, Path: sitePath}
		must.NoError(t, repo.db.Create(website).Error)

		d, err := repo.dialect()
		must.NoError(t, err)
		customSPA := "location / {\n    try_files $uri $uri/ /app.html;\n}\n"
		setting := &types.WebsiteSetting{
			ID:      website.ID,
			Name:    website.Name,
			Type:    string(biz.WebsiteTypePHP),
			Listens: []webservertypes.Listen{{Address: "80"}},
			Domains: []string{"demo.test"},
			Path:    sitePath,
			Root:    sitePath,
			CustomConfigs: []types.WebsiteCustomConfig{
				{Name: "cors", Scope: "site", Content: "add_header X-Test 1;\n"},
				{Name: "spa", Scope: "site", Content: customSPA},
			},
		}

		req := &request.WebsiteSwitchType{ID: website.ID, Type: string(biz.WebsiteTypeStatic)}
		update := repo.switchTypeUpdate(d, biz.WebsiteTypePHP, biz.WebsiteTypeStatic, req, setting)
		website.Type = biz.WebsiteTypeStatic
		must.NoError(t, repo.rebuildVhost(d, website, update))

		configDir := filepath.Join(siteDir, "config")
		check.False(t, io.Exists(filepath.Join(configDir, "site", "800-spa.conf")))
		check.True(t, io.Exists(filepath.Join(configDir, "site", "800-cors.conf")))
		check.True(t, io.Exists(filepath.Join(configDir, "site", "801-spa.conf")))
		content, err := io.Read(filepath.Join(configDir, "site", "801-spa.conf"))
		must.NoError(t, err)
		check.Equal(t, content, customSPA)
	})

	t.Run("php to proxy cleans leftover default spa only", func(t *testing.T) {
		repo, _ := newWebsiteRepoForTest(t)
		d, err := repo.dialect()
		must.NoError(t, err)

		setting := &types.WebsiteSetting{
			ID: 1,
			CustomConfigs: []types.WebsiteCustomConfig{
				{Name: "spa", Scope: "site", Content: d.SPAConf()},
				{Name: "headers", Scope: "site", Content: "add_header X-Test 1;\n"},
			},
		}
		req := &request.WebsiteSwitchType{ID: 1, Type: string(biz.WebsiteTypeProxy), Proxy: "http://127.0.0.1:3000"}
		update := repo.switchTypeUpdate(d, biz.WebsiteTypePHP, biz.WebsiteTypeProxy, req, setting)
		check.DeepEqual(t, update.CustomConfigs, []request.WebsiteCustomConfig{
			{Name: "headers", Scope: "site", Content: "add_header X-Test 1;\n"},
		})

		setting.CustomConfigs[0].Content = "# custom user config\n"
		update = repo.switchTypeUpdate(d, biz.WebsiteTypePHP, biz.WebsiteTypeProxy, req, setting)
		check.Equal(t, len(update.CustomConfigs), 2)
	})
}
