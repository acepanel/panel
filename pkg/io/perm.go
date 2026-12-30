package io

import (
	"context"
	"errors"
	"io/fs"
	"os"
	"os/user"
	"path/filepath"
	"strconv"
	"syscall"
)

// Chmod 只改 path 自身，mode 为 chmod 命令的八进制值
func Chmod(path string, mode os.FileMode) error {
	resolved, err := filepath.EvalSymlinks(path)
	if err != nil {
		return err
	}
	return Lchmod(resolved, mode)
}

// Lchmod 同 Chmod，跳过符号链接
func Lchmod(path string, mode os.FileMode) error {
	return walk(path, false, chmodFunc(mode))
}

// ChmodR 同 chmod -R，只跟随起点的符号链接
func ChmodR(ctx context.Context, path string, mode os.FileMode) error {
	resolved, err := filepath.EvalSymlinks(path)
	if err != nil {
		return err
	}
	return walk(resolved, true, chmodFunc(mode).withContext(ctx))
}

// Chown 只改 path 自身，owner/group 可为名称或数字 id
func Chown(path, owner, group string) error {
	fn, err := chownFunc(owner, group)
	if err != nil {
		return err
	}
	return walk(path, false, fn)
}

func ChownR(ctx context.Context, path, owner, group string) error {
	fn, err := chownFunc(owner, group)
	if err != nil {
		return err
	}
	return walk(path, true, fn.withContext(ctx))
}

func chmodFunc(mode os.FileMode) entryFunc {
	perm := mode.Perm()
	if mode&syscall.S_ISUID != 0 {
		perm |= os.ModeSetuid
	}
	if mode&syscall.S_ISGID != 0 {
		perm |= os.ModeSetgid
	}
	if mode&syscall.S_ISVTX != 0 {
		perm |= os.ModeSticky
	}
	return func(root *os.Root, name string, typ fs.FileMode) error {
		if typ&os.ModeSymlink != 0 {
			return nil
		}
		return root.Chmod(name, perm)
	}
}

func chownFunc(owner, group string) (entryFunc, error) {
	uid, err := lookupUID(owner)
	if err != nil {
		return nil, err
	}
	gid, err := lookupGID(group)
	if err != nil {
		return nil, err
	}
	return func(root *os.Root, name string, _ fs.FileMode) error {
		return root.Lchown(name, uid, gid)
	}, nil
}

func lookupUID(owner string) (int, error) {
	if uid, err := strconv.Atoi(owner); err == nil {
		return uid, nil
	}
	u, err := user.Lookup(owner)
	if err != nil {
		return 0, err
	}
	return strconv.Atoi(u.Uid)
}

func lookupGID(group string) (int, error) {
	if gid, err := strconv.Atoi(group); err == nil {
		return gid, nil
	}
	g, err := user.LookupGroup(group)
	if err != nil {
		return 0, err
	}
	return strconv.Atoi(g.Gid)
}

// entryFunc 处理 root 内的一个条目
type entryFunc func(root *os.Root, name string, typ fs.FileMode) error

func (fn entryFunc) withContext(ctx context.Context) entryFunc {
	return func(root *os.Root, name string, typ fs.FileMode) error {
		if err := ctx.Err(); err != nil {
			return err
		}
		return fn(root, name, typ)
	}
}

// walk 逐级打开目录执行 fn，中途被换成链接也不会越界
func walk(path string, recursive bool, fn entryFunc) error {
	dir := filepath.Dir(path)
	name, err := filepath.Rel(dir, path)
	if err != nil {
		return err
	}
	root, err := os.OpenRoot(dir)
	if err != nil {
		return err
	}
	defer func() { _ = root.Close() }()
	info, err := root.Lstat(name)
	if err != nil {
		return err
	}
	return walkEntry(root, name, info.Mode().Type(), recursive, fn)
}

// walkEntry 遇到 +i/+a 时解锁重试并恢复
func walkEntry(root *os.Root, name string, typ fs.FileMode, recursive bool, fn entryFunc) error {
	err := fn(root, name, typ)
	if errors.Is(err, fs.ErrPermission) {
		if attrs := unlock(root.OpenFile, name); attrs != 0 {
			err = fn(root, name, typ)
			relock(root.OpenFile, name, attrs)
		}
	}
	if err != nil || !recursive || !typ.IsDir() {
		return err
	}

	sub, err := root.OpenRoot(name)
	if err != nil {
		return err
	}
	defer func() { _ = sub.Close() }()
	entries, err := fs.ReadDir(sub.FS(), ".")
	if err != nil {
		return err
	}
	for _, e := range entries {
		if err = walkEntry(sub, e.Name(), e.Type(), true, fn); err != nil {
			return err
		}
	}
	return nil
}
