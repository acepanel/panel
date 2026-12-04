package data

import (
	"testing"

	"github.com/libtnb/assert/check"

	"github.com/acepanel/panel/v3/pkg/types"
)

// 目录备份的归档和清理用同一个备份名称，占位符按各自的目录渲染
func TestCronGenerateScriptPathBackup(t *testing.T) {
	config := types.CronConfig{
		Type:       "path",
		Targets:    []string{"/opt/blog/data", "/opt/shop/bin/data/"},
		BackupName: "{parent}-{name}@{path}",
		Storage:    1,
		Keep:       3,
	}
	check.Contains(t, new(cronRepo).GenerateScript("backup", config, ""), `
acepanel backup path -p '/opt/blog/data' -n 'blog-data@opt_blog_data' -s '1'
acepanel backup path -p '/opt/shop/bin/data/' -n 'bin-data@opt_shop_bin_data' -s '1'
acepanel backup clear -t path -f 'blog-data@opt_blog_data' -k '3' -s '1'
acepanel backup clear -t path -f 'bin-data@opt_shop_bin_data' -k '3' -s '1'
`)

	// 没有设置备份名称时用目录名，根目录下的目录没有上级目录名
	config.BackupName = ""
	check.Equal(t, config.BackupNameOf("/opt/blog/data"), "data")
	config.BackupName = "{parent}_{name}"
	check.Equal(t, config.BackupNameOf("/data"), "_data")
}
