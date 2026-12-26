// Package chattr 读写 Linux 文件属性，源自 g0rbe/go-chattr
package chattr

import (
	"os"
	"syscall"
	"unsafe"
)

// 取自 /usr/include/linux/fs.h
const (
	FS_IMMUTABLE_FL uint32 = 0x00000010
	FS_APPEND_FL    uint32 = 0x00000020
)

// 取自 ioctl_list 手册页
const (
	FS_IOC_GETFLAGS uintptr = 0x80086601
	FS_IOC_SETFLAGS uintptr = 0x40086602
)

func GetAttrs(f *os.File) (uint32, error) {
	attr := uint32(1)
	err := ioctl(f, FS_IOC_GETFLAGS, &attr)

	return attr, err
}

func SetAttr(f *os.File, attr uint32) error {
	attrs, err := GetAttrs(f)
	if err != nil {
		return err
	}

	attrs |= attr

	return ioctl(f, FS_IOC_SETFLAGS, &attrs)
}

func UnsetAttr(f *os.File, attr uint32) error {
	attrs, err := GetAttrs(f)
	if err != nil {
		return err
	}

	attrs ^= attrs & attr

	return ioctl(f, FS_IOC_SETFLAGS, &attrs)
}

func IsAttr(f *os.File, attr uint32) (bool, error) {
	attrs, err := GetAttrs(f)
	if err != nil {
		return false, err
	}

	if (attrs & attr) != 0 {
		return true, nil
	}

	return false, nil
}

func ioctl(f *os.File, request uintptr, attrp *uint32) error {
	argp := uintptr(unsafe.Pointer(attrp)) //nolint:gosec
	_, _, errno := syscall.Syscall(syscall.SYS_IOCTL, f.Fd(), request, argp)
	if errno != 0 {
		return os.NewSyscallError("ioctl", errno)
	}

	return nil
}
