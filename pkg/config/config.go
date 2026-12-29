package config

import (
	"cmp"
	"os"
	"strings"
	"time"

	"go.yaml.in/yaml/v4"

	"github.com/acepanel/panel/v3/pkg/io"
)

const configPath = "/opt/ace/panel/storage/config.yml"

// Config 面板配置
type Config struct {
	App      AppConfig      `yaml:"app"`
	HTTP     HTTPConfig     `yaml:"http"`
	Database DatabaseConfig `yaml:"database"`
	Session  SessionConfig  `yaml:"session"`
}

type AppConfig struct {
	Debug            bool   `yaml:"debug"`
	Key              string `yaml:"key"`
	Locale           string `yaml:"locale"`
	Timezone         string `yaml:"timezone"`
	Root             string `yaml:"root"`
	APIEndpoint      string `yaml:"api_endpoint"`
	DownloadEndpoint string `yaml:"download_endpoint"`
}

type HTTPConfig struct {
	Port           uint     `yaml:"port"`
	Entrance       string   `yaml:"entrance"`
	EntranceError  string   `yaml:"entrance_error"`
	TLS            string   `yaml:"tls"` // acme、self-signed、custom
	LegacyACME     *bool    `yaml:"acme,omitempty"`
	LoginCaptcha   bool     `yaml:"login_captcha"`
	IPHeader       string   `yaml:"ip_header"`
	TrustedProxies []string `yaml:"trusted_proxies"` // 可以设置 IPHeader 的代理，回环与内网地址始终受信
	BindDomain     []string `yaml:"bind_domain"`
	BindIP         []string `yaml:"bind_ip"`
	BindUA         []string `yaml:"bind_ua"`
}

// TLSMode 兼容旧版布尔配置，空字符串表示需要迁移的明文面板
func (c *HTTPConfig) TLSMode() string {
	switch mode := strings.ToLower(strings.TrimSpace(c.TLS)); mode {
	case "", "off", "false":
		return ""
	case "true":
		if c.LegacyACME != nil && !*c.LegacyACME {
			return "custom"
		}
		return "acme"
	default:
		return mode
	}
}

type DatabaseConfig struct {
	Debug bool `yaml:"debug"`
}

type SessionConfig struct {
	Lifetime uint `yaml:"lifetime"`
}

// TTL 返回登录超时时长，未配置时为 120 分钟
func (c *SessionConfig) TTL() time.Duration {
	return time.Duration(cmp.Or(c.Lifetime, 120)) * time.Minute //nolint:gosec
}

func Load() (*Config, error) {
	path := configPath
	if !io.Exists(path) {
		path = "config.yml" // 测试用
	}

	file, err := os.Open(path)
	if err != nil {
		return nil, err
	}
	defer func() { _ = file.Close() }()

	var conf Config
	decoder := yaml.NewDecoder(file)
	if err = decoder.Decode(&conf); err != nil {
		return nil, err
	}

	return &conf, nil
}

func Save(conf *Config) error {
	data, err := yaml.Marshal(conf)
	if err != nil {
		return err
	}

	return io.WritePrivate(configPath, data)
}

func Check(conf *Config) (bool, error) {
	currentConf, err := Load()
	if err != nil {
		return false, err
	}

	currentData, err := yaml.Marshal(currentConf)
	if err != nil {
		return false, err
	}

	newData, err := yaml.Marshal(conf)
	if err != nil {
		return false, err
	}

	return string(currentData) == string(newData), nil
}
