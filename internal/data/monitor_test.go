package data

import (
	"testing"
	"time"

	"github.com/go-gormigrate/gormigrate/v2"
	"github.com/libtnb/assert/check"
	"github.com/libtnb/assert/must"
	"github.com/libtnb/sqlite"
	"github.com/shirou/gopsutil/v4/disk"
	"github.com/shirou/gopsutil/v4/load"
	"github.com/shirou/gopsutil/v4/mem"
	"github.com/shirou/gopsutil/v4/net"
	"gorm.io/gorm"

	"github.com/acepanel/panel/v3/internal/biz"
	"github.com/acepanel/panel/v3/internal/migration"
	"github.com/acepanel/panel/v3/pkg/types"
)

func TestMonitorList(t *testing.T) {
	must.NoError(t, registerZstdSerializer())
	db, err := gorm.Open(sqlite.Open("file::memory:"), &gorm.Config{SkipDefaultTransaction: true})
	must.NoError(t, err)
	// file::memory: 每连接独立库
	sqlDB, err := db.DB()
	must.NoError(t, err)
	sqlDB.SetMaxOpenConns(1)
	must.NoError(t, gormigrate.New(db, nil, migration.MonitorMigrations).Migrate())
	repo := &monitorRepo{db: db}

	base := time.Date(2026, 1, 1, 0, 0, 0, 0, time.Local)
	monitors := make([]*biz.Monitor, 2500)
	for i := range monitors {
		n := uint64(i)
		monitors[i] = &biz.Monitor{
			CreatedAt: base.Add(time.Duration(i) * time.Minute),
			Info: types.CurrentInfo{
				Percent:      float64(i) / 100,
				Load:         &load.AvgStat{Load1: 1.5, Load5: 2.5, Load15: 3.5},
				Mem:          &mem.VirtualMemoryStat{Total: 1 << 40, Used: n},
				Swap:         &mem.SwapMemoryStat{Used: n + 1},
				Net:          []net.IOCountersStat{{Name: "eth0", BytesRecv: n + 2, BytesSent: n + 3}},
				DiskIO:       []disk.IOCountersStat{{Name: "vda", ReadBytes: n + 4, WriteBytes: n + 5}},
				TopProcesses: types.TopProcesses{CPU: []types.ProcessStat{{PID: int32(i)}}},
			},
		}
	}
	must.NoError(t, db.CreateInBatches(monitors, 100).Error)

	samples, err := repo.List(base.Add(100*time.Minute), base.Add(2399*time.Minute))
	must.NoError(t, err)
	must.Len(t, samples, 2300)
	for i, sample := range samples {
		n := uint64(i + 100)
		must.True(t, sample.CreatedAt.Equal(base.Add(time.Duration(n)*time.Minute)))
		sample.CreatedAt = time.Time{}
		must.DeepEqual(t, sample, &biz.MonitorSample{
			ID: uint(n + 1), CPU: float64(n) / 100, Load1: 1.5, Load5: 2.5, Load15: 3.5,
			MemoryTotal: 1 << 40, MemoryUsed: n, SwapUsed: n + 1,
			Net:    []biz.MonitorCounter{{Name: "eth0", In: n + 2, Out: n + 3}},
			DiskIO: []biz.MonitorCounter{{Name: "vda", In: n + 4, Out: n + 5}},
		})
	}

	processes, err := repo.TopProcesses([]uint{1, 2500})
	must.NoError(t, err)
	must.Len(t, processes, 2)
	check.Equal(t, processes[2500].CPU[0].PID, int32(2499))

	samples, err = repo.List(base.AddDate(1, 0, 0), base.AddDate(2, 0, 0))
	must.NoError(t, err)
	check.Len(t, samples, 0)
}
