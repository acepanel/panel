package io

import (
	"errors"
	"io"
	"io/fs"
	"os"
	"path/filepath"
	"syscall"

	"github.com/acepanel/panel/v3/pkg/chattr"
)

var errNotRegular = errors.New("not a regular file")

// Write 目标带 +i/+a 时先解锁，写完恢复
func Write(path string, data string, perm os.FileMode) error {
	if err := os.MkdirAll(filepath.Dir(path), 0755); err != nil {
		return err
	}
	return write(path, data, perm, os.OpenFile)
}

// WriteNoFollow 同 Write，路径是符号链接时报错
func WriteNoFollow(path string, data string, perm os.FileMode) error {
	return write(path, data, perm, openRegular)
}

// WriteNew 仅在路径不存在时写入，返回是否新建
func WriteNew(path string, data string, perm os.FileMode) (bool, error) {
	file, err := os.OpenFile(path, os.O_WRONLY|os.O_CREATE|os.O_EXCL, perm)
	if errors.Is(err, fs.ErrExist) {
		return false, nil
	}
	if err != nil {
		return false, err
	}
	return true, writeClose(file, data)
}

// WritePrivate 在同一目录写完后替换，避免中途失败截断原文件
func WritePrivate(path string, data []byte) error {
	dir := filepath.Dir(path)
	if err := os.MkdirAll(dir, 0700); err != nil {
		return err
	}
	tmp, err := os.CreateTemp(dir, "."+filepath.Base(path)+".*")
	if err != nil {
		return err
	}
	defer func() { _ = os.Remove(tmp.Name()) }()
	if _, err = tmp.Write(data); err != nil {
		_ = tmp.Close()
		return err
	}
	if err = tmp.Close(); err != nil {
		return err
	}
	return os.Rename(tmp.Name(), path)
}

func Read(path string) (string, error) {
	data, err := os.ReadFile(path)
	return string(data), err
}

// ReadNoFollow 同 Read，路径是符号链接时报错
func ReadNoFollow(path string) (string, error) {
	file, err := openRegular(path, os.O_RDONLY, 0)
	if err != nil {
		return "", err
	}
	defer func() { _ = file.Close() }()
	data, err := io.ReadAll(file)
	return string(data), err
}

// Lock 给普通文件加 +i
func Lock(path string) error {
	file, err := openRegular(path, os.O_RDONLY, 0)
	if err != nil {
		return err
	}
	defer func() { _ = file.Close() }()
	return chattr.SetAttr(file, chattr.FS_IMMUTABLE_FL)
}

func write(path, data string, perm os.FileMode, open func(string, int, os.FileMode) (*os.File, error)) error {
	if lf, ok := unlockEntry(path); ok {
		defer relockAttr([]lockedFile{lf})
	}

	file, err := open(path, os.O_WRONLY|os.O_CREATE|os.O_TRUNC, perm)
	if err != nil {
		return err
	}
	return writeClose(file, data)
}

func writeClose(file *os.File, data string) error {
	_, err := file.WriteString(data)
	if closeErr := file.Close(); err == nil {
		err = closeErr
	}
	return err
}

// openRegular 打开普通文件，拒绝符号链接和管道
func openRegular(path string, flag int, perm os.FileMode) (*os.File, error) {
	file, err := os.OpenFile(path, flag|syscall.O_NOFOLLOW|syscall.O_NONBLOCK, perm)
	if errors.Is(err, syscall.ELOOP) {
		return nil, &os.PathError{Op: "open", Path: path, Err: errNotRegular}
	}
	if err != nil {
		return nil, err
	}
	if info, statErr := file.Stat(); statErr != nil || !info.Mode().IsRegular() {
		_ = file.Close()
		return nil, &os.PathError{Op: "open", Path: path, Err: errNotRegular}
	}
	return file, nil
}
