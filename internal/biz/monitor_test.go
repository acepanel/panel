package biz_test

import (
	"testing"
	"time"

	"github.com/libtnb/assert/check"
	"github.com/libtnb/assert/must"

	"github.com/acepanel/panel/v3/internal/biz"
	mocks "github.com/acepanel/panel/v3/internal/mocks/biz"
	"github.com/acepanel/panel/v3/pkg/types"
)

// monitorDetail 进程的 Value 即采样的编号
func monitorDetail(t *testing.T, samples []*biz.MonitorSample) types.MonitorDetail {
	t.Helper()
	for i, sample := range samples {
		sample.ID = uint(i + 1)
	}
	usecase := biz.NewMonitorUsecase(nil, nil, &mocks.MonitorRepo{
		ListFunc: func(time.Time, time.Time) ([]*biz.MonitorSample, error) { return samples, nil },
		TopProcessesFunc: func(ids []uint) (map[uint]types.TopProcesses, error) {
			processes := make(map[uint]types.TopProcesses, len(ids))
			for _, id := range ids {
				stat := []types.ProcessStat{{Value: float64(id)}}
				processes[id] = types.TopProcesses{CPU: stat, Memory: stat, DiskIO: stat}
			}
			return processes, nil
		},
	}, nil)
	detail, err := usecase.Detail(time.Time{}, time.Time{})
	must.NoError(t, err)
	return detail
}

func TestMonitorDetailEmpty(t *testing.T) {
	check.DeepEqual(t, monitorDetail(t, nil), types.MonitorDetail{})
	check.Len(t, monitorDetail(t, []*biz.MonitorSample{{}}).Times, 0)
}

func TestMonitorDetailRate(t *testing.T) {
	base := time.Date(2026, 1, 1, 0, 0, 0, 0, time.UTC)
	detail := monitorDetail(t, []*biz.MonitorSample{
		{
			CreatedAt: base, MemoryTotal: 2048,
			Net:    []biz.MonitorCounter{{Name: "lo", Out: 1}, {Name: "veth0b28054", Out: 1}, {Name: "br-0334235e16fc", In: 1}, {Name: "eth0", In: 6000, Out: 1200}},
			DiskIO: []biz.MonitorCounter{{Name: "vda", In: 60, Out: 120}},
		},
		{
			CreatedAt: base.Add(time.Minute),
			Net:       []biz.MonitorCounter{{Name: "lo", Out: 2}, {Name: "eth0", In: 12000, Out: 4200}},
			DiskIO:    []biz.MonitorCounter{{Name: "vda", In: 660, Out: 1920}},
		},
		// 重启后计数器归零
		{
			CreatedAt: base.Add(2 * time.Minute),
			Net:       []biz.MonitorCounter{{Name: "eth0", In: 60, Out: 60}},
			DiskIO:    []biz.MonitorCounter{{Name: "vda", In: 6, Out: 6}},
		},
	})

	check.Equal(t, detail.Interval, 1)
	check.Equal(t, detail.MemoryTotal, uint64(2048))
	check.DeepEqual(t, detail.Times, []string{"2026-01-01 00:01:00", "2026-01-01 00:02:00"})
	check.DeepEqual(t, detail.Net, []types.MonitorDevice{{
		Name: "eth0",
		In:   types.MonitorSeries{Values: []float64{100, 0}, Average: 50},
		Out:  types.MonitorSeries{Values: []float64{50, 0}, Average: 25},
	}})
	check.DeepEqual(t, detail.DiskIO, []types.MonitorDevice{{
		Name: "vda",
		In:   types.MonitorSeries{Values: []float64{10, 0}, Average: 5},
		Out:  types.MonitorSeries{Values: []float64{30, 0}, Average: 15},
	}})
}

func TestMonitorDetailAlignsDevices(t *testing.T) {
	base := time.Date(2026, 1, 1, 0, 0, 0, 0, time.UTC)
	eth0 := func(out uint64) biz.MonitorCounter { return biz.MonitorCounter{Name: "eth0", Out: out * 60} }
	wg0 := func(out uint64) biz.MonitorCounter { return biz.MonitorCounter{Name: "wg0", Out: out * 60} }
	detail := monitorDetail(t, []*biz.MonitorSample{
		{CreatedAt: base, Net: []biz.MonitorCounter{eth0(0)}},
		{CreatedAt: base.Add(1 * time.Minute), Net: []biz.MonitorCounter{eth0(1)}},
		{CreatedAt: base.Add(2 * time.Minute), Net: []biz.MonitorCounter{eth0(2), wg0(500)}},
		{CreatedAt: base.Add(3 * time.Minute), Net: []biz.MonitorCounter{eth0(3), wg0(505)}},
		{CreatedAt: base.Add(4 * time.Minute), Net: []biz.MonitorCounter{eth0(4)}},
		{CreatedAt: base.Add(5 * time.Minute), Net: []biz.MonitorCounter{eth0(5), wg0(900)}},
	})

	must.Len(t, detail.Net, 2)
	check.Equal(t, detail.Net[0].Name, "eth0")
	check.DeepEqual(t, detail.Net[0].Out.Values, []float64{1, 1, 1, 1, 1})
	check.Equal(t, detail.Net[1].Name, "wg0")
	check.DeepEqual(t, detail.Net[1].Out.Values, []float64{0, 0, 5, 0, 0})
	check.DeepEqual(t, detail.Net[1].In.Values, []float64{0, 0, 0, 0, 0})
}

// 两天以上每两分钟合并为一点，保留峰值，平均值仍按全部采样计算
func TestMonitorDetailMerges(t *testing.T) {
	base := time.Date(2026, 1, 1, 0, 0, 0, 0, time.UTC)
	disk := func(in uint64) []biz.MonitorCounter { return []biz.MonitorCounter{{Name: "vda", In: in}} }
	detail := monitorDetail(t, []*biz.MonitorSample{
		{CreatedAt: base, DiskIO: disk(0)},
		{CreatedAt: base.Add(2 * time.Minute), CPU: 10, MemoryUsed: 300, DiskIO: disk(120)},
		{CreatedAt: base.Add(3 * time.Minute), CPU: 90, MemoryUsed: 200, DiskIO: disk(720)},
		{CreatedAt: base.Add(4 * time.Minute), CPU: 30, MemoryUsed: 100, DiskIO: disk(720)},
		{CreatedAt: base.Add(48 * time.Hour), CPU: 20, MemoryUsed: 400, DiskIO: disk(720)},
	})

	check.Equal(t, detail.Interval, 2)
	check.DeepEqual(t, detail.Times, []string{"2026-01-01 00:02:00", "2026-01-01 00:04:00", "2026-01-03 00:00:00"})
	check.DeepEqual(t, detail.CPU, types.MonitorSeries{Values: []float64{90, 30, 20}, Current: 20, Average: 37.5})
	check.DeepEqual(t, detail.Memory, types.MonitorSeries{Values: []float64{300, 100, 400}, Current: 400, Average: 250})
	must.Len(t, detail.DiskIO, 1)
	check.DeepEqual(t, detail.DiskIO[0].In, types.MonitorSeries{Values: []float64{10, 0, 0}, Average: 2.75})

	// 各指标的进程取自各自的峰值时刻
	must.Len(t, detail.TopProcesses, 3)
	check.Equal(t, detail.TopProcesses[0].CPU[0].Value, float64(3))
	check.Equal(t, detail.TopProcesses[0].Memory[0].Value, float64(2))
	check.Equal(t, detail.TopProcesses[0].DiskIO[0].Value, float64(3))
	check.Equal(t, detail.TopProcesses[2].CPU[0].Value, float64(5))
}
