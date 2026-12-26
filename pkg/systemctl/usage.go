package systemctl

import (
	"context"
	"fmt"
	"io/fs"
	"os"
	"path/filepath"
	"slices"
	"strings"
	"time"

	"github.com/shirou/gopsutil/v4/process"
	"github.com/spf13/cast"

	"github.com/acepanel/panel/v3/pkg/io"
	"github.com/acepanel/panel/v3/pkg/shell"
)

// Usage 服务的资源占用
type Usage struct {
	Time      time.Time      `json:"time"`
	Memory    uint64         `json:"memory"` // 进程间共享的部分只计一次
	Processes []ProcessUsage `json:"processes"`
}

// ProcessUsage 进程的资源占用，CPU 时间与磁盘读写从进程启动起累计
type ProcessUsage struct {
	PID       int32     `json:"pid"`
	Name      string    `json:"name"`
	Command   string    `json:"command"`
	Username  string    `json:"username"`
	StartTime time.Time `json:"start_time"`
	Threads   int32     `json:"threads"`
	CPUTime   float64   `json:"cpu_time"` // 秒
	Memory    uint64    `json:"memory"`   // RSS
	DiskRead  uint64    `json:"disk_read"`
	DiskWrite uint64    `json:"disk_write"`
}

// GetUsage 统计服务所有进程的资源占用，服务未运行时进程列表为空
func GetUsage(ctx context.Context, name string) (*Usage, error) {
	group, err := shell.Execf(ctx, "systemctl show '%s' --property=ControlGroup --value", name)
	if err != nil {
		return nil, err
	}

	usage := &Usage{Time: time.Now(), Processes: []ProcessUsage{}}
	if group == "" {
		return usage, nil
	}

	root := "/sys/fs/cgroup"
	// cgroup v1 与混合模式下，systemd 单独使用一个层级
	if legacy := filepath.Join(root, "systemd"); io.IsDir(legacy) {
		root = legacy
	}

	var shared uint64
	for _, pid := range cgroupPIDs(filepath.Join(root, group)) {
		proc, err := process.NewProcessWithContext(ctx, pid)
		if err != nil {
			continue
		}
		item, itemShared := processUsage(proc)
		usage.Processes = append(usage.Processes, item)
		usage.Memory += item.Memory - itemShared
		shared = max(shared, itemShared)
	}
	usage.Memory += shared

	return usage, nil
}

// cgroupPIDs 读取 cgroup 及其下级的所有进程
func cgroupPIDs(dir string) []int32 {
	var pids []int32
	root := os.DirFS(dir)
	_ = fs.WalkDir(root, ".", func(path string, d fs.DirEntry, err error) error {
		if err != nil || d.Name() != "cgroup.procs" {
			return nil //nolint:nilerr
		}
		content, _ := fs.ReadFile(root, path)
		for pid := range strings.FieldsSeq(string(content)) {
			pids = append(pids, cast.ToInt32(pid))
		}
		return nil
	})
	slices.Sort(pids)
	return pids
}

// processUsage 返回进程的资源占用及其中的共享内存
func processUsage(proc *process.Process) (ProcessUsage, uint64) {
	usage := ProcessUsage{PID: proc.Pid}
	usage.Name, _ = proc.Name()
	usage.Command, _ = proc.Cmdline()
	usage.Username, _ = proc.Username()
	usage.Threads, _ = proc.NumThreads()
	if created, err := proc.CreateTime(); err == nil {
		usage.StartTime = time.UnixMilli(created)
	}
	if times, err := proc.Times(); err == nil {
		usage.CPUTime = times.User + times.System
	}
	if counters, err := proc.IOCounters(); err == nil {
		usage.DiskRead = counters.DiskReadBytes
		usage.DiskWrite = counters.DiskWriteBytes
	}

	// 依次为总量、常驻、共享的页数
	var size, resident, shared uint64
	if statm, err := os.ReadFile(fmt.Sprintf("/proc/%d/statm", proc.Pid)); err == nil {
		_, _ = fmt.Sscan(string(statm), &size, &resident, &shared)
	}
	page := uint64(os.Getpagesize()) //nolint:gosec
	usage.Memory = resident * page

	return usage, shared * page
}
