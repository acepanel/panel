package apache

import (
	"testing"

	"github.com/acepanel/panel/v3/pkg/webserver/internal/golden"
)

// goldenCustom 代理规则的原生自定义指令
const goldenCustom = "Header always set X-Custom value\n# 注释保留"

func TestGolden(t *testing.T) {
	golden.Run(t, Dialect{}, goldenCustom)
}
