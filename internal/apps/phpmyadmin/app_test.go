package phpmyadmin

import (
	"os"
	"path/filepath"
	"slices"
	"strings"
	"testing"

	"github.com/libtnb/assert/check"
	"github.com/libtnb/assert/must"

	"github.com/acepanel/panel/v3/internal/app"
	"github.com/acepanel/panel/v3/internal/biz"
	mocks "github.com/acepanel/panel/v3/internal/mocks/biz"
	pkgcert "github.com/acepanel/panel/v3/pkg/cert"
	"github.com/acepanel/panel/v3/pkg/webserver"
	webservertypes "github.com/acepanel/panel/v3/pkg/webserver/types"
)

// nginxConf 安装脚本为 nginx 写下的站点配置
const nginxConf = `server
{
    listen 888;
    server_name phpmyadmin;
    index index.php;
    root /opt/ace/server/phpmyadmin;

    location ~ \.php$ {
        try_files $uri =404;
        fastcgi_pass unix:/tmp/php-cgi-84.sock;
        fastcgi_index index.php;
        include fastcgi.conf;
        include pathinfo.conf;
    }

    access_log /opt/ace/sites/phpmyadmin/log/phpmyadmin.log;
    error_log /opt/ace/sites/phpmyadmin/log/phpmyadmin.log;
}
`

func TestWriteCert(t *testing.T) {
	cert, key, err := pkgcert.GenerateSelfSigned([]string{"haozi.dev"})
	must.NoError(t, err)
	renewed, renewedKey, err := pkgcert.GenerateSelfSigned([]string{"haozi.dev"})
	must.NoError(t, err)

	for _, typ := range webserver.Types() {
		t.Run(string(typ), func(t *testing.T) {
			root := app.Root
			app.Root = t.TempDir()
			t.Cleanup(func() { app.Root = root })

			s := &App{settingRepo: &mocks.SettingRepo{
				GetFunc:      func(biz.SettingKey, ...string) (string, error) { return string(typ), nil },
				GetSliceFunc: func(biz.SettingKey, ...[]string) ([]string, error) { return nil, nil },
			}}
			for _, scope := range []string{"site", "shared"} {
				must.NoError(t, os.MkdirAll(filepath.Join(s.configDir(), scope), 0755))
			}
			d, err := s.dialect()
			must.NoError(t, err)
			if typ == webserver.TypeNginx {
				must.NoError(t, os.WriteFile(s.configPath(d), []byte(nginxConf), 0644))
			} else {
				// 其余服务器照换 Web 服务器时的重建方式生成站点
				vhost, err := d.NewPHPVhost(s.configDir())
				must.NoError(t, err)
				must.NoError(t, vhost.SetListen([]webservertypes.Listen{{Address: "888"}}))
				must.NoError(t, vhost.SetDefault(true))
				must.NoError(t, vhost.SetRoot("/opt/ace/server/phpmyadmin"))
				must.NoError(t, vhost.SetPHP(84))
				must.NoError(t, vhost.Save())
			}
			load := func() webservertypes.PHPVhost {
				vhost, err := d.NewPHPVhost(s.configDir())
				must.NoError(t, err)
				return vhost
			}
			secure := func(vhost webservertypes.PHPVhost) bool {
				listens := vhost.Listen()
				must.Equal(t, len(listens), 1)
				// Apache 的监听地址带通配前缀
				check.True(t, strings.HasSuffix(listens[0].Address, "888"))
				return slices.Contains(listens[0].Args, "ssl")
			}
			certPath, keyPath := s.certPaths()

			// 刚装好是明文，与「没有证书」一致
			check.True(t, s.certSynced(load(), "", ""))
			check.False(t, s.certSynced(load(), string(cert), string(key)))

			must.NoError(t, s.writeCert(load(), string(cert), string(key)))
			vhost := load()
			check.True(t, vhost.SSL())
			check.True(t, secure(vhost))
			conf, err := os.ReadFile(s.configPath(d))
			must.NoError(t, err)
			check.Contains(t, string(conf), certPath)
			check.Contains(t, string(conf), keyPath)
			check.True(t, s.certSynced(vhost, string(cert), string(key)))

			// 面板证书续签后内容变了，要重新对齐
			check.False(t, s.certSynced(vhost, string(renewed), string(renewedKey)))
			must.NoError(t, s.writeCert(vhost, string(renewed), string(renewedKey)))
			vhost = load()
			check.True(t, secure(vhost))
			check.True(t, s.certSynced(vhost, string(renewed), string(renewedKey)))

			// 面板关掉 HTTPS 后改回明文
			must.NoError(t, s.writeCert(vhost, "", ""))
			vhost = load()
			check.False(t, vhost.SSL())
			check.False(t, secure(vhost))
			check.True(t, s.certSynced(vhost, "", ""))
			_, err = os.Stat(keyPath)
			check.True(t, os.IsNotExist(err))
		})
	}
}
