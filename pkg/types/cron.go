package types

import (
	"cmp"
	"path/filepath"
	"strings"
)

// CronConfig 计划任务结构化配置
type CronConfig struct {
	Type       string   `json:"type"`        // 子类型：backup 时为 website/mysql/postgres/path；cutoff 时为 website/container
	Flock      bool     `json:"flock"`       // 进程锁
	Targets    []string `json:"targets"`     // 目标列表
	BackupName string   `json:"backup_name"` // 目录备份的备份名称，可用占位符 {name} {parent} {path}
	Storage    uint     `json:"storage"`     // 存储 ID（0=本地）
	Keep       uint     `json:"keep"`        // 保留份数
	// URL 任务专用
	URL      string            `json:"url"`
	Method   string            `json:"method"`   // GET/POST/PUT/DELETE/PATCH/HEAD
	Headers  map[string]string `json:"headers"`  // 自定义请求头
	Body     string            `json:"body"`     // 请求体
	Timeout  uint              `json:"timeout"`  // 超时时间（秒）
	Insecure bool              `json:"insecure"` // 忽略证书校验
	Retries  uint              `json:"retries"`  // 失败重试次数
}

// BackupNameOf 把备份名称里的占位符换成目录 target 的对应部分，没有设置备份名称时用目录名
func (c CronConfig) BackupNameOf(target string) string {
	path := filepath.Clean(target)
	return strings.NewReplacer(
		"{name}", filepath.Base(path),
		"{parent}", strings.Trim(filepath.Base(filepath.Dir(path)), "/"),
		"{path}", strings.ReplaceAll(strings.Trim(path, "/"), "/", "_"),
	).Replace(cmp.Or(c.BackupName, "{name}"))
}
