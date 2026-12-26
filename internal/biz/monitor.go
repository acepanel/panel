package biz

import (
	"context"
	"log/slog"
	"maps"
	"math"
	"slices"
	"time"

	"github.com/leonelquinteros/gotext"
	"github.com/samber/lo"
	"github.com/spf13/cast"

	"github.com/acepanel/panel/v3/internal/request"
	"github.com/acepanel/panel/v3/pkg/tools"
	"github.com/acepanel/panel/v3/pkg/types"
)

type Monitor struct {
	ID        uint              `gorm:"primaryKey" json:"id"`
	Info      types.CurrentInfo `gorm:"not null;default:'{}';serializer:zstd" json:"info"`
	CreatedAt time.Time         `gorm:"index:idx_monitors_created_at" json:"created_at"`
	UpdatedAt time.Time         `json:"updated_at"`
}

// MonitorSample 采样中画图用到的部分
type MonitorSample struct {
	ID                   uint
	CreatedAt            time.Time
	CPU                  float64
	Load1, Load5, Load15 float64
	MemoryTotal          uint64
	MemoryUsed           uint64
	SwapUsed             uint64
	Net, DiskIO          []MonitorCounter
}

// MonitorCounter 设备累计字节数，网卡为收发，磁盘为读写
type MonitorCounter struct {
	Name    string
	In, Out uint64
}

type MonitorRepo interface {
	Create(monitor *Monitor) error
	ClearBefore(t time.Time) error
	Clear() error
	List(start, end time.Time) ([]*MonitorSample, error)
	TopProcesses(ids []uint) (map[uint]types.TopProcesses, error)
	VacuumDB() error
}

type MonitorUsecase struct {
	t       *gotext.Locale
	log     *slog.Logger
	repo    MonitorRepo
	setting SettingRepo
}

func NewMonitorUsecase(t *gotext.Locale, log *slog.Logger, repo MonitorRepo, setting SettingRepo) *MonitorUsecase {
	return &MonitorUsecase{t: t, log: log, repo: repo, setting: setting}
}

func (uc *MonitorUsecase) GetSetting(ctx context.Context) (*request.MonitorSetting, error) {
	monitor, err := uc.setting.Get(SettingKeyMonitor)
	if err != nil {
		return nil, err
	}
	monitorDays, err := uc.setting.Get(SettingKeyMonitorDays)
	if err != nil {
		return nil, err
	}
	monitorInterval, err := uc.setting.GetInt(SettingKeyMonitorInterval, 1)
	if err != nil {
		return nil, err
	}
	alertDays, err := uc.setting.GetInt(SettingKeyAlertLogDays, 30)
	if err != nil {
		return nil, err
	}

	setting := new(request.MonitorSetting)
	setting.Enabled = cast.ToBool(monitor)
	setting.Days = cast.ToUint(monitorDays)
	setting.Interval = uint(monitorInterval)
	setting.AlertDays = uint(alertDays)

	uc.log.Info(uc.t.Get("monitor setting viewed"), slog.String("type", OperationTypeMonitor), slog.Uint64("operator_id", OperatorID(ctx)))

	return setting, nil
}

func (uc *MonitorUsecase) UpdateSetting(ctx context.Context, setting *request.MonitorSetting) error {
	if err := uc.setting.Set(SettingKeyMonitor, cast.ToString(setting.Enabled)); err != nil {
		return err
	}
	if err := uc.setting.Set(SettingKeyMonitorDays, cast.ToString(setting.Days)); err != nil {
		return err
	}
	if err := uc.setting.Set(SettingKeyMonitorInterval, cast.ToString(setting.Interval)); err != nil {
		return err
	}

	if err := uc.setting.Set(SettingKeyAlertLogDays, cast.ToString(setting.AlertDays)); err != nil {
		return err
	}

	uc.log.Info(uc.t.Get("monitor setting updated"), slog.String("type", OperationTypeMonitor), slog.Uint64("operator_id", OperatorID(ctx)), slog.Bool("enabled", setting.Enabled), slog.Uint64("days", uint64(setting.Days)), slog.Uint64("interval", uint64(setting.Interval)), slog.Uint64("alert_days", uint64(setting.AlertDays)))

	return nil
}

func (uc *MonitorUsecase) Create(monitor *Monitor) error {
	return uc.repo.Create(monitor)
}

func (uc *MonitorUsecase) ClearBefore(t time.Time) error {
	return uc.repo.ClearBefore(t)
}

func (uc *MonitorUsecase) Clear(ctx context.Context) error {
	if err := uc.repo.Clear(); err != nil {
		return err
	}

	uc.log.Warn(uc.t.Get("monitor data cleared"), slog.String("type", OperationTypeMonitor), slog.Uint64("operator_id", OperatorID(ctx)))

	return nil
}

func (uc *MonitorUsecase) Detail(start, end time.Time) (types.MonitorDetail, error) {
	samples, err := uc.repo.List(start, end)
	if err != nil {
		return types.MonitorDetail{}, err
	}

	detail, peaks := uc.buildDetail(samples)
	ids := lo.FlatMap(peaks, func(p monitorPeaks, _ int) []uint { return []uint{p.cpu.id, p.memory.id, p.disk.id} })
	processes, err := uc.repo.TopProcesses(lo.Uniq(ids))
	if err != nil {
		return types.MonitorDetail{}, err
	}
	for _, p := range peaks {
		detail.TopProcesses = append(detail.TopProcesses, types.TopProcesses{
			CPU:    processes[p.cpu.id].CPU,
			Memory: processes[p.memory.id].Memory,
			DiskIO: processes[p.disk.id].DiskIO,
		})
	}

	return detail, nil
}

func (uc *MonitorUsecase) VacuumDB() error {
	return uc.repo.VacuumDB()
}

// buildDetail 第一条采样只作增量基准，不进时间轴
func (uc *MonitorUsecase) buildDetail(samples []*MonitorSample) (types.MonitorDetail, []monitorPeaks) {
	var detail types.MonitorDetail
	if len(samples) == 0 {
		return detail, nil
	}

	prev, samples := samples[0], samples[1:]
	// 跨几天就每几分钟合并为一点，总数与一天的采样相当
	if len(samples) > 0 {
		days := samples[len(samples)-1].CreatedAt.Sub(prev.CreatedAt).Hours() / 24
		detail.Interval = max(int(math.Ceil(days)), 1)
	}
	step := time.Duration(detail.Interval) * time.Minute
	slots := make([]int, len(samples)) // 各采样所属的点
	var last time.Time
	for i, sample := range samples {
		if at := sample.CreatedAt.Truncate(step); i == 0 || !at.Equal(last) {
			detail.Times = append(detail.Times, at.Format(time.DateTime))
			last = at
		}
		slots[i] = len(detail.Times) - 1
	}

	series := func(value func(sample *MonitorSample) float64) types.MonitorSeries {
		s := newMonitorSeries(slots)
		for i, sample := range samples {
			s.add(i, value(sample))
		}
		return s.result()
	}
	detail.Load1 = series(func(sample *MonitorSample) float64 { return sample.Load1 })
	detail.Load5 = series(func(sample *MonitorSample) float64 { return sample.Load5 })
	detail.Load15 = series(func(sample *MonitorSample) float64 { return sample.Load15 })
	detail.CPU = series(func(sample *MonitorSample) float64 { return sample.CPU })
	detail.Memory = series(func(sample *MonitorSample) float64 { return float64(sample.MemoryUsed) })
	detail.MemoryTotal = prev.MemoryTotal
	detail.Swap = series(func(sample *MonitorSample) float64 { return float64(sample.SwapUsed) })

	nets, disks := newMonitorDevices(slots), newMonitorDevices(slots)
	nets.record(-1, prev.Net, 1)
	disks.record(-1, prev.DiskIO, 1)
	peaks := make([]monitorPeaks, len(detail.Times))
	for i, sample := range samples {
		elapsed := max(sample.CreatedAt.Sub(prev.CreatedAt).Seconds(), 1)
		prev = sample
		nets.record(i, sample.Net, elapsed)
		peak := &peaks[slots[i]]
		peak.cpu.observe(sample.ID, sample.CPU)
		peak.memory.observe(sample.ID, float64(sample.MemoryUsed))
		peak.disk.observe(sample.ID, disks.record(i, sample.DiskIO, elapsed))
	}
	detail.Net = nets.result()
	detail.DiskIO = disks.result()

	return detail, peaks
}

// monitorPeaks 一个点内各指标最高的采样
type monitorPeaks struct {
	cpu, memory, disk monitorPeak
}

type monitorPeak struct {
	id    uint
	value float64
}

func (p *monitorPeak) observe(id uint, value float64) {
	if p.id == 0 || value > p.value {
		p.id, p.value = id, value
	}
}

type monitorSeries struct {
	slots  []int
	values []float64
	sum    float64
	last   float64
}

func newMonitorSeries(slots []int) *monitorSeries {
	points := 0
	if len(slots) > 0 {
		points = slots[len(slots)-1] + 1
	}
	return &monitorSeries{slots: slots, values: make([]float64, points)}
}

func (s *monitorSeries) add(idx int, value float64) {
	slot := s.slots[idx]
	s.values[slot] = max(s.values[slot], value)
	s.sum += value
	if idx == len(s.slots)-1 {
		s.last = value
	}
}

func (s *monitorSeries) result() types.MonitorSeries {
	round := func(value float64) float64 { return math.Round(value*100) / 100 }
	return types.MonitorSeries{
		Values:  lo.Map(s.values, func(value float64, _ int) float64 { return round(value) }),
		Current: round(s.last),
		Average: round(s.sum / float64(max(len(s.slots), 1))),
	}
}

type monitorDevice struct {
	last    int // 最近一次出现的采样下标
	prev    MonitorCounter
	in, out *monitorSeries
}

// monitorDevices 各设备的速率，缺席的时间点为零值
type monitorDevices struct {
	slots   []int
	devices map[string]*monitorDevice
}

func newMonitorDevices(slots []int) *monitorDevices {
	return &monitorDevices{slots: slots, devices: make(map[string]*monitorDevice)}
}

// record 返回所有设备的速率之和，idx 为 -1 时只作增量基准
func (s *monitorDevices) record(idx int, counters []MonitorCounter, elapsed float64) float64 {
	var total float64
	for _, cur := range counters {
		device, ok := s.devices[cur.Name]
		if !ok {
			device = &monitorDevice{in: newMonitorSeries(s.slots), out: newMonitorSeries(s.slots)}
			s.devices[cur.Name] = device
		}
		// 设备在上一采样点缺席时速率留零
		if ok && device.last == idx-1 {
			in := float64(s.delta(cur.In, device.prev.In)) / elapsed
			out := float64(s.delta(cur.Out, device.prev.Out)) / elapsed
			device.in.add(idx, in)
			device.out.add(idx, out)
			total += in + out
		}
		device.last, device.prev = idx, cur
	}
	return total
}

// delta 计数器归零或回绕时增量为 0
func (s *monitorDevices) delta(cur, prev uint64) uint64 {
	if cur < prev {
		return 0
	}
	return cur - prev
}

func (s *monitorDevices) result() []types.MonitorDevice {
	names := lo.Reject(slices.Sorted(maps.Keys(s.devices)), func(name string, _ int) bool { return tools.IgnoredNIC(name) })
	return lo.Map(names, func(name string, _ int) types.MonitorDevice {
		device := s.devices[name]
		return types.MonitorDevice{Name: name, In: device.in.result(), Out: device.out.result()}
	})
}
