package types

import (
	"cmp"
	"path/filepath"
	"strings"
)

// CronConfig 计划任务结构化配置
type CronConfig struct {
	Type       string   `json:"type"` // backup 可选 website/mysql/postgres/path，cutoff 可选 website/container
	Flock      bool     `json:"flock"`
	Targets    []string `json:"targets"`
	BackupName string   `json:"backup_name"` // 可用占位符 {name} {parent} {path}
	Storage    uint     `json:"storage"`     // 0 表示本地
	Keep       uint     `json:"keep"`        // 保留份数
	// URL 任务专用
	URL      string            `json:"url"`
	Method   string            `json:"method"` // GET/POST/PUT/DELETE/PATCH/HEAD
	Headers  map[string]string `json:"headers"`
	Body     string            `json:"body"`
	Timeout  uint              `json:"timeout"`  // 秒
	Insecure bool              `json:"insecure"` // 忽略证书校验
	Retries  uint              `json:"retries"`
}

// BackupNameOf 展开备份名称中的占位符
func (c CronConfig) BackupNameOf(target string) string {
	path := filepath.Clean(target)
	return strings.NewReplacer(
		"{name}", filepath.Base(path),
		"{parent}", strings.Trim(filepath.Base(filepath.Dir(path)), "/"),
		"{path}", strings.ReplaceAll(strings.Trim(path, "/"), "/", "_"),
	).Replace(cmp.Or(c.BackupName, "{name}"))
}
