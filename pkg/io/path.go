package io

import (
	"context"
	"errors"
	"fmt"
	"io/fs"
	"os"
	"path/filepath"
	"strconv"
	"strings"

	"github.com/acepanel/panel/v3/pkg/shell"
)

func Exists(path string) bool {
	_, err := os.Stat(path)
	return err == nil
}

func Empty(path string) bool {
	files, err := os.ReadDir(path)
	return err != nil || len(files) == 0
}

func IsDir(path string) bool {
	info, err := os.Stat(path)
	return err == nil && info.IsDir()
}

// Remove 遇到 +i/+a 属性时解锁子树后重试
func Remove(path string) error {
	err := os.RemoveAll(path)
	if !errors.Is(err, fs.ErrPermission) {
		return err
	}
	_ = walk(path, true, func(root *os.Root, name string, typ fs.FileMode) error {
		if typ.IsRegular() || typ.IsDir() {
			unlock(root.OpenFile, name)
		}
		return nil
	})
	return os.RemoveAll(path)
}

// Mv 目标是最终落点而非父目录，已存在的目录会被合并
func Mv(ctx context.Context, src, dst string) error {
	if err := rename(src, dst); err == nil {
		return nil
	}
	if isRealDir(src) && isRealDir(dst) && !strings.HasPrefix(src, dst+"/") && !strings.HasPrefix(dst, src+"/") {
		return mergeDir(ctx, src, dst)
	}
	_, err := shell.Execf(ctx, "mv -fT %s %s", shell.Quote(src), shell.Quote(dst))
	return err
}

// Cp 语义同 Mv
func Cp(ctx context.Context, src, dst string) error {
	_, err := shell.Execf(ctx, "cp -a --remove-destination -T %s %s", shell.Quote(src), shell.Quote(dst))
	return err
}

// Size 用 du 统计，硬链接只计一次
func Size(ctx context.Context, path string) (int64, error) {
	out, err := shell.Execf(ctx, "du -sbD %s", shell.Quote(path))
	if err != nil {
		return 0, err
	}

	parts := strings.Fields(out)
	if len(parts) == 0 {
		return 0, fmt.Errorf("failed to parse du output: %s", out)
	}

	return strconv.ParseInt(parts[0], 10, 64)
}

// rename 遇到 +i/+a 属性时解锁重试，属性转移到新路径
func rename(src, dst string) error {
	err := os.Rename(src, dst)
	if !errors.Is(err, fs.ErrPermission) {
		return err
	}
	srcAttrs, dstAttrs := unlock(os.OpenFile, src), unlock(os.OpenFile, dst)
	if srcAttrs|dstAttrs == 0 {
		return err
	}
	if err = os.Rename(src, dst); err != nil {
		relock(os.OpenFile, src, srcAttrs)
		relock(os.OpenFile, dst, dstAttrs)
		return err
	}
	relock(os.OpenFile, dst, srcAttrs|dstAttrs)
	return nil
}

// isRealDir 不跟随符号链接的 IsDir
func isRealDir(path string) bool {
	info, err := os.Lstat(path)
	return err == nil && info.IsDir()
}

// mergeDir 同名目录递归合并，其余条目直接覆盖
func mergeDir(ctx context.Context, src, dst string) error {
	entries, err := os.ReadDir(src)
	if err != nil {
		return err
	}
	for _, e := range entries {
		if err = ctx.Err(); err != nil {
			return err
		}
		if err = Mv(ctx, filepath.Join(src, e.Name()), filepath.Join(dst, e.Name())); err != nil {
			return err
		}
	}
	return os.Remove(src)
}
