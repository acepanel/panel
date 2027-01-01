package shell

import (
	"context"
	"errors"
	"io"
	"net/http"
	"net/http/httptest"
	"os"
	"os/exec"
	"path/filepath"
	"strconv"
	"strings"
	"syscall"
	"testing"
	"time"

	"github.com/libtnb/assert/check"
	"github.com/libtnb/assert/must"
)

func TestQuoteRoundTrip(t *testing.T) {
	check.Equal(t, Quote("it's"), `'it'\''s'`)
	for _, s := range []string{"plain", "a b", "it's here", "$HOME `id` \"q\"", "-dash", "中文 文件"} {
		out, err := Exec(t.Context(), "printf %s "+Quote(s))
		must.NoError(t, err)
		check.Equal(t, out, s)
	}
}

func TestExecErrorCarriesStderr(t *testing.T) {
	out, err := Exec(t.Context(), "echo out; echo boom >&2; exit 3")
	check.Equal(t, out, "out")
	must.Error(t, err)
	check.True(t, strings.Contains(err.Error(), "boom"), check.Msgf("错误应带 stderr: %v", err))
	check.True(t, strings.Contains(err.Error(), "exit status 3"), check.Msgf("错误应带退出码: %v", err))
}

func TestRemoteScript(t *testing.T) {
	if _, err := exec.LookPath("curl"); err != nil {
		t.Skip("缺少 curl")
	}
	// 本地测试服务器不走代理
	t.Setenv("no_proxy", "*")
	srv := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		switch r.URL.Path {
		case "/args.sh":
			_, _ = io.WriteString(w, `printf '%s|' "$@"`)
		case "/fail.sh":
			_, _ = io.WriteString(w, "echo ran; exit 9")
		default:
			http.Error(w, "echo not-a-script", http.StatusNotFound)
		}
	}))
	defer srv.Close()

	out, err := Exec(t.Context(), RemoteScript(srv.URL+"/args.sh", "install", "it's", "$HOME", ""))
	must.NoError(t, err)
	check.Equal(t, out, "install|it's|$HOME||")

	out, err = Exec(t.Context(), RemoteScript(srv.URL+"/fail.sh"))
	check.Equal(t, out, "ran")
	check.True(t, err != nil && strings.Contains(err.Error(), "exit status 9"), check.Msgf("应透传脚本的退出码: %v", err))

	out, err = Exec(t.Context(), RemoteScript(srv.URL+"/missing.sh"))
	check.Equal(t, out, "")
	check.True(t, err != nil && strings.Contains(err.Error(), "exit status 22"), check.Msgf("HTTP 错误应以 curl 的退出码失败: %v", err))

	closed := httptest.NewServer(http.NotFoundHandler())
	closed.Close()
	_, err = Exec(t.Context(), RemoteScript(closed.URL+"/args.sh"))
	check.Error(t, err, check.Msgf("下载失败不应记为成功"))
}

func TestExecCancelKillsProcessGroup(t *testing.T) {
	pidFile := filepath.Join(t.TempDir(), "pid")
	ctx, cancel := context.WithTimeout(t.Context(), 300*time.Millisecond)
	defer cancel()

	_, err := Exec(ctx, "sleep 30 & echo $! > "+Quote(pidFile)+"; wait")
	must.Error(t, err)

	raw, err := os.ReadFile(pidFile)
	must.NoError(t, err)
	pid, err := strconv.Atoi(strings.TrimSpace(string(raw)))
	must.NoError(t, err)
	for range 20 {
		if syscall.Kill(pid, 0) != nil {
			return
		}
		time.Sleep(50 * time.Millisecond)
	}
	t.Fatalf("孙子进程 %d 仍然存活", pid)
}

func TestExecWithLogCancelWaitsForCleanup(t *testing.T) {
	dir := t.TempDir()
	ready, done := filepath.Join(dir, "ready"), filepath.Join(dir, "done")
	ctx, cancel := context.WithCancel(t.Context())
	defer cancel()
	go func() {
		for range 100 {
			if _, err := os.Stat(ready); err == nil {
				break
			}
			time.Sleep(20 * time.Millisecond)
		}
		cancel()
	}()

	// 外层 bash 先退出，内层仍在清理
	inner := "trap 'sleep 0.3; touch " + done + "; exit' TERM; touch " + ready + "; while :; do sleep 0.05; done"
	err := ExecWithLog(ctx, "bash -c "+Quote(inner)+"; true", filepath.Join(dir, "log"))
	check.True(t, errors.Is(err, context.Canceled), check.Msgf("应报取消: %v", err))
	_, err = os.Stat(done)
	check.NoError(t, err)
}

func TestExecWaitDelayTruncates(t *testing.T) {
	start := time.Now()
	out, err := Exec(t.Context(), "echo hi; sleep 6 &")
	check.Equal(t, out, "hi")
	check.True(t, errors.Is(err, exec.ErrWaitDelay), check.Msgf("应报宽限期超时: %v", err))
	check.True(t, time.Since(start) < 5*time.Second, check.Msgf("不应等到 sleep 结束"))
}

func TestExecfWithTimeout(t *testing.T) {
	_, err := ExecfWithTimeout(t.Context(), 200*time.Millisecond, "sleep 5")
	must.Error(t, err)
	check.True(t, strings.HasSuffix(err.Error(), "timeout"), check.Msgf("应报 timeout: %v", err))
}

func TestExecWithPipePropagatesFailure(t *testing.T) {
	r, err := ExecWithPipe(t.Context(), "echo partial; exit 2")
	must.NoError(t, err)
	var sb strings.Builder
	buf := make([]byte, 64)
	for {
		n, readErr := r.Read(buf)
		sb.Write(buf[:n])
		if readErr != nil {
			err = readErr
			break
		}
	}
	check.Equal(t, strings.TrimSpace(sb.String()), "partial")
	check.True(t, err != nil && strings.Contains(err.Error(), "exit status 2"), check.Msgf("读端应收到失败: %v", err))
}
