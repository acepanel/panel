package webserver

import (
	"context"
	"fmt"
	"slices"

	"github.com/acepanel/panel/v3/pkg/shell"
	"github.com/acepanel/panel/v3/pkg/systemctl"
	"github.com/acepanel/panel/v3/pkg/webserver/apache"
	"github.com/acepanel/panel/v3/pkg/webserver/caddy"
	"github.com/acepanel/panel/v3/pkg/webserver/nginx"
	"github.com/acepanel/panel/v3/pkg/webserver/openlitespeed"
	"github.com/acepanel/panel/v3/pkg/webserver/types"
)

var dialects = map[Type]types.Dialect{
	TypeNginx:         nginx.Dialect{},
	TypeApache:        apache.Dialect{},
	TypeOpenLiteSpeed: openlitespeed.Dialect{},
	TypeCaddy:         caddy.Dialect{},
}

type Dialect struct {
	types.Dialect
	Type Type
}

func Get(t Type) (Dialect, error) {
	d, ok := dialects[t]
	if !ok {
		return Dialect{}, fmt.Errorf("unsupported web server: %s", t)
	}

	return Dialect{Dialect: d, Type: t}, nil
}

func Types() []Type {
	keys := make([]Type, 0, len(dialects))
	for t := range dialects {
		keys = append(keys, t)
	}
	slices.Sort(keys)
	return keys
}

// NewVhostOf 按网站类型构造 vhost
func (d Dialect) NewVhostOf(typ, configDir string) (types.Vhost, error) {
	switch typ {
	case "php":
		return d.NewPHPVhost(configDir)
	case "proxy", "static":
		return d.NewVhost(configDir)
	default:
		return nil, fmt.Errorf("unsupported website type: %s", typ)
	}
}

// Reload 重载服务，失败时附带配置测试输出
func (d Dialect) Reload(ctx context.Context) error {
	if err := d.BeforeReload(); err != nil {
		return err
	}

	return d.reload(ctx)
}

// ReloadIfRunning 仅在服务运行时重载
func (d Dialect) ReloadIfRunning(ctx context.Context) error {
	if err := d.BeforeReload(); err != nil {
		return err
	}
	// 查询状态失败时返回错误，不视为未运行
	running, err := systemctl.Status(ctx, d.Service())
	if err != nil {
		return err
	}
	if !running {
		return nil
	}

	return d.reload(ctx)
}

// Test 执行配置检查，输出含 stderr
func (d Dialect) Test(ctx context.Context) (string, error) {
	return shell.Exec(ctx, d.ConfigTest())
}

func (d Dialect) reload(ctx context.Context) error {
	if err := systemctl.Reload(ctx, d.Service()); err != nil {
		out, _ := d.Test(ctx)
		return fmt.Errorf("failed to reload %s: %w; config test: %s", d.Service(), err, out)
	}

	return nil
}
