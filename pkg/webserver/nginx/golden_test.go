package nginx

import (
	"testing"

	"github.com/acepanel/panel/v3/pkg/webserver/internal/golden"
)

// goldenCustom 代理规则的自定义指令
const goldenCustom = "proxy_intercept_errors on;\n# 注释保留"

func TestGolden(t *testing.T) {
	golden.Run(t, Dialect{}, goldenCustom)
}
