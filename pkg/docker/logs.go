package docker

import (
	"io"

	"github.com/moby/moby/api/pkg/stdcopy"
)

// CopyLogs 把容器日志写入 dst，非 TTY 容器的日志需解复用
func CopyLogs(dst io.Writer, src io.Reader, tty bool) error {
	if tty {
		_, err := io.Copy(dst, src)
		return err
	}
	_, err := stdcopy.StdCopy(dst, dst, src)
	return err
}
