package tools

import (
	"os"
	"testing"
	"time"

	"github.com/libtnb/assert/check"
	"github.com/libtnb/assert/must"
	"github.com/samber/lo"
	"github.com/shirou/gopsutil/v4/process"
)

// 占满一个核心一半的时间，两次读取之间的平均值约为单核的 50%
func TestMeterAverages(t *testing.T) {
	procs, err := process.Processes()
	must.NoError(t, err)
	procs = lo.Filter(procs, func(p *process.Process, _ int) bool { return int(p.Pid) == os.Getpid() })
	must.Len(t, procs, 1)

	total, meter := NewCPUMeter(), new(ProcessMeter)
	check.Len(t, meter.percents(procs), 0)
	for start := time.Now(); time.Since(start) < 500*time.Millisecond; {
	}
	time.Sleep(500 * time.Millisecond)

	percent := meter.percents(procs)[procs[0].Pid]
	check.Greater(t, percent, 5.0)
	check.Less(t, percent, 90.0)
	percent = total.Percent()
	check.Greater(t, percent, 0.0)
	check.LessOrEqual(t, percent, 100.0)

	// PID 被复用
	meter.times[procs[0].Pid] = 1e6
	meter.at = time.Now().Add(-time.Minute)
	percent = meter.percents(procs)[procs[0].Pid]
	check.Greater(t, percent, 0.0)
	check.Less(t, percent, 100.0)
}
