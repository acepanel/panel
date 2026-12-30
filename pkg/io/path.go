package io

import (
	"context"
	"errors"
	"fmt"
	"io/fs"
	"os"
	"os/user"
	"path/filepath"
	"strconv"
	"strings"
	"syscall"

	"github.com/acepanel/panel/v3/pkg/chattr"
	"github.com/acepanel/panel/v3/pkg/shell"
)

// applyFunc 作用于 root 内的一个条目
type applyFunc func(root *os.Root, name string, typ fs.FileMode) error

type lockedFile struct {
	path  string
	attrs uint32
}

// Remove 遇到 +i/+a 属性时解锁子树后重试
func Remove(path string) error {
	err := os.RemoveAll(path)
	if !errors.Is(err, fs.ErrPermission) {
		return err
	}
	unlockTree(path)
	return os.RemoveAll(path)
}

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
	return applyPath(path, chmodFn(mode).unlocked)
}

// ChmodR 同 chmod -R，只跟随起点的符号链接
func ChmodR(ctx context.Context, path string, mode os.FileMode) error {
	if resolved, err := filepath.EvalSymlinks(path); err == nil {
		path = resolved
	}
	return applyPath(path, chmodFn(mode).recursive(ctx))
}

// Chown 只改 path 自身，owner/group 可为名称或数字 id
func Chown(path, owner, group string) error {
	fn, err := chownFn(owner, group)
	if err != nil {
		return err
	}
	return applyPath(path, fn.unlocked)
}

func ChownR(ctx context.Context, path, owner, group string) error {
	fn, err := chownFn(owner, group)
	if err != nil {
		return err
	}
	return applyPath(path, fn.recursive(ctx))
}

func Exists(path string) bool {
	_, err := os.Stat(path)
	return err == nil
}

func Empty(path string) bool {
	files, err := os.ReadDir(path)
	if err != nil {
		return true
	}

	return len(files) == 0
}

func IsDir(path string) bool {
	info, err := os.Stat(path)
	if err != nil {
		return false
	}
	return info.IsDir()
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

// applyPath 经上级目录操作 path，不跟随符号链接
func applyPath(path string, fn applyFunc) error {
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
	return fn(root, name, info.Mode().Type())
}

// unlocked 遇到 +i/+a 属性时解锁重试并恢复
func (fn applyFunc) unlocked(root *os.Root, name string, typ fs.FileMode) error {
	err := fn(root, name, typ)
	if !errors.Is(err, fs.ErrPermission) || (!typ.IsRegular() && !typ.IsDir()) {
		return err
	}
	file, openErr := root.OpenFile(name, os.O_RDONLY|syscall.O_NONBLOCK, 0)
	if openErr != nil {
		return err
	}
	defer func() { _ = file.Close() }()
	attrs := unlockFile(file)
	if attrs == 0 {
		return err
	}
	defer func() { _ = chattr.SetAttr(file, attrs) }()
	return fn(root, name, typ)
}

// recursive 逐级打开目录，中途被换成链接也不会越界
func (fn applyFunc) recursive(ctx context.Context) applyFunc {
	var walk applyFunc
	walk = func(root *os.Root, name string, typ fs.FileMode) error {
		if err := ctx.Err(); err != nil {
			return err
		}
		if err := fn.unlocked(root, name, typ); err != nil || !typ.IsDir() {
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
			if err = walk(sub, e.Name(), e.Type()); err != nil {
				return err
			}
		}
		return nil
	}
	return walk
}

func chmodFn(mode os.FileMode) applyFunc {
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

func chownFn(owner, group string) (applyFunc, error) {
	uid, err := lookupID(owner, func(name string) (string, error) {
		u, err := user.Lookup(name)
		if err != nil {
			return "", err
		}
		return u.Uid, nil
	})
	if err != nil {
		return nil, err
	}
	gid, err := lookupID(group, func(name string) (string, error) {
		g, err := user.LookupGroup(name)
		if err != nil {
			return "", err
		}
		return g.Gid, nil
	})
	if err != nil {
		return nil, err
	}
	return func(root *os.Root, name string, _ fs.FileMode) error {
		return root.Lchown(name, uid, gid)
	}, nil
}

func lookupID(name string, lookup func(string) (string, error)) (int, error) {
	if id, err := strconv.Atoi(name); err == nil {
		return id, nil
	}
	id, err := lookup(name)
	if err != nil {
		return 0, err
	}
	return strconv.Atoi(id)
}

// rename 遇到 +i/+a 属性时解锁重试，属性转移到新路径
func rename(src, dst string) error {
	err := os.Rename(src, dst)
	if !errors.Is(err, fs.ErrPermission) {
		return err
	}
	var locked []lockedFile
	for _, p := range []string{src, dst} {
		if lf, ok := unlockEntry(p); ok {
			locked = append(locked, lf)
		}
	}
	if len(locked) == 0 {
		return err
	}
	if err = os.Rename(src, dst); err != nil {
		relockAttr(locked)
		return err
	}
	var attrs uint32
	for _, lf := range locked {
		attrs |= lf.attrs
	}
	relockAttr([]lockedFile{{path: dst, attrs: attrs}})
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

func unlockTree(path string) []lockedFile {
	var locked []lockedFile
	_ = filepath.WalkDir(path, func(p string, _ fs.DirEntry, err error) error {
		if err != nil {
			return nil //nolint:nilerr
		}
		if lf, ok := unlockEntry(p); ok {
			locked = append(locked, lf)
		}
		return nil
	})
	return locked
}

func unlockEntry(path string) (lockedFile, bool) {
	info, err := os.Lstat(path)
	if err != nil || (!info.Mode().IsRegular() && !info.IsDir()) {
		return lockedFile{}, false
	}
	file, err := os.OpenFile(path, os.O_RDONLY|syscall.O_NOFOLLOW|syscall.O_NONBLOCK, 0)
	if err != nil {
		return lockedFile{}, false
	}
	defer func() { _ = file.Close() }()
	attrs := unlockFile(file)
	return lockedFile{path: path, attrs: attrs}, attrs != 0
}

// unlockFile 解除 +i/+a，返回解除的属性
func unlockFile(file *os.File) uint32 {
	attrs, err := chattr.GetAttrs(file)
	if err != nil {
		return 0
	}
	attrs &= chattr.FS_IMMUTABLE_FL | chattr.FS_APPEND_FL
	if attrs == 0 || chattr.UnsetAttr(file, attrs) != nil {
		return 0
	}
	return attrs
}

func relockAttr(files []lockedFile) {
	for _, f := range files {
		file, err := os.OpenFile(f.path, os.O_RDONLY|syscall.O_NOFOLLOW|syscall.O_NONBLOCK, 0)
		if err != nil {
			continue
		}
		_ = chattr.SetAttr(file, f.attrs)
		_ = file.Close()
	}
}
