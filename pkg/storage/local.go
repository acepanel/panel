package storage

import (
	"context"
	"errors"
	"fmt"
	"io"
	"io/fs"
	"os"
	"path/filepath"

	"github.com/shirou/gopsutil/v4/disk"
)

type localStorage struct {
	basePath string
}

func NewLocal(basePath string) (Storage, error) {
	if basePath == "" {
		return nil, errors.New("base path is empty")
	}
	return &localStorage{
		basePath: basePath,
	}, nil
}

func (l *localStorage) Delete(_ context.Context, files ...string) error {
	for _, file := range files {
		if err := os.Remove(joinPath(l.basePath, file)); err != nil && !os.IsNotExist(err) {
			return err
		}
	}
	return nil
}

func (l *localStorage) List(_ context.Context, path string) ([]File, error) {
	dir, err := os.Open(joinPath(l.basePath, path))
	if err != nil {
		return nil, err
	}
	defer func() { _ = dir.Close() }()

	entries, err := dir.Readdir(-1)
	if err != nil {
		return nil, err
	}
	return toFiles(entries), nil
}

func (l *localStorage) Put(ctx context.Context, file string, content io.Reader) error {
	fullPath := joinPath(l.basePath, file)

	if err := os.MkdirAll(filepath.Dir(fullPath), 0755); err != nil {
		return err
	}

	if err := l.preCheck(filepath.Dir(fullPath), content); err != nil {
		return fmt.Errorf("pre check path failed: %w", err)
	}

	f, err := os.OpenFile(fullPath, os.O_CREATE|os.O_WRONLY|os.O_TRUNC, 0644)
	if err != nil {
		return err
	}

	if _, err = io.Copy(f, &ctxReader{ctx: ctx, r: content}); err != nil {
		_ = f.Close()
		return err
	}

	// 写入错误可能到 Close 才暴露，不能忽略
	return f.Close()
}

func (l *localStorage) Rename(_ context.Context, src, dst string) error {
	return os.Rename(joinPath(l.basePath, src), joinPath(l.basePath, dst))
}

// preCheck 内容大小已知时预先检查磁盘剩余空间
func (l *localStorage) preCheck(dir string, content io.Reader) error {
	file, ok := content.(interface{ Stat() (fs.FileInfo, error) })
	if !ok {
		return nil
	}
	info, err := file.Stat()
	if err != nil {
		return err
	}
	usage, err := disk.Usage(dir)
	if err != nil {
		return err
	}

	if uint64(max(info.Size(), 0)) > usage.Free {
		return errors.New("insufficient backup directory space")
	}
	// btrfs 这类文件系统不报 inode 数
	if usage.InodesTotal > 0 && usage.InodesFree == 0 {
		return errors.New("insufficient backup directory inode")
	}

	return nil
}
