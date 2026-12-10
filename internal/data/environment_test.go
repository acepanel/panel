package data

import (
	"os"
	"path/filepath"
	"strings"
	"testing"
	"time"

	"github.com/libtnb/assert/check"
	"github.com/libtnb/assert/must"

	"github.com/acepanel/panel/v3/internal/app"
	"github.com/acepanel/panel/v3/pkg/io"
	"github.com/acepanel/panel/v3/pkg/shell"
)

func TestEnvironmentInstalledVersionCache(t *testing.T) {
	root := t.TempDir()
	oldRoot := app.Root
	app.Root = root
	t.Cleanup(func() { app.Root = oldRoot })

	bin := filepath.Join(root, "server", "nodejs", "20", "bin", "node")
	counter := filepath.Join(root, "probes")
	// 先删再建，与安装、更新脚本重新解包一致；每次执行在 counter 里记一笔
	install := func(version string) {
		t.Helper()
		_ = os.Remove(bin)
		must.NoError(t, io.Write(bin, "#!/bin/sh\necho x >> "+shell.Quote(counter)+"\necho v"+version+"\n", 0755))
	}
	probes := func() int {
		raw, _ := os.ReadFile(counter)
		return strings.Count(string(raw), "x")
	}

	repo := &environmentRepo{}
	check.Equal(t, repo.InstalledVersion(t.Context(), "nodejs", "20"), "")

	install("20.1.0")
	check.Equal(t, repo.InstalledVersion(t.Context(), "nodejs", "20"), "20.1.0")
	check.Equal(t, repo.InstalledVersion(t.Context(), "nodejs", "20"), "20.1.0")
	check.Equal(t, probes(), 1, check.Msgf("文件没变时应复用缓存"))

	// tar 会把 mtime 还原成归档里的时间，大小也可能相同，换了文件仍要重新探测
	info, err := os.Stat(bin)
	must.NoError(t, err)
	time.Sleep(20 * time.Millisecond) // ctime 的精度是内核时钟节拍
	install("20.2.0")
	must.NoError(t, os.Chtimes(bin, info.ModTime(), info.ModTime()))
	check.Equal(t, repo.InstalledVersion(t.Context(), "nodejs", "20"), "20.2.0")
	check.Equal(t, probes(), 2)

	must.NoError(t, os.Remove(bin))
	check.Equal(t, repo.InstalledVersion(t.Context(), "nodejs", "20"), "")
}
