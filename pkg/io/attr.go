package io

import (
	"os"
	"syscall"

	"github.com/acepanel/panel/v3/pkg/chattr"
)

// attrFlags 打开文件读写属性，不跟随符号链接，不阻塞在管道上
const attrFlags = os.O_RDONLY | syscall.O_NOFOLLOW | syscall.O_NONBLOCK

// Lock 给普通文件加 +i
func Lock(path string) error {
	file, err := openRegular(path, os.O_RDONLY, 0)
	if err != nil {
		return err
	}
	defer func() { _ = file.Close() }()
	return chattr.SetAttr(file, chattr.FS_IMMUTABLE_FL)
}

// unlock 解除 +i/+a，返回解除的属性
func unlock(open openFunc, name string) uint32 {
	file, err := open(name, attrFlags, 0)
	if err != nil {
		return 0
	}
	defer func() { _ = file.Close() }()
	attrs, err := chattr.GetAttrs(file)
	attrs &= chattr.FS_IMMUTABLE_FL | chattr.FS_APPEND_FL
	if err != nil || attrs == 0 || chattr.UnsetAttr(file, attrs) != nil {
		return 0
	}
	return attrs
}

// relock 恢复 unlock 解除的属性
func relock(open openFunc, name string, attrs uint32) {
	if attrs == 0 {
		return
	}
	if file, err := open(name, attrFlags, 0); err == nil {
		_ = chattr.SetAttr(file, attrs)
		_ = file.Close()
	}
}
