package storage

import (
	"context"
	"io"
	"os"
	"path/filepath"
	"strings"
	"time"

	"github.com/samber/lo"
)

type File struct {
	Name    string
	Size    int64
	ModTime time.Time
}

type Storage interface {
	Delete(ctx context.Context, file ...string) error
	// List 列出目录下的文件，不含子目录
	List(ctx context.Context, path string) ([]File, error)
	Put(ctx context.Context, file string, content io.Reader) error
}

// Renamer 支持服务端改名的存储器，上传先写临时名再改名
type Renamer interface {
	Rename(ctx context.Context, src, dst string) error
}

// ctxReader 让不支持 context 的写入响应取消
type ctxReader struct {
	ctx context.Context
	r   io.Reader
}

func (c *ctxReader) Read(p []byte) (int, error) {
	if err := c.ctx.Err(); err != nil {
		return 0, err
	}
	return c.r.Read(p)
}

// joinPath 拼接存储器内路径，base 为空时不产生绝对路径
func joinPath(base, path string) string {
	return filepath.Join(base, strings.TrimPrefix(path, "/"))
}

func toFiles(entries []os.FileInfo) []File {
	return lo.FilterMap(entries, func(entry os.FileInfo, _ int) (File, bool) {
		return File{Name: entry.Name(), Size: entry.Size(), ModTime: entry.ModTime()}, !entry.IsDir()
	})
}
