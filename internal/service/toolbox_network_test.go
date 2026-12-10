package service

import (
	"slices"
	"testing"

	"github.com/libtnb/assert/check"
)

// 主键并列时依次按 PID、类型、地址定序，降序整体取反
func TestSortConnections(t *testing.T) {
	sorted := []networkConnection{
		{Type: "tcp", PID: 1, Local: "0.0.0.0:22"},
		{Type: "tcp", PID: 2, Local: "0.0.0.0:443"},
		{Type: "tcp", PID: 2, Local: "0.0.0.0:53"},
		{Type: "udp", PID: 2, Local: "0.0.0.0:53"},
	}
	data := []networkConnection{sorted[3], sorted[1], sorted[0], sorted[2]}
	s := &ToolboxNetworkService{}

	s.sortConnections(data, "type", "asc")
	check.DeepEqual(t, data, sorted)

	reversed := slices.Clone(sorted)
	slices.Reverse(reversed)
	s.sortConnections(data, "pid", "desc")
	check.DeepEqual(t, data, reversed)
}
