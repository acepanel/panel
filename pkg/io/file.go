package io

import (
	"errors"
	"io"
	"io/fs"
	"os"
	"path/filepath"
	"syscall"
)

// openFunc os.OpenFile 或 os.Root 的同名方法
type openFunc func(name string, flag int, perm os.FileMode) (*os.File, error)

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

// Write 覆盖写入，自动创建上级目录
func Write(path string, data string, perm os.FileMode) error {
	if err := os.MkdirAll(filepath.Dir(path), 0755); err != nil {
		return err
	}
	return write(os.OpenFile, path, data, os.O_TRUNC, perm)
}

// WriteNoFollow 覆盖写入，路径是符号链接时报错
func WriteNoFollow(path string, data string, perm os.FileMode) error {
	return write(openRegular, path, data, os.O_TRUNC, perm)
}

// WriteNew 仅在路径不存在时写入
func WriteNew(path string, data string, perm os.FileMode) error {
	err := write(openRegular, path, data, os.O_EXCL, perm)
	if errors.Is(err, fs.ErrExist) {
		return nil
	}
	return err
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
	_, err = tmp.Write(data)
	if err = errors.Join(err, tmp.Close()); err != nil {
		return err
	}
	return os.Rename(tmp.Name(), path)
}

// write 目标带 +i/+a 时解锁重试，写完恢复
func write(open openFunc, path, data string, flag int, perm os.FileMode) error {
	flag |= os.O_WRONLY | os.O_CREATE
	file, err := open(path, flag, perm)
	if errors.Is(err, fs.ErrPermission) {
		defer relock(os.OpenFile, path, unlock(os.OpenFile, path))
		file, err = open(path, flag, perm)
	}
	if err != nil {
		return err
	}
	_, err = file.WriteString(data)
	return errors.Join(err, file.Close())
}

// openRegular 打开普通文件，拒绝符号链接和管道
func openRegular(path string, flag int, perm os.FileMode) (*os.File, error) {
	file, err := os.OpenFile(path, flag|syscall.O_NOFOLLOW|syscall.O_NONBLOCK, perm)
	if err != nil {
		return nil, err
	}
	if info, statErr := file.Stat(); statErr != nil || !info.Mode().IsRegular() {
		_ = file.Close()
		return nil, &os.PathError{Op: "open", Path: path, Err: errors.New("not a regular file")}
	}
	return file, nil
}
