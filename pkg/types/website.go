package types

import "github.com/acepanel/panel/v3/pkg/webserver/types"

type WebsiteSetting struct {
	ID      uint           `json:"id"`
	Name    string         `json:"name"`
	Type    string         `json:"type"`
	Listens []types.Listen `form:"listens" json:"listens" validate:"required"`
	Domains []string       `json:"domains"`
	Path    string         `json:"path"` // 网站目录
	Root    string         `json:"root"` // 运行目录
	Index   []string       `json:"index"`

	SSL           bool     `json:"ssl"`
	SSLCert       string   `json:"ssl_cert"`
	SSLKey        string   `json:"ssl_key"`
	HSTS          bool     `json:"hsts"`
	OCSP          bool     `json:"ocsp"`
	HTTPRedirect  bool     `json:"http_redirect"`
	SSLProtocols  []string `json:"ssl_protocols"`
	SSLNotBefore  string   `json:"ssl_not_before"`
	SSLNotAfter   string   `json:"ssl_not_after"`
	SSLDNSNames   []string `json:"ssl_dns_names"`
	SSLIssuer     string   `json:"ssl_issuer"`
	SSLOCSPServer []string `json:"ssl_ocsp_server"`

	AccessLog string `json:"access_log"`
	ErrorLog  string `json:"error_log"`

	PHP         uint   `json:"php"`
	Rewrite     string `json:"rewrite"`
	OpenBasedir bool   `json:"open_basedir"`

	Upstreams []types.Upstream `json:"upstreams"`
	Proxies   []types.Proxy    `json:"proxies"`

	Redirects []types.Redirect `json:"redirects"`

	StatEnabled bool               `json:"stat_enabled"` // 访问统计
	LSCache     bool               `json:"lscache"`      // LiteSpeed 页面缓存
	RateLimit   *types.RateLimit   `json:"rate_limit"`
	RealIP      *types.RealIP      `json:"real_ip"`
	BasicAuth   []WebsiteBasicAuth `json:"basic_auth"`

	CustomConfigs []WebsiteCustomConfig `json:"custom_configs"`
}

type WebsiteBasicAuth struct {
	Path  string            `json:"path"`  // 空或 "/" 表示整站
	Users map[string]string `json:"users"` // 用户名 -> 密码
}

type WebsiteCustomConfig struct {
	Name    string `json:"name"`
	Scope   string `json:"scope"` // site 为此网站，shared 为全局
	Content string `json:"content"`
}
