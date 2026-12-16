package caddy

import (
	"fmt"
	"os"
	"path/filepath"
	"strings"

	"github.com/acepanel/panel/v3/pkg/webserver/types"
)

type Dialect struct{}

func (Dialect) Service() string {
	return "caddy"
}

func (Dialect) ConfigTest() string {
	return ServerRoot + "/caddy validate --config " + MainConf + " 2>&1"
}

func (Dialect) HTMLDir() string {
	return htmlDir
}

func (Dialect) ConfigFile() string {
	return confName
}

func (Dialect) PanelACMEConf() string {
	return panelACMEConf
}

func (Dialect) Features() types.Features {
	return types.Features{Stat: true, DefaultSite: true}
}

// HTTPSListenArgs HTTP/3 已全局启用
func (Dialect) HTTPSListenArgs() []string {
	return []string{"ssl"}
}

func (Dialect) ErrorPageConf() string {
	return errorPageConf
}

func (Dialect) PHPCacheConf() string {
	return phpCacheConf
}

func (Dialect) SPAConf() string {
	return spaConf
}

func (Dialect) LSCacheConf(string) string {
	return ""
}

// StatConf 日志直发面板统计套接字
func (Dialect) StatConf(name string) (string, string) {
	return "", fmt.Sprintf(statConf, name)
}

// DefaultSiteConf 兜底块固定在主配置中
func (Dialect) DefaultSiteConf() string {
	return ""
}

func (Dialect) WriteDefaultSite(bool) error {
	return nil
}

// HTPasswdLine 保留明文供面板回读
func (Dialect) HTPasswdLine(username, password string) string {
	return username + ":{PLAIN}" + password
}

func (Dialect) RewritesDir() string {
	return "caddy"
}

func (Dialect) BeforeReload() error {
	return nil
}

func (Dialect) NewVhost(configDir string) (types.Vhost, error) {
	vhost, err := newBaseVhost(configDir)
	if err != nil {
		return nil, err
	}
	return vhost, nil
}

func (Dialect) NewPHPVhost(configDir string) (types.PHPVhost, error) {
	vhost, err := newPHPVhost(configDir)
	if err != nil {
		return nil, err
	}
	return vhost, nil
}

// WriteSiteChallenge 无需重载
func (Dialect) WriteSiteChallenge(_, path, token string) (bool, error) {
	return false, writeToken(path, token)
}

func (Dialect) RemoveSiteChallenge(_, path, _ string) (bool, error) {
	return false, removeToken(path)
}

// WritePanelChallenge 记录文件名供清理
func (Dialect) WritePanelChallenge(conf string, _ []string, tokens map[string]string) (bool, error) {
	var names []string
	for path, token := range tokens {
		if err := writeToken(path, token); err != nil {
			return false, err
		}
		names = append(names, filepath.Base(path))
	}
	if err := os.MkdirAll(filepath.Dir(conf), 0700); err != nil {
		return false, err
	}
	return false, os.WriteFile(conf, []byte(strings.Join(names, "\n")), 0600)
}

func (Dialect) RemovePanelChallenge(conf string) (bool, error) {
	raw, err := os.ReadFile(conf)
	if err != nil {
		if os.IsNotExist(err) {
			return false, nil
		}
		return false, err
	}
	for name := range strings.SplitSeq(string(raw), "\n") {
		if name != "" {
			_ = removeToken(name)
		}
	}
	return false, os.WriteFile(conf, []byte(""), 0600)
}

func tokenFile(path string) string {
	return filepath.Join(acmeDir, acmeURI, filepath.Base(path))
}

func writeToken(path, token string) error {
	if err := os.MkdirAll(filepath.Dir(tokenFile(path)), 0755); err != nil {
		return fmt.Errorf("failed to create token directory: %w", err)
	}
	if err := os.WriteFile(tokenFile(path), []byte(token), 0644); err != nil {
		return fmt.Errorf("failed to write token file: %w", err)
	}
	return nil
}

func removeToken(path string) error {
	if err := os.Remove(tokenFile(path)); err != nil && !os.IsNotExist(err) {
		return err
	}
	return nil
}
