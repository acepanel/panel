package service

import (
	"testing"

	"github.com/libtnb/assert/check"
	"github.com/samber/lo"

	"github.com/acepanel/panel/v3/pkg/types"
)

// 主键并列时按 PID 定序，降序整体取反，翻页时才不会重复或遗漏
func TestSortProcesses(t *testing.T) {
	data := []types.ProcessData{{PID: 3}, {PID: 1, CPU: 5}, {PID: 4}, {PID: 2}}
	pids := func() []int32 {
		return lo.Map(data, func(p types.ProcessData, _ int) int32 { return p.PID })
	}
	s := &ProcessService{}

	s.sortProcesses(data, "cpu", "desc")
	check.DeepEqual(t, pids(), []int32{1, 4, 3, 2})

	s.sortProcesses(data, "cpu", "asc")
	check.DeepEqual(t, pids(), []int32{2, 3, 4, 1})

	s.sortProcesses(data, "pid", "desc")
	check.DeepEqual(t, pids(), []int32{4, 3, 2, 1})
}
