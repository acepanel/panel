package shell

import (
	"context"
	"errors"
	"fmt"
	"io"
	"os"
	"os/exec"
	"sync/atomic"
	"syscall"
	"time"

	"github.com/coder/websocket"
	"github.com/creack/pty"
)

// Turn PTY 终端
type Turn struct {
	ws   *websocket.Conn
	ptmx *os.File
	cmd  *exec.Cmd
	kill atomic.Pointer[time.Timer] // Close 设置的强杀定时器
}

// NewPTYTurn 在 PTY 中执行命令，调用方需负责 Close 和 Wait
func NewPTYTurn(ctx context.Context, ws *websocket.Conn, shell string) (*Turn, error) {
	cmd := exec.CommandContext(ctx, "bash", "-c", shell)
	applyEnv(cmd)
	// 交互终端需覆盖 TERM 和 LC_ALL
	cmd.Env = append(cmd.Env, "TERM=xterm-256color", "LC_ALL=C.UTF-8")

	ptmx, err := pty.Start(cmd)
	if err != nil {
		return nil, fmt.Errorf("failed to start pty: %w", err)
	}

	return &Turn{
		ws:   ws,
		ptmx: ptmx,
		cmd:  cmd,
	}, nil
}

func (t *Turn) Write(data []byte) (int, error) {
	return t.ptmx.Write(data)
}

// Close 关闭 PTY 并终止子进程
func (t *Turn) Close() {
	// 信号发给整个进程组以清理派生的子进程
	pgid := -t.cmd.Process.Pid
	_ = syscall.Kill(pgid, syscall.SIGTERM)
	t.kill.Store(time.AfterFunc(3*time.Second, func() {
		_ = syscall.Kill(pgid, syscall.SIGKILL)
	}))
	_ = t.ptmx.Close()
}

// Handle 从 WebSocket 读取输入写入 PTY
func (t *Turn) Handle(ctx context.Context) error {
	go func() { _ = t.Pipe(ctx) }()

	return RelayInput(ctx, t.ws, t, t.Resize)
}

// Pipe 从 PTY 读取输出写入 WebSocket
func (t *Turn) Pipe(ctx context.Context) error {
	buf := make([]byte, 8192)
	for {
		select {
		case <-ctx.Done():
			return ctx.Err()
		default:
			n, err := t.ptmx.Read(buf)
			if err != nil {
				if err = isPTYError(err); err != nil {
					return fmt.Errorf("failed to read from pty: %w", err)
				}
				return nil
			}
			if n > 0 {
				if err = t.ws.Write(ctx, websocket.MessageBinary, buf[:n]); err != nil {
					return fmt.Errorf("failed to write to ws: %w", err)
				}
			}
		}
	}
}

func (t *Turn) Resize(rows, cols uint16) error {
	return pty.Setsize(t.ptmx, &pty.Winsize{
		Rows: rows,
		Cols: cols,
	})
}

func (t *Turn) Wait() {
	_ = t.cmd.Wait()
	if timer := t.kill.Swap(nil); timer != nil {
		timer.Stop()
	}
}

// isPTYError 忽略 slave 端关闭后读取 master 的 EIO 和 EOF
func isPTYError(err error) error {
	if errors.Is(err, syscall.EIO) || errors.Is(err, io.EOF) {
		return nil
	}

	return err
}
