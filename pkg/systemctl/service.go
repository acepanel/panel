package systemctl

import (
	"context"
	"encoding/json"
	"slices"
	"strconv"
	"strings"
	"time"

	"github.com/shirou/gopsutil/v4/process"
	"github.com/spf13/cast"

	"github.com/acepanel/panel/v3/pkg/shell"
)

type ServiceInfo struct {
	Status string  // active、inactive、failed 等
	PID    int     // 主进程
	Memory int64   // RSS，单位字节
	CPU    float64 // 百分比
	Uptime string  // 如 1d 2h 3m
}

type Unit struct {
	Name        string `json:"name"`
	Description string `json:"description"`
}

// ListUnits 列出可被依赖的 service、socket、target、mount 单元
func ListUnits(ctx context.Context) ([]Unit, error) {
	var files []struct {
		UnitFile string `json:"unit_file"`
		State    string `json:"state"`
	}
	var loaded []struct {
		Unit        string `json:"unit"`
		Load        string `json:"load"`
		Description string `json:"description"`
	}
	if err := listJSON(ctx, "list-unit-files", &files); err != nil {
		return nil, err
	}
	if err := listJSON(ctx, "list-units --all", &loaded); err != nil {
		return nil, err
	}

	// 合并 unit 文件与已加载单元，只有后者有描述
	descriptions := make(map[string]string)
	for _, f := range files {
		// 模板单元要实例化才能引用，屏蔽的单元无法启动
		if !strings.Contains(f.UnitFile, "@.") && !strings.HasPrefix(f.State, "masked") {
			descriptions[f.UnitFile] = ""
		}
	}
	for _, u := range loaded {
		if u.Load == "loaded" {
			descriptions[u.Unit] = u.Description
		}
	}

	units := make([]Unit, 0, len(descriptions))
	for name, description := range descriptions {
		units = append(units, Unit{Name: name, Description: description})
	}
	slices.SortFunc(units, func(a, b Unit) int {
		return strings.Compare(strings.ToLower(a.Name), strings.ToLower(b.Name))
	})

	return units, nil
}

func GetServiceInfo(ctx context.Context, name string) (*ServiceInfo, error) {
	output, err := shell.Execf(ctx, "systemctl show '%s' --property=ActiveState,MainPID,ExecMainStartTimestamp --no-pager", name)
	if err != nil {
		return nil, err
	}

	info := &ServiceInfo{}
	for line := range strings.SplitSeq(output, "\n") {
		parts := strings.SplitN(line, "=", 2)
		if len(parts) != 2 {
			continue
		}
		key, value := parts[0], parts[1]
		switch key {
		case "ActiveState":
			info.Status = value
		case "MainPID":
			info.PID = cast.ToInt(value)
		case "ExecMainStartTimestamp":
			// 形如 Mon 2024-01-01 12:00:00 UTC
			if value != "" && value != "n/a" {
				info.Uptime = calcUptime(value)
			}
		}
	}

	if info.PID > 0 {
		if proc, err := process.NewProcess(int32(info.PID)); err == nil { //nolint:gosec
			if memInfo, err := proc.MemoryInfo(); err == nil && memInfo != nil {
				info.Memory = int64(memInfo.RSS) //nolint:gosec
			}
			if cpu, err := proc.CPUPercent(); err == nil {
				info.CPU = cpu
			}
		}
	}

	return info, nil
}

// Status 判断服务是否运行
func Status(ctx context.Context, name string) (bool, error) {
	// 服务未运行时 is-active 返回非零，只把 ctx 错误视为失败
	output, err := shell.Execf(ctx, "systemctl is-active '%s'", name)
	if err != nil && ctx.Err() != nil {
		return false, ctx.Err()
	}
	return output == "active", nil
}

// IsEnabled 判断服务是否启用，static 与 indirect 也算
func IsEnabled(ctx context.Context, name string) (bool, error) {
	// 服务禁用时 is-enabled 返回非零
	out, err := shell.Execf(ctx, "systemctl is-enabled '%s'", name)
	if err != nil && ctx.Err() != nil {
		return false, ctx.Err()
	}
	return out == "enabled" || out == "static" || out == "indirect", nil
}

// Start 启动服务，先清零启动计数，避免触发 systemd 的频率限制
func Start(ctx context.Context, name string) error {
	return change(ctx, "systemctl reset-failed '%[1]s' 2>/dev/null; systemctl start '%[1]s'", name)
}

func Stop(ctx context.Context, name string) error {
	return change(ctx, "systemctl stop '%s'", name)
}

// Restart 重启服务，先清零启动计数，避免触发 systemd 的频率限制
func Restart(ctx context.Context, name string) error {
	return change(ctx, "systemctl reset-failed '%[1]s' 2>/dev/null; systemctl restart '%[1]s'", name)
}

func Reload(ctx context.Context, name string) error {
	return change(ctx, "systemctl reload '%s'", name)
}

func Enable(ctx context.Context, name string) error {
	return change(ctx, "systemctl enable '%s'", name)
}

func Disable(ctx context.Context, name string) error {
	return change(ctx, "systemctl disable '%s'", name)
}

func DaemonReload(ctx context.Context) error {
	return change(ctx, "systemctl daemon-reload")
}

func listJSON(ctx context.Context, command string, v any) error {
	output, err := shell.Execf(ctx, "systemctl %s --type=service,socket,target,mount --output=json --no-pager", command)
	if err != nil {
		return err
	}
	return json.Unmarshal([]byte(output), v)
}

func calcUptime(startTime string) string {
	layouts := []string{
		"Mon 2006-01-02 15:04:05 MST",
		"Mon 2006-01-02 15:04:05 -0700",
	}

	var t time.Time
	var err error
	for _, layout := range layouts {
		t, err = time.Parse(layout, startTime)
		if err == nil {
			break
		}
	}
	if err != nil {
		return ""
	}

	duration := time.Since(t)
	days := int(duration.Hours() / 24)
	hours := int(duration.Hours()) % 24
	minutes := int(duration.Minutes()) % 60

	if days > 0 {
		return strconv.Itoa(days) + "d " + strconv.Itoa(hours) + "h " + strconv.Itoa(minutes) + "m"
	}
	if hours > 0 {
		return strconv.Itoa(hours) + "h " + strconv.Itoa(minutes) + "m"
	}
	return strconv.Itoa(minutes) + "m"
}

// change 执行 systemd 变更命令，不随请求取消中断
func change(ctx context.Context, shellCmd string, args ...any) error {
	_, err := shell.ExecfWithTimeout(context.WithoutCancel(ctx), 2*time.Minute, shellCmd, args...)
	return err
}
