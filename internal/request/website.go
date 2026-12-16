package request

import (
	"time"

	paneltypes "github.com/acepanel/panel/v3/pkg/types"
	"github.com/acepanel/panel/v3/pkg/webserver/types"
)

type WebsiteDefaultConfig struct {
	Index       string   `json:"index" form:"index" validate:"required"`
	Stop        string   `json:"stop" form:"stop" validate:"required"`
	NotFound    string   `json:"not_found" form:"not_found"`
	TLSVersions []string `json:"tls_versions" form:"tls_versions" validate:"required && unique && dive && required"`
	ListenIPv6  bool     `json:"listen_ipv6" form:"listen_ipv6"`
}

type WebsiteList struct {
	Type      string `json:"type" form:"type" validate:"required && in:all,proxy,static,php"`
	Keyword   string `json:"keyword" form:"keyword" query:"keyword"`
	ProjectID uint   `json:"project_id" form:"project_id" query:"project_id"` // 0 表示不限
	Paginate
}

type WebsiteCreate struct {
	Type       string   `json:"type" form:"type" validate:"required && in:proxy,static,php"`
	Name       string   `form:"name" json:"name" validate:"required && not_exists:websites,name && not_in:phpmyadmin,default && regex:\"^([A-Za-z0-9]|[A-Za-z0-9][A-Za-z0-9._-]{0,126}[A-Za-z0-9_-])$\""`
	Listens    []string `form:"listens" json:"listens" validate:"required && unique && dive && required"`
	Domains    []string `form:"domains" json:"domains" validate:"required && unique && dive && required"`
	Path       string   `form:"path" json:"path"`
	DB         bool     `form:"db" json:"db"`
	DBType     string   `form:"db_type" json:"db_type" validate:"required_if:DB,true"`
	DBName     string   `form:"db_name" json:"db_name" validate:"required_if:DB,true && regex:\"^[A-Za-z0-9_.-]{1,64}$\""`
	DBUser     string   `form:"db_user" json:"db_user" validate:"required_if:DB,true && regex:\"^[A-Za-z0-9_.-]{1,63}$\""`
	DBPassword string   `form:"db_password" json:"db_password" validate:"required_if:DB,true"`
	Remark     string   `form:"remark" json:"remark"`

	PHP       uint   `form:"php" json:"php"` // 0 表示不使用 PHP
	Proxy     string `form:"proxy" json:"proxy" validate:"required_if:Type,proxy"`
	ProjectID uint   `form:"project_id" json:"project_id" validate:"exists:projects,id"` // 0 表示不绑定
}

type WebsiteDelete struct {
	ID   uint `form:"id" json:"id" validate:"required && exists:websites,id"`
	Path bool `form:"path" json:"path"`
	DB   bool `form:"db" json:"db"`
}

type WebsiteUpdate struct {
	ID      uint           `form:"id" json:"id" validate:"required && exists:websites,id"`
	Listens []types.Listen `form:"listens" json:"listens" validate:"required && dive && required"`
	Domains []string       `form:"domains" json:"domains" validate:"required && unique && dive && required"`
	Path    string         `form:"path" json:"path" validate:"required && unix_path"` // 网站目录
	Root    string         `form:"root" json:"root" validate:"required && unix_path"` // 运行目录
	Index   []string       `form:"index" json:"index" validate:"required && unique && dive && required"`

	SSL          bool     `form:"ssl" json:"ssl"`
	SSLCert      string   `json:"ssl_cert"`
	SSLKey       string   `json:"ssl_key"`
	HSTS         bool     `form:"hsts" json:"hsts"`
	OCSP         bool     `form:"ocsp" json:"ocsp"`
	HTTPRedirect bool     `form:"http_redirect" json:"http_redirect"`
	SSLProtocols []string `json:"ssl_protocols"`

	PHP         uint    `form:"php" json:"php"`
	Rewrite     *string `form:"rewrite" json:"rewrite"` // nil 表示不修改
	OpenBasedir bool    `form:"open_basedir" json:"open_basedir"`

	Upstreams []types.Upstream `json:"upstreams"`
	Proxies   []types.Proxy    `json:"proxies"`

	Redirects []types.Redirect `json:"redirects"`

	StatEnabled bool                          `json:"stat_enabled"`
	LSCache     bool                          `json:"lscache"` // LiteSpeed 页面缓存
	AccessLog   string                        `json:"access_log"`
	ErrorLog    string                        `json:"error_log"`
	RateLimit   *types.RateLimit              `json:"rate_limit"`
	RealIP      *types.RealIP                 `json:"real_ip"`
	BasicAuth   []paneltypes.WebsiteBasicAuth `json:"basic_auth"`

	CustomConfigs []WebsiteCustomConfig `json:"custom_configs"`
}

type WebsiteSwitchType struct {
	ID    uint   `form:"id" json:"id" uri:"id" validate:"required && exists:websites,id"`
	Type  string `form:"type" json:"type" validate:"required && in:proxy,static,php"`
	PHP   uint   `form:"php" json:"php"` // 0 表示不使用 PHP
	Proxy string `form:"proxy" json:"proxy" validate:"required_if:Type,proxy"`
}

type WebsiteCustomConfig struct {
	Name    string `json:"name" validate:"required && regex:\"^[a-zA-Z0-9_-]+$\""`
	Scope   string `json:"scope" validate:"required && in:site,shared"` // site 为此网站，shared 为全局
	Content string `json:"content"`
}

type WebsiteUpdateRemark struct {
	ID     uint   `form:"id" json:"id" validate:"required && exists:websites,id"`
	Remark string `form:"remark" json:"remark"`
}

type WebsiteUpdateProject struct {
	ID        uint `form:"id" json:"id" validate:"required && exists:websites,id"`
	ProjectID uint `form:"project_id" json:"project_id" validate:"exists:projects,id"` // 0 表示解除绑定
}

type WebsiteUpdateStatus struct {
	ID     uint `json:"id" form:"id" validate:"required && exists:websites,id"`
	Status bool `json:"status" form:"status"`
}

type WebsiteUpdateExpireAt struct {
	ID       uint       `json:"id" form:"id" uri:"id" validate:"required && exists:websites,id"`
	ExpireAt *time.Time `json:"expire_at" form:"expire_at"` // nil 表示不限时
}

type WebsiteUpdateCert struct {
	Name string `json:"name" validate:"required && exists:websites,name && regex:\"^([A-Za-z0-9]|[A-Za-z0-9][A-Za-z0-9._-]{0,126}[A-Za-z0-9_-])$\""`
	Cert string `json:"cert" validate:"required"`
	Key  string `json:"key" validate:"required"`
}

type WebsiteObtainCert struct {
	ID    uint `json:"id" form:"id" uri:"id" validate:"required && exists:websites,id"`
	DNSID uint `json:"dns_id" form:"dns_id"`
}
