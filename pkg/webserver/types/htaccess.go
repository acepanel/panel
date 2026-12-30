package types

import (
	"fmt"
	"os"
	"path/filepath"
	"syscall"

	"github.com/acepanel/panel/v3/pkg/io"
)

// Htaccess 网站根目录下的 .htaccess，值为根目录
type Htaccess string

func (h Htaccess) Read() string {
	content, _ := io.ReadNoFollow(h.path())
	return content
}

// Write 内容为空时删除文件，内容未变时不写入
func (h Htaccess) Write(content string) error {
	path := h.path()
	if content == h.Read() {
		return nil
	}
	if content == "" {
		if err := os.Remove(path); err != nil && !os.IsNotExist(err) {
			return fmt.Errorf("failed to remove .htaccess: %w", err)
		}
		return nil
	}

	// 新建文件沿用根目录的属主，供网站程序改写
	if file, err := os.OpenFile(path, os.O_WRONLY|os.O_CREATE|os.O_EXCL, 0644); err == nil {
		if info, err := os.Stat(string(h)); err == nil {
			if stat, ok := info.Sys().(*syscall.Stat_t); ok {
				_ = file.Chown(int(stat.Uid), int(stat.Gid))
			}
		}
		_ = file.Close()
	}
	if err := io.WriteNoFollow(path, content, 0644); err != nil {
		return fmt.Errorf("failed to write .htaccess: %w", err)
	}
	return nil
}

func (h Htaccess) path() string {
	return filepath.Join(string(h), ".htaccess")
}
