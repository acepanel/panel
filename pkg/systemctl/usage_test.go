package systemctl

import (
	"os"
	"path/filepath"
	"testing"

	"github.com/libtnb/assert/check"
	"github.com/libtnb/assert/must"
)

func TestCgroupPIDs(t *testing.T) {
	dir := t.TempDir()
	child := filepath.Join(dir, "worker")
	must.NoError(t, os.Mkdir(child, 0o755))
	must.NoError(t, os.WriteFile(filepath.Join(dir, "cgroup.procs"), []byte("300\n12\n"), 0o644))
	must.NoError(t, os.WriteFile(filepath.Join(dir, "cgroup.threads"), []byte("999\n"), 0o644))
	must.NoError(t, os.WriteFile(filepath.Join(child, "cgroup.procs"), []byte("45\n"), 0o644))

	check.DeepEqual(t, cgroupPIDs(dir), []int32{12, 45, 300})
	check.Empty(t, cgroupPIDs(filepath.Join(dir, "missing")))
}
