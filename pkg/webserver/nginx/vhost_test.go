package nginx

import (
	"os"
	"path/filepath"
	"strings"
	"testing"

	"github.com/google/go-cmp/cmp/cmpopts"
	"github.com/libtnb/assert/check"
	"github.com/libtnb/assert/must"

	"github.com/acepanel/panel/v3/pkg/webserver/types"
)

func newConfigDir(t *testing.T) string {
	t.Helper()
	configDir := t.TempDir()
	must.NoError(t, os.MkdirAll(filepath.Join(configDir, "site"), 0755))
	must.NoError(t, os.MkdirAll(filepath.Join(configDir, "shared"), 0755))
	return configDir
}

func confFiles(t *testing.T, configDir, scope, prefix, suffix string) []string {
	t.Helper()
	entries, err := os.ReadDir(filepath.Join(configDir, scope))
	must.NoError(t, err)

	var out []string
	for _, entry := range entries {
		if strings.HasPrefix(entry.Name(), prefix) && strings.HasSuffix(entry.Name(), suffix) {
			out = append(out, entry.Name())
		}
	}
	return out
}

func setupPHPVhost(t *testing.T) (*phpVhost, string) {
	t.Helper()
	configDir := newConfigDir(t)
	vhost, err := newPHPVhost(configDir)
	must.NoError(t, err)
	must.NotNil(t, vhost)
	return vhost, configDir
}

func setupProxyVhost(t *testing.T) (*baseVhost, string) {
	t.Helper()
	configDir := newConfigDir(t)
	vhost, err := newBaseVhost(configDir)
	must.NoError(t, err)
	return vhost, configDir
}

func TestNewVhost(t *testing.T) {
	vhost, configDir := setupPHPVhost(t)
	check.Equal(t, vhost.ConfigDir, configDir)
	check.NotNil(t, vhost.cfg)
}

func TestEnable(t *testing.T) {
	vhost, _ := setupPHPVhost(t)

	check.True(t, vhost.Enable())

	check.NoError(t, vhost.SetEnable(false))
	check.False(t, vhost.Enable())
	disable := vhost.Config("00-disable.conf", types.ScopeSite)
	check.Contains(t, disable, `rewrite ^(?!/\.well-known/acme-challenge/) /stop.html last;`)
	check.Contains(t, disable, "location = /stop.html {\n    root "+htmlDir+";\n    auth_basic off;\n}")

	check.NoError(t, vhost.SetEnable(true))
	check.True(t, vhost.Enable())
}

func TestServerName(t *testing.T) {
	vhost, _ := setupPHPVhost(t)

	names := []string{"example.com", "www.example.com", "api.example.com"}
	check.NoError(t, vhost.SetServerName(names))
	check.DeepEqual(t, vhost.ServerName(), names)
}

func TestServerNameEmpty(t *testing.T) {
	vhost, _ := setupPHPVhost(t)
	check.NoError(t, vhost.SetServerName([]string{}))
	check.Empty(t, vhost.ServerName())
}

func TestRoot(t *testing.T) {
	vhost, _ := setupPHPVhost(t)

	root := "/var/www/html"
	check.NoError(t, vhost.SetRoot(root))
	check.Equal(t, vhost.Root(), root)
}

func TestRewrite(t *testing.T) {
	configDir := newConfigDir(t)
	vhost, err := newPHPVhost(configDir)
	must.NoError(t, err)

	must.NoError(t, vhost.SetRewrite("location / { try_files $uri $uri/ /index.php$is_args$args; }\n"))
	check.Equal(t, vhost.Rewrite(), "location / { try_files $uri $uri/ /index.php$is_args$args; }")
	check.Equal(t, vhost.Config("010-rewrite.conf", types.ScopeSite), "location / { try_files $uri $uri/ /index.php$is_args$args; }")
}

func TestIndex(t *testing.T) {
	vhost, _ := setupPHPVhost(t)

	index := []string{"index.html", "index.php", "default.html"}
	check.NoError(t, vhost.SetIndex(index))
	check.DeepEqual(t, vhost.Index(), index)
}

func TestIndexEmpty(t *testing.T) {
	vhost, _ := setupPHPVhost(t)
	check.NoError(t, vhost.SetIndex([]string{}))
	check.Empty(t, vhost.Index())
}

func TestListen(t *testing.T) {
	vhost, _ := setupPHPVhost(t)

	listens := []types.Listen{
		{Address: "80"},
		{Address: "443", Args: []string{"ssl"}},
	}
	check.NoError(t, vhost.SetListen(listens))
	check.DeepEqual(t, vhost.Listen(), listens, cmpopts.EquateEmpty())
}

func TestListenWithHTTP3(t *testing.T) {
	vhost, _ := setupPHPVhost(t)

	listens := []types.Listen{
		{Address: "443", Args: []string{"quic"}},
	}
	check.NoError(t, vhost.SetListen(listens))
	check.DeepEqual(t, vhost.Listen(), listens, cmpopts.EquateEmpty())
}

func TestListenWithSSLAndQUIC(t *testing.T) {
	vhost, _ := setupPHPVhost(t)

	listens := []types.Listen{
		{Address: "80"},
		{Address: "443", Args: []string{"ssl", "quic"}},
	}
	check.NoError(t, vhost.SetListen(listens))

	check.NoError(t, vhost.Save())

	dump := Render(vhost.cfg)
	must.Contains(t, dump, "listen 80;")
	must.Contains(t, dump, "listen 443 ssl;")
	check.Contains(t, dump, "listen 443 quic;")
	check.NotContains(t, dump, "listen 443 ssl quic;")

	check.Less(t, strings.Index(dump, "listen 80;"), strings.Index(dump, "listen 443"),
		check.Msgf("listen 80 应排在 listen 443 之前，实际导出：\n%s", dump))

	check.DeepEqual(t, vhost.Listen(), listens, cmpopts.EquateEmpty())
}

func TestSSL(t *testing.T) {
	vhost, _ := setupPHPVhost(t)
	check.False(t, vhost.SSL())
	check.Nil(t, vhost.SSLConfig())
}

func TestSetSSLConfig(t *testing.T) {
	vhost, _ := setupPHPVhost(t)

	sslConfig := &types.SSLConfig{
		Cert:      "/etc/ssl/cert.pem",
		Key:       "/etc/ssl/key.pem",
		Protocols: []string{"TLSv1.2", "TLSv1.3"},
		HSTS:      true,
		OCSP:      true,
	}
	check.NoError(t, vhost.SetSSLConfig(sslConfig))

	check.True(t, vhost.SSL())
	check.DeepEqual(t, vhost.SSLConfig(), &types.SSLConfig{
		Protocols: []string{"TLSv1.2", "TLSv1.3"},
		HSTS:      true,
		OCSP:      true,
	})
}

func TestSetSSLConfigNil(t *testing.T) {
	vhost, _ := setupPHPVhost(t)
	check.Error(t, vhost.SetSSLConfig(nil))
}

func TestClearSSL(t *testing.T) {
	vhost, _ := setupPHPVhost(t)

	sslConfig := &types.SSLConfig{
		Cert: "/etc/ssl/cert.pem",
		Key:  "/etc/ssl/key.pem",
		HSTS: true,
	}
	check.NoError(t, vhost.SetSSLConfig(sslConfig))
	check.True(t, vhost.SSL())

	check.NoError(t, vhost.ClearSSL())
	check.False(t, vhost.SSL())
}

func TestPHP(t *testing.T) {
	vhost, _ := setupPHPVhost(t)

	check.Equal(t, vhost.PHP(), uint(0))

	check.NoError(t, vhost.SetPHP(84))
	check.Equal(t, vhost.PHP(), uint(84))

	check.NoError(t, vhost.SetPHP(0))
	check.Equal(t, vhost.PHP(), uint(0))
}

func TestAccessLog(t *testing.T) {
	vhost, _ := setupPHPVhost(t)

	accessLog := "/var/log/nginx/access.log"
	check.NoError(t, vhost.SetAccessLog(accessLog))
	check.Equal(t, vhost.AccessLog(), accessLog)
}

func TestErrorLog(t *testing.T) {
	vhost, _ := setupPHPVhost(t)

	errorLog := "/var/log/nginx/error.log"
	check.NoError(t, vhost.SetErrorLog(errorLog))
	check.Equal(t, vhost.ErrorLog(), errorLog)
}

func TestBasicAuth(t *testing.T) {
	vhost, _ := setupPHPVhost(t)

	check.Nil(t, vhost.BasicAuth())

	auths := []types.BasicAuth{
		{Path: "/", UserFile: "/etc/nginx/htpasswd_0"},
		{Path: "/admin", UserFile: "/etc/nginx/htpasswd_1"},
	}
	check.NoError(t, vhost.SetBasicAuth(auths))
	check.DeepEqual(t, vhost.BasicAuth(), auths)

	content := vhost.Config(authConfName, types.ScopeShared)
	check.Contains(t, content, `~^/admin(/|$) /etc/nginx/htpasswd_1;`)
	check.Contains(t, content, `default /etc/nginx/htpasswd_0;`)

	check.NoError(t, vhost.SetBasicAuth(nil))
	check.Nil(t, vhost.BasicAuth())
	check.False(t, vhost.server.Has("set"))
}

func TestBasicAuthBeforeRewrite(t *testing.T) {
	vhost, configDir := setupPHPVhost(t)

	vhost.server.Add("set", "$custom", "1")
	vhost.server.Add("set", "$ace_auth_init_note", "1")
	vhost.server.Add("rewrite", "^/v1/(.*)$", "/index.php?s=$1", "last")
	auths := []types.BasicAuth{{Path: "/admin", UserFile: "/etc/nginx/htpasswd_0"}}
	check.NoError(t, vhost.SetBasicAuth(auths))
	check.NoError(t, vhost.Save())

	// 重复保存不应累加
	reloaded, err := newPHPVhost(configDir)
	must.NoError(t, err)
	check.NoError(t, reloaded.SetBasicAuth(reloaded.BasicAuth()))
	check.NoError(t, reloaded.Save())

	reloaded, err = newPHPVhost(configDir)
	must.NoError(t, err)
	sets := reloaded.server.GetAll("set")
	must.Len(t, sets, 3)
	check.DeepEqual(t, sets[0].Values(), []string{authVar("init", reloaded.siteName), authVar("orig", reloaded.siteName)})
	content := Render(reloaded.cfg)
	check.Less(t, strings.Index(content, "set $ace_auth_init_"), strings.Index(content, "rewrite ^/v1/"))

	check.NoError(t, reloaded.SetBasicAuth(nil))
	sets = reloaded.server.GetAll("set")
	must.Len(t, sets, 2)
	check.Equal(t, sets[0].Arg(0), "$custom")
	check.Equal(t, sets[1].Arg(0), "$ace_auth_init_note")
}

func TestBasicAuthDirOnly(t *testing.T) {
	vhost, _ := setupPHPVhost(t)

	auths := []types.BasicAuth{
		{Path: "/private", UserFile: "/etc/nginx/htpasswd_0"},
	}
	check.NoError(t, vhost.SetBasicAuth(auths))

	content := vhost.Config(authConfName, types.ScopeShared)
	check.Contains(t, content, `"" off;`)
	check.Contains(t, content, `default "";`)

	check.DeepEqual(t, vhost.BasicAuth(), auths)
}

func TestBasicAuthNestedDir(t *testing.T) {
	vhost, _ := setupPHPVhost(t)

	check.NoError(t, vhost.SetBasicAuth([]types.BasicAuth{
		{Path: "/admin", UserFile: "/etc/nginx/htpasswd_0"},
		{Path: "/admin/sub", UserFile: "/etc/nginx/htpasswd_1"},
	}))
	check.DeepEqual(t, vhost.BasicAuth(), []types.BasicAuth{
		{Path: "/admin/sub", UserFile: "/etc/nginx/htpasswd_1"},
		{Path: "/admin", UserFile: "/etc/nginx/htpasswd_0"},
	})
}

func TestRateLimit(t *testing.T) {
	vhost, _ := setupPHPVhost(t)

	check.Nil(t, vhost.RateLimit())

	limit := &types.RateLimit{
		PerServer: 300,
		PerIP:     25,
		Rate:      512,
	}
	check.NoError(t, vhost.SetRateLimit(limit))
	check.DeepEqual(t, vhost.RateLimit(), limit)

	check.NoError(t, vhost.SetRateLimit(nil))
	check.Nil(t, vhost.RateLimit())
}

func TestRealIP(t *testing.T) {
	vhost, _ := setupPHPVhost(t)

	realIP := &types.RealIP{From: []string{"10.0.0.0/8", "127.0.0.1"}, Header: "X-Forwarded-For", Recursive: true}
	check.NoError(t, vhost.SetRealIP(realIP))
	check.DeepEqual(t, vhost.RealIP(), realIP)

	check.NoError(t, vhost.SetRealIP(nil))
	check.Nil(t, vhost.RealIP())
}

func TestReset(t *testing.T) {
	vhost, _ := setupPHPVhost(t)

	names, root := vhost.ServerName(), vhost.Root()
	check.NoError(t, vhost.SetServerName([]string{"modified.com"}))
	check.NoError(t, vhost.SetRoot("/modified/path"))

	check.NoError(t, vhost.reset())
	check.DeepEqual(t, vhost.ServerName(), names)
	check.Equal(t, vhost.Root(), root)
}

func TestSave(t *testing.T) {
	vhost, configDir := setupPHPVhost(t)
	configFile := filepath.Join(configDir, "nginx.conf")

	check.NoError(t, vhost.SetServerName([]string{"save-test.com"}))
	check.NoError(t, vhost.Save())

	content, err := os.ReadFile(configFile)
	must.NoError(t, err)
	check.Contains(t, string(content), "save-test.com")
}

func TestDump(t *testing.T) {
	vhost, _ := setupPHPVhost(t)

	check.NoError(t, vhost.SetServerName([]string{"dump-test.com"}))
	check.NoError(t, vhost.SetRoot("/var/www/dump-test"))

	content := Render(vhost.cfg)
	check.Contains(t, content, "dump-test.com")
	check.Contains(t, content, "/var/www/dump-test")
	check.Contains(t, content, "server {")
}

func TestDumpWithSSL(t *testing.T) {
	vhost, _ := setupPHPVhost(t)

	sslConfig := &types.SSLConfig{
		Cert:      "/etc/ssl/cert.pem",
		Key:       "/etc/ssl/key.pem",
		Protocols: []string{"TLSv1.2", "TLSv1.3"},
	}
	check.NoError(t, vhost.SetSSLConfig(sslConfig))

	content := Render(vhost.cfg)
	check.Contains(t, content, "ssl_certificate")
	check.Contains(t, content, "ssl_certificate_key")
}

func TestHTTPSRedirect(t *testing.T) {
	vhost, _ := setupPHPVhost(t)

	sslConfig := &types.SSLConfig{
		Cert:         "/etc/ssl/cert.pem",
		Key:          "/etc/ssl/key.pem",
		HTTPRedirect: true,
	}
	check.NoError(t, vhost.SetSSLConfig(sslConfig))

	got := vhost.SSLConfig()
	must.NotNil(t, got)
	check.True(t, got.HTTPRedirect)
}

func TestAltSvc(t *testing.T) {
	vhost, _ := setupPHPVhost(t)

	sslConfig := &types.SSLConfig{
		Cert:   "/etc/ssl/cert.pem",
		Key:    "/etc/ssl/key.pem",
		AltSvc: `h3=":$server_port"; ma=2592000`,
	}
	check.NoError(t, vhost.SetSSLConfig(sslConfig))

	got := vhost.SSLConfig()
	must.NotNil(t, got)
	check.Equal(t, got.AltSvc, sslConfig.AltSvc)
}

func TestDefaultConfIncludesServerD(t *testing.T) {
	check.Contains(t, defaultConf, "site")
	check.Contains(t, defaultConf, "include")
}

func TestRedirects(t *testing.T) {
	vhost, configDir := setupPHPVhost(t)

	check.Empty(t, vhost.Redirects())

	redirects := []types.Redirect{
		{
			Type:       types.RedirectTypeURL,
			From:       "/old",
			To:         "/new",
			StatusCode: 301,
		},
		{
			Type:       types.RedirectTypeHost,
			From:       "old.example.com",
			To:         "https://new.example.com",
			KeepURI:    true,
			StatusCode: 308,
		},
	}
	check.NoError(t, vhost.SetRedirects(redirects))

	check.Len(t, confFiles(t, configDir, "site", "1", "-redirect.conf"), 2)

	check.DeepEqual(t, vhost.Redirects(), redirects)
}

func TestRedirectURL(t *testing.T) {
	vhost, configDir := setupPHPVhost(t)

	redirects := []types.Redirect{
		{
			Type:       types.RedirectTypeURL,
			From:       "/old-page",
			To:         "/new-page",
			StatusCode: 301,
		},
	}
	check.NoError(t, vhost.SetRedirects(redirects))

	siteDir := filepath.Join(configDir, "site")
	content, err := os.ReadFile(filepath.Join(siteDir, "100-redirect.conf"))
	must.NoError(t, err)

	check.Contains(t, string(content), "location = /old-page")
	check.Contains(t, string(content), "return 301")
	check.Contains(t, string(content), "/new-page")
}

func TestRedirectHost(t *testing.T) {
	vhost, configDir := setupPHPVhost(t)

	redirects := []types.Redirect{
		{
			Type:       types.RedirectTypeHost,
			From:       "old.example.com",
			To:         "https://new.example.com",
			KeepURI:    true,
			StatusCode: 308,
		},
	}
	check.NoError(t, vhost.SetRedirects(redirects))

	siteDir := filepath.Join(configDir, "site")
	content, err := os.ReadFile(filepath.Join(siteDir, "100-redirect.conf"))
	must.NoError(t, err)

	check.Contains(t, string(content), "$host")
	check.Contains(t, string(content), "old.example.com")
	check.Contains(t, string(content), "return 308")
	check.Contains(t, string(content), "$request_uri")
}

func TestRedirect404(t *testing.T) {
	vhost, configDir := setupPHPVhost(t)

	redirects := []types.Redirect{
		{
			Type:       types.RedirectType404,
			To:         "/custom-404.html",
			StatusCode: 308,
		},
	}
	check.NoError(t, vhost.SetRedirects(redirects))

	siteDir := filepath.Join(configDir, "site")
	content, err := os.ReadFile(filepath.Join(siteDir, "100-redirect.conf"))
	must.NoError(t, err)

	check.Contains(t, string(content), "error_page 404")
	check.Contains(t, string(content), "@redirect_404")
}

func TestProxies(t *testing.T) {
	vhost, configDir := setupProxyVhost(t)

	check.Empty(t, vhost.Proxies())

	proxies := []types.Proxy{
		{
			Location: "/",
			Pass:     "http://backend",
			Host:     "example.com",
		},
		{
			Location:  "/api",
			Pass:      "http://api-backend:8080",
			Buffering: true,
		},
	}
	check.NoError(t, vhost.SetProxies(proxies))

	check.Len(t, confFiles(t, configDir, "site", "2", "-proxy.conf"), 2)

	check.DeepEqual(t, vhost.Proxies(), []types.Proxy{
		{Location: "/", Pass: "http://backend", Host: "example.com", HTTPVersion: "1.1"},
		{Location: "/api", Pass: "http://api-backend:8080", Host: "$proxy_host", Buffering: true, HTTPVersion: "1.1"},
	}, cmpopts.EquateEmpty())
}

func TestProxyConfig(t *testing.T) {
	vhost, configDir := setupProxyVhost(t)

	proxies := []types.Proxy{
		{
			Location:  "/",
			Pass:      "https://backend",
			Host:      "example.com",
			SNI:       "example.com",
			Buffering: true,
		},
	}
	check.NoError(t, vhost.SetProxies(proxies))

	siteDir := filepath.Join(configDir, "site")
	content, err := os.ReadFile(filepath.Join(siteDir, "200-proxy.conf"))
	must.NoError(t, err)

	check.Contains(t, string(content), "location /")
	check.Contains(t, string(content), "proxy_pass https://backend")
	check.Contains(t, string(content), "proxy_set_header Host")
	check.Contains(t, string(content), "example.com")
	check.Contains(t, string(content), "proxy_ssl_name")
	check.Contains(t, string(content), "proxy_buffering on")
}

func TestClearProxies(t *testing.T) {
	vhost, _ := setupProxyVhost(t)

	proxies := []types.Proxy{
		{Location: "/", Pass: "http://backend"},
	}
	check.NoError(t, vhost.SetProxies(proxies))
	check.Len(t, vhost.Proxies(), 1)

	check.NoError(t, vhost.SetProxies(nil))
	check.Empty(t, vhost.Proxies())
}

func TestUpstreams(t *testing.T) {
	vhost, configDir := setupProxyVhost(t)

	check.Empty(t, vhost.Upstreams())

	upstreams := []types.Upstream{
		{
			Name: "backend",
			Servers: map[string]string{
				"127.0.0.1:8080": "weight=5",
				"127.0.0.1:8081": "weight=3",
			},
			Algo:      "least_conn",
			Keepalive: 32,
		},
	}
	check.NoError(t, vhost.SetUpstreams(upstreams))

	check.NotEmpty(t, confFiles(t, configDir, "shared", "", ""))

	check.DeepEqual(t, vhost.Upstreams(), upstreams, cmpopts.EquateEmpty())
}

func TestUpstreamConfig(t *testing.T) {
	vhost, configDir := setupProxyVhost(t)

	upstreams := []types.Upstream{
		{
			Name: "mybackend",
			Servers: map[string]string{
				"127.0.0.1:8080": "weight=5",
			},
			Algo:      "ip_hash",
			Keepalive: 16,
		},
	}
	check.NoError(t, vhost.SetUpstreams(upstreams))

	files := confFiles(t, configDir, "shared", "", "")
	must.NotEmpty(t, files)
	content, err := os.ReadFile(filepath.Join(configDir, "shared", files[0]))
	must.NoError(t, err)

	check.Contains(t, string(content), "upstream mybackend")
	check.Contains(t, string(content), "ip_hash")
	check.Contains(t, string(content), "server 127.0.0.1:8080")
	check.Contains(t, string(content), "weight=5")
	check.Contains(t, string(content), "keepalive 16")
}

func TestClearUpstreams(t *testing.T) {
	vhost, _ := setupProxyVhost(t)

	upstreams := []types.Upstream{
		{
			Name:    "backend",
			Servers: map[string]string{"127.0.0.1:8080": ""},
		},
	}
	check.NoError(t, vhost.SetUpstreams(upstreams))
	check.Len(t, vhost.Upstreams(), 1)

	check.NoError(t, vhost.SetUpstreams(nil))
	check.Empty(t, vhost.Upstreams())
}

func TestProxyWithUpstream(t *testing.T) {
	vhost, configDir := setupProxyVhost(t)

	upstreams := []types.Upstream{
		{
			Name: "api-servers",
			Servers: map[string]string{
				"127.0.0.1:3000": "",
				"127.0.0.1:3001": "",
			},
			Algo: "least_conn",
		},
	}
	check.NoError(t, vhost.SetUpstreams(upstreams))

	proxies := []types.Proxy{
		{
			Location: "/api",
			Pass:     "http://api-servers",
		},
	}
	check.NoError(t, vhost.SetProxies(proxies))

	check.Len(t, vhost.Upstreams(), 1)
	check.Len(t, vhost.Proxies(), 1)

	siteDir := filepath.Join(configDir, "site")
	content, err := os.ReadFile(filepath.Join(siteDir, "200-proxy.conf"))
	must.NoError(t, err)
	check.Contains(t, string(content), "http://api-servers")
}

func TestDefaultWithSSLAndQUIC(t *testing.T) {
	vhost, configDir := setupPHPVhost(t)
	must.NoError(t, vhost.SetListen([]types.Listen{
		{Address: "80"},
		{Address: "443", Args: []string{"ssl", "quic"}},
		{Address: "[::]:443", Args: []string{"ssl", "quic"}},
	}))
	for _, enabled := range []bool{true, false, true} {
		must.NoError(t, vhost.SetDefault(enabled))
		must.NoError(t, vhost.Save())
		var err error
		vhost, err = newPHPVhost(configDir)
		must.NoError(t, err)
		must.Equal(t, vhost.Default(), enabled)

		dump := Render(vhost.cfg)
		for _, listen := range []string{"80", "443 ssl", "443 quic", "[::]:443 ssl", "[::]:443 quic"} {
			want := "listen " + listen
			if enabled {
				want += " default_server"
			}
			check.Contains(t, dump, want+";", check.Msgf("默认站点 %v 后的配置：\n%s", enabled, dump))
		}
	}
}

func TestStaticProxies(t *testing.T) {
	configDir := newConfigDir(t)
	vhost, err := newBaseVhost(configDir)
	must.NoError(t, err)
	check.NoError(t, vhost.SetProxies([]types.Proxy{{Location: "^~ /api", Pass: "http://127.0.0.1:3000"}}))
	check.Len(t, confFiles(t, configDir, "site", "200", "-proxy.conf"), 1)
	check.Len(t, vhost.Proxies(), 1)
	check.Equal(t, vhost.Proxies()[0].Location, "^~ /api")

	php, _ := setupPHPVhost(t)
	check.NoError(t, php.SetUpstreams([]types.Upstream{{Name: "api", Servers: map[string]string{"127.0.0.1:3000": ""}}}))
	check.NoError(t, php.SetProxies([]types.Proxy{{Location: "^~ /api", Pass: "http://api"}}))
	check.Len(t, php.Upstreams(), 1)
	check.Len(t, php.Proxies(), 1)
}

func TestUpstreamsKeepSharedCustom(t *testing.T) {
	vhost, _ := setupProxyVhost(t)
	custom := "upstream mine {\n    server 127.0.0.1:1;\n}"
	must.NoError(t, vhost.SetRawConfig("800-custom.conf", types.ScopeShared, custom+"\n"))
	must.NoError(t, vhost.SetUpstreams([]types.Upstream{{Name: "backend", Servers: map[string]string{"127.0.0.1:8080": ""}}}))
	check.Equal(t, vhost.Config("800-custom.conf", types.ScopeShared), custom)
	must.Len(t, vhost.Upstreams(), 1)
	check.Equal(t, vhost.Upstreams()[0].Name, "backend")

	tooMany := make([]types.Upstream, upstreamEndNum-upstreamStartNum+2)
	check.Error(t, vhost.SetUpstreams(tooMany))
	check.Len(t, vhost.Upstreams(), 1)
}

func TestRedirectLimit(t *testing.T) {
	vhost, _ := setupPHPVhost(t)
	redirects := []types.Redirect{{Type: types.RedirectTypeURL, From: "/old", To: "/new", StatusCode: 301}}
	must.NoError(t, vhost.SetRedirects(redirects))

	tooMany := make([]types.Redirect, redirectEndNum-redirectStartNum+2)
	for i := range tooMany {
		tooMany[i] = types.Redirect{Type: types.RedirectTypeURL, From: "/old", To: "/new", StatusCode: 301}
	}
	check.Error(t, vhost.SetRedirects(tooMany))
	check.DeepEqual(t, vhost.Redirects(), redirects)
}
