// Package chattr 读写 Linux 文件属性，源自 g0rbe/go-chattr
package chattr

import (
	"os"
	"syscall"
	"unsafe"
)

// 取自 /usr/include/linux/fs.h
const (
	FS_SECRM_FL        uint32 = 0x00000001
	FS_UNRM_FL         uint32 = 0x00000002
	FS_COMPR_FL        uint32 = 0x00000004
	FS_SYNC_FL         uint32 = 0x00000008
	FS_IMMUTABLE_FL    uint32 = 0x00000010
	FS_APPEND_FL       uint32 = 0x00000020
	FS_NODUMP_FL       uint32 = 0x00000040
	FS_NOATIME_FL      uint32 = 0x00000080
	FS_DIRTY_FL        uint32 = 0x00000100
	FS_COMPRBLK_FL     uint32 = 0x00000200
	FS_NOCOMP_FL       uint32 = 0x00000400
	FS_ENCRYPT_FL      uint32 = 0x00000800
	FS_BTREE_FL        uint32 = 0x00001000
	FS_INDEX_FL        uint32 = 0x00001000
	FS_IMAGIC_FL       uint32 = 0x00002000
	FS_JOURNAL_DATA_FL uint32 = 0x00004000
	FS_NOTAIL_FL       uint32 = 0x00008000
	FS_DIRSYNC_FL      uint32 = 0x00010000
	FS_TOPDIR_FL       uint32 = 0x00020000
	FS_HUGE_FILE_FL    uint32 = 0x00040000
	FS_EXTENT_FL       uint32 = 0x00080000
	FS_EA_INODE_FL     uint32 = 0x00200000
	FS_EOFBLOCKS_FL    uint32 = 0x00400000
	FS_NOCOW_FL        uint32 = 0x00800000
	FS_INLINE_DATA_FL  uint32 = 0x10000000
	FS_PROJINHERIT_FL  uint32 = 0x20000000
	FS_RESERVED_FL     uint32 = 0x80000000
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
