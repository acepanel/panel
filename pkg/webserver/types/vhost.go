package types

import (
	"fmt"
	"strings"
)

// HSTS 响应头与默认值（一年）
const (
	HSTSHeader = "Strict-Transport-Security"
	HSTSValue  = "max-age=31536000"
)

type ConfigScope string

const (
	ScopeSite   ConfigScope = "site"
	ScopeShared ConfigScope = "shared"
)

type Vhost interface {
	Enable() bool
	SetEnable(enable bool) error

	// Default 是否为默认站点，承接未匹配任何域名的请求
	Default() bool
	SetDefault(enable bool) error

	Listen() []Listen
	SetListen(listen []Listen) error

	ServerName() []string
	SetServerName(serverName []string) error

	Index() []string
	SetIndex(index []string) error

	Root() string
	SetRoot(root string) error

	AccessLog() string
	SetAccessLog(accessLog string) error

	ErrorLog() string
	SetErrorLog(errorLog string) error

	Save() error

	SSL() bool
	SSLConfig() *SSLConfig
	SetSSLConfig(cfg *SSLConfig) error
	ClearSSL() error

	RateLimit() *RateLimit
	// SetRateLimit 传 nil 即清除
	SetRateLimit(limit *RateLimit) error

	BasicAuth() []BasicAuth
	SetBasicAuth(auths []BasicAuth) error

	RealIP() *RealIP
	// SetRealIP 传 nil 即清除
	SetRealIP(realIP *RealIP) error

	Redirects() []Redirect
	SetRedirects(redirects []Redirect) error

	// Proxies 反向代理规则，各类站点均可使用
	Proxies() []Proxy
	SetProxies(proxies []Proxy) error

	Upstreams() []Upstream
	SetUpstreams(upstreams []Upstream) error

	Config(name string, scope ConfigScope) string
	// SetConfig 写入片段并加生成标记
	SetConfig(name string, scope ConfigScope, content string) error
	// SetRawConfig 写入不带生成标记的用户片段
	SetRawConfig(name string, scope ConfigScope, content string) error
	RemoveConfig(name string, scope ConfigScope) error
}

type PHPVhost interface {
	Vhost

	// PHP 返回 PHP 版本，0 表示未启用
	PHP() uint
	SetPHP(version uint) error

	// Rewrite 返回伪静态规则
	Rewrite() string
	SetRewrite(content string) error
}

type Listen struct {
	Address string   `form:"address" json:"address"` // 如 80、0.0.0.0:80、[::]:443
	Args    []string `form:"args" json:"args"`       // 如 default_server、ssl、quic
}

type SSLConfig struct {
	Cert      string   `json:"cert"`      // 证书路径
	Key       string   `json:"key"`       // 私钥路径
	Protocols []string `json:"protocols"` // 如 TLSv1.2、TLSv1.3

	HSTS         bool   `json:"hsts"`
	OCSP         bool   `json:"ocsp"`          // 启用 OCSP Stapling
	HTTPRedirect bool   `json:"http_redirect"` // HTTP 强制跳转 HTTPS
	AltSvc       string `json:"alt_svc"`       // Alt-Svc 头的值
}

type RateLimit struct {
	PerServer int `json:"per_server"` // 站点最大并发数
	PerIP     int `json:"per_ip"`     // 单 IP 最大并发数
	Rate      int `json:"rate"`       // 单位 KB
}

type BasicAuth struct {
	Path     string `json:"path"`      // 路径前缀，/ 表示整站
	UserFile string `json:"user_file"` // htpasswd 文件路径
}

type RealIP struct {
	From      []string `json:"from"`   // 可信代理地址
	Header    string   `json:"header"` // 如 X-Real-IP、X-Forwarded-For
	Recursive bool     `json:"recursive"`
}

// PHPVersionFromSocket 从 php-fpm 套接字路径取版本号，取不到为 0
func PHPVersionFromSocket(content string) uint {
	idx := strings.Index(content, "php-cgi-")
	if idx == -1 {
		return 0
	}
	var version uint
	if _, err := fmt.Sscanf(content[idx:], "php-cgi-%d.sock", &version); err != nil {
		return 0
	}
	return version
}

// DefaultSSLProtocols 未指定协议时启用的 TLS 版本
func DefaultSSLProtocols() []string {
	return []string{"TLSv1.2", "TLSv1.3"}
}
