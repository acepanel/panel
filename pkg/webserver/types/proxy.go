package types

import (
	"net"
	"net/url"
	"slices"
	"strings"
	"time"
)

// 负载均衡算法的规范值，取 nginx 写法
const (
	AlgoRoundRobin = ""
	AlgoLeastConn  = "least_conn"
	AlgoIPHash     = "ip_hash"
	AlgoRandom     = "random"
)

type Proxy struct {
	Location          string                `form:"location" json:"location" validate:"required"` // nginx 的 location 写法
	Pass              string                `form:"pass" json:"pass" validate:"required"`         // 目标 URL，主机可为上游名
	Host              string                `form:"host" json:"host"`
	SNI               string                `form:"sni" json:"sni"`
	Cache             *CacheConfig          `form:"cache" json:"cache"` // nil 表示禁用
	Buffering         bool                  `form:"buffering" json:"buffering"`
	Resolver          []string              `form:"resolver" json:"resolver"` // nginx resolver 参数
	ResolverTimeout   time.Duration         `form:"resolver_timeout" json:"resolver_timeout"`
	Headers           map[string]string     `form:"headers" json:"headers"`                                   // 请求头
	Replaces          map[string]string     `form:"replaces" json:"replaces"`                                 // 响应内容替换
	HTTPVersion       string                `form:"http_version" json:"http_version" validate:"in:1.0,1.1,2"` // 1.0、1.1、2
	Timeout           *TimeoutConfig        `form:"timeout" json:"timeout"`
	Retry             *RetryConfig          `form:"retry" json:"retry"`
	ClientMaxBodySize int64                 `form:"client_max_body_size" json:"client_max_body_size"` // 单位字节，0 为沿用全局配置
	SSLBackend        *SSLBackendConfig     `form:"ssl_backend" json:"ssl_backend"`                   // 后端证书验证
	ResponseHeaders   *ResponseHeaderConfig `form:"response_headers" json:"response_headers"`
	AccessControl     *AccessControlConfig  `form:"access_control" json:"access_control"`
	Custom            string                `form:"custom" json:"custom"` // 当前 Web 服务器的原生指令，切换服务器时不迁移
}

type CacheConfig struct {
	// 状态码到缓存时长
	Valid map[string]string `form:"valid" json:"valid"`

	// proxy_cache_bypass 与 proxy_no_cache 的条件
	NoCacheConditions []string `form:"no_cache_conditions" json:"no_cache_conditions"`

	// proxy_cache_use_stale 的参数
	UseStale []string `form:"use_stale" json:"use_stale"`

	BackgroundUpdate bool `form:"background_update" json:"background_update"`

	Lock bool `form:"lock" json:"lock"`

	// 请求达到该次数后才缓存
	MinUses int `form:"min_uses" json:"min_uses"`

	// 默认 GET HEAD
	Methods []string `form:"methods" json:"methods"`

	Key string `form:"key" json:"key"`
}

type TimeoutConfig struct {
	Connect time.Duration `form:"connect" json:"connect"` // 默认 60s
	Read    time.Duration `form:"read" json:"read"`       // 默认 60s
	Send    time.Duration `form:"send" json:"send"`       // 默认 60s
}

type RetryConfig struct {
	// proxy_next_upstream 的参数
	Conditions []string `form:"conditions" json:"conditions"`

	// 0 表示不限制
	Tries int `form:"tries" json:"tries"`

	// 0 表示不限制
	Timeout time.Duration `form:"timeout" json:"timeout"`
}

type SSLBackendConfig struct {
	Verify             bool   `form:"verify" json:"verify"`
	TrustedCertificate string `form:"trusted_certificate" json:"trusted_certificate"` // CA 证书路径
	VerifyDepth        int    `form:"verify_depth" json:"verify_depth"`               // 默认 1
}

type ResponseHeaderConfig struct {
	Hide []string `form:"hide" json:"hide"`

	// 值可包含 nginx 变量
	Add map[string]string `form:"add" json:"add"`
}

type AccessControlConfig struct {
	// IP、CIDR 或 all
	Allow []string `form:"allow" json:"allow"`

	// IP、CIDR 或 all
	Deny []string `form:"deny" json:"deny"`
}

// Lists 返回去除冗余 all 后的允许与拒绝列表
func (c *AccessControlConfig) Lists() (allow, deny []string) {
	for _, ip := range c.Allow {
		if !strings.EqualFold(ip, "all") {
			allow = append(allow, ip)
		}
	}
	for _, ip := range c.Deny {
		switch {
		case !strings.EqualFold(ip, "all"):
			deny = append(deny, ip)
		case len(allow) == 0:
			deny = append(deny, "all")
		}
	}
	return allow, deny
}

type Upstream struct {
	Name            string            `form:"name" json:"name" validate:"required"`
	Servers         map[string]string `form:"servers" json:"servers" validate:"required"` // 地址到 server 参数
	Algo            string            `form:"algo" json:"algo"`                           // 取值见 Algo 常量
	Keepalive       int               `form:"keepalive" json:"keepalive"`
	Resolver        []string          `form:"resolver" json:"resolver"` // nginx resolver 参数
	ResolverTimeout time.Duration     `form:"resolver_timeout" json:"resolver_timeout"`
}

// DefaultProxyHost 站内应用发访客域名，外部域名发目标域名
func DefaultProxyHost(pass string, upstreams []Upstream) string {
	u, err := url.Parse(pass)
	if err != nil {
		return "$host"
	}
	host := u.Hostname()
	upstream := slices.ContainsFunc(upstreams, func(up Upstream) bool { return strings.EqualFold(up.Name, host) })
	if upstream || !strings.Contains(host, ".") || net.ParseIP(host) != nil {
		return "$host"
	}
	return "$proxy_host"
}

// NormalizeAlgo 返回规范算法名，未知的视为轮询
func NormalizeAlgo(algo string) string {
	switch algo {
	case AlgoLeastConn, AlgoIPHash, AlgoRandom:
		return algo
	default:
		return AlgoRoundRobin
	}
}
