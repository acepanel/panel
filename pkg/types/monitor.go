package types

// MonitorSeries 曲线，每点取所在时段的峰值
type MonitorSeries struct {
	Values  []float64 `json:"values"`
	Current float64   `json:"current"` // 最近一次采样
	Average float64   `json:"average"` // 全部采样的平均
}

// MonitorDevice 设备速率，单位字节每秒，网卡为收发，磁盘为读写
type MonitorDevice struct {
	Name string        `json:"name"`
	In   MonitorSeries `json:"in"`
	Out  MonitorSeries `json:"out"`
}

// MonitorDetail 容量单位为字节
type MonitorDetail struct {
	Times        []string        `json:"times"`
	Interval     int             `json:"interval"` // 每点覆盖的分钟数
	Load1        MonitorSeries   `json:"load1"`
	Load5        MonitorSeries   `json:"load5"`
	Load15       MonitorSeries   `json:"load15"`
	CPU          MonitorSeries   `json:"cpu"`
	Memory       MonitorSeries   `json:"memory"`
	MemoryTotal  uint64          `json:"memory_total"`
	Swap         MonitorSeries   `json:"swap"`
	Net          []MonitorDevice `json:"net"`
	DiskIO       []MonitorDevice `json:"disk_io"`
	TopProcesses []TopProcesses  `json:"top_processes"` // 各指标取峰值时的进程
}
