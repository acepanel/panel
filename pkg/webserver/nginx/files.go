package nginx

import (
	"fmt"
	"os"

	"github.com/acepanel/panel/v3/pkg/webserver/conf"
)

// writeFragment 写入片段，首行为生成标记
func writeFragment(path string, nodes ...conf.Node) error {
	cfg := conf.NewGenerated()
	cfg.Append(nodes...)
	if err := os.WriteFile(path, []byte(Export(cfg)), 0600); err != nil {
		return fmt.Errorf("failed to write config: %w", err)
	}
	return nil
}
