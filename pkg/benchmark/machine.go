package benchmark

import (
	"context"
	"runtime"

	"github.com/shirou/gopsutil/v4/cpu"
	"github.com/shirou/gopsutil/v4/mem"
)

// MachineInfo 被测机器的概况
type MachineInfo struct {
	Model string `json:"model"`
	// Cores 物理核心数，取不到时为 0
	Cores int `json:"cores"`
	// Threads 多线程测试并行的线程数
	Threads int    `json:"threads"`
	Memory  uint64 `json:"memory"`
}

// Machine 采集被测机器的概况，取不到的项留空
func Machine(ctx context.Context) MachineInfo {
	// 部分 ARM 机器取不到型号，以架构兜底
	info := MachineInfo{Model: runtime.GOARCH, Threads: runtime.GOMAXPROCS(0)}
	if cpus, err := cpu.InfoWithContext(ctx); err == nil && len(cpus) > 0 && cpus[0].ModelName != "" {
		info.Model = cpus[0].ModelName
	}
	if cores, err := cpu.CountsWithContext(ctx, false); err == nil {
		// 容器限核时物理核心数可能多于可用线程数
		info.Cores = min(cores, info.Threads)
	}
	if stat, err := mem.VirtualMemoryWithContext(ctx); err == nil {
		info.Memory = stat.Total
	}
	return info
}
