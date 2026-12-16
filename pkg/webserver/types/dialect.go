package types

// Features Web 服务器支持的功能
type Features struct {
	IPv6Listen  bool // 站点额外监听 IPv6 地址
	Stat        bool // 访问统计
	DefaultSite bool
	LSCache     bool // LiteSpeed 页面缓存
	Htaccess    bool // 伪静态写在网站根目录的 .htaccess
}

// Dialect 封装一种 Web 服务器在面板层面的差异
type Dialect interface {
	Service() string
	ConfigTest() string
	// HTMLDir 返回默认页目录
	HTMLDir() string
	ConfigFile() string
	PanelACMEConf() string
	Features() Features
	HTTPSListenArgs() []string
	ErrorPageConf() string
	PHPCacheConf() string
	SPAConf() string
	// LSCacheConf 返回站点级 LiteSpeed 页面缓存片段
	LSCacheConf(name string) string
	// StatConf 返回访问统计片段，不支持时为空
	StatConf(name string) (shared, site string)
	// DefaultSiteConf 内置默认站点的配置文件，没有时为空
	DefaultSiteConf() string
	// WriteDefaultSite 写入内置默认站点配置
	WriteDefaultSite(asDefault bool) error
	HTPasswdLine(username, password string) string
	// RewritesDir 伪静态预置目录名，语法相同的服务器可共用
	RewritesDir() string
	// BeforeReload 重载前的准备工作，如重建全局配置
	BeforeReload() error

	// NewVhost 构造静态与反代站点的 vhost
	NewVhost(configDir string) (Vhost, error)
	NewPHPVhost(configDir string) (PHPVhost, error)

	// 以下方法的 bool 返回值表示配置是否变化

	// WriteSiteChallenge 投放 HTTP-01 验证
	WriteSiteChallenge(conf, path, token string) (bool, error)
	RemoveSiteChallenge(conf, path, token string) (bool, error)
	// WritePanelChallenge 写入面板证书的独立验证站点
	WritePanelChallenge(conf string, names []string, tokens map[string]string) (bool, error)
	RemovePanelChallenge(conf string) (bool, error)
}
