package tools

import (
	"time"

	"github.com/samber/lo"
	"github.com/shirou/gopsutil/v4/cpu"
	"github.com/shirou/gopsutil/v4/process"
)

// CPUMeter 计算两次读取之间的平均 CPU 使用率
type CPUMeter struct {
	last cpu.TimesStat
}

func NewCPUMeter() *CPUMeter {
	meter := new(CPUMeter)
	meter.Percent()
	return meter
}

func (m *CPUMeter) Percent() float64 {
	times, err := cpu.Times(false)
	if err != nil || len(times) == 0 {
		return 0
	}
	last, cur := m.last, times[0]
	m.last = cur

	total := m.total(cur) - m.total(last)
	if total <= 0 {
		return 0
	}
	idle := cur.Idle + cur.Iowait - last.Idle - last.Iowait
	return lo.Clamp((1-idle/total)*100, 0, 100)
}

// total Guest 已计入 User，不重复相加
func (m *CPUMeter) total(t cpu.TimesStat) float64 {
	return t.User + t.System + t.Nice + t.Idle + t.Iowait + t.Irq + t.Softirq + t.Steal
}

// ProcessMeter 计算各进程两次读取之间的平均 CPU 使用率，单核满载为 100
type ProcessMeter struct {
	at    time.Time
	times map[processKey]float64 // 累计 CPU 秒数
}

// processKey PID 会被复用，须连同创建时间识别
type processKey struct {
	pid     int32
	created int64
}

func NewProcessMeter() *ProcessMeter {
	meter := new(ProcessMeter)
	if procs, err := process.Processes(); err == nil {
		meter.percents(procs)
	}
	return meter
}

// percents 首次读取没有基准，返回空
func (m *ProcessMeter) percents(procs []*process.Process) map[int32]float64 {
	now := time.Now()
	elapsed := now.Sub(m.at).Seconds()
	first := m.at.IsZero()

	times := make(map[processKey]float64, len(procs))
	percents := make(map[int32]float64, len(procs))
	for _, p := range procs {
		stat, err := p.Times()
		if err != nil {
			continue
		}
		created, _ := p.CreateTime()
		key := processKey{pid: p.Pid, created: created}
		times[key] = stat.User + stat.System
		if !first {
			percents[p.Pid] = (times[key] - m.times[key]) / elapsed * 100
		}
	}
	m.at, m.times = now, times

	return percents
}
