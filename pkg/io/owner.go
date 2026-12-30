package io

import (
	"errors"
	"fmt"
	"os"
	"os/user"
	"path/filepath"
	"strconv"
	"strings"
	"syscall"

	"github.com/acepanel/panel/v3/pkg/shell"
)

// Save 改写已有文件，非 root 的符号链接只能指向同属主的文件
func Save(path, data string) error {
	return write(openOwned, path, data, 0, 0)
}

// AsOwner 让命令以路径上首个非 root 属主的身份执行，readAll 时仍可读取任意文件
func AsOwner(path, cmd string, readAll bool) string {
	uid := pathOwner(path)
	if uid == "0" || os.Geteuid() != 0 {
		return cmd
	}
	gid := uid
	if u, err := user.LookupId(uid); err == nil {
		gid = u.Gid
	}
	caps := ""
	if readAll {
		caps = " --inh-caps=+dac_read_search --ambient-caps=+dac_read_search"
	}
	// 面板的工作目录和 HOME 对该用户不可读
	return fmt.Sprintf("cd / && HOME=/ setpriv --reuid=%s --regid=%s --clear-groups%s bash -c %s", uid, gid, caps, shell.Quote(cmd))
}

// pathOwner 逐级返回首个非 root 属主，其下的内容都受该用户控制
func pathOwner(path string) string {
	current := "/"
	for part := range strings.SplitSeq(filepath.Clean(path), "/") {
		current = filepath.Join(current, part)
		info, err := os.Lstat(current)
		if err != nil {
			break
		}
		if stat, ok := info.Sys().(*syscall.Stat_t); ok && stat.Uid != 0 {
			return strconv.FormatUint(uint64(stat.Uid), 10)
		}
	}
	return "0"
}

// openOwned 打开后再校验链接属主，中途换掉也不会写到别处
func openOwned(path string, flag int, perm os.FileMode) (*os.File, error) {
	file, err := os.OpenFile(path, flag&^os.O_CREATE|syscall.O_NONBLOCK, perm)
	if err != nil {
		return nil, err
	}
	if err = checkOwned(file, path); err == nil {
		err = file.Truncate(0)
	}
	if err != nil {
		_ = file.Close()
		return nil, &os.PathError{Op: "open", Path: path, Err: err}
	}
	return file, nil
}

func checkOwned(file *os.File, path string) error {
	target, err := file.Stat()
	if err != nil {
		return err
	}
	link, err := os.Lstat(path)
	if err != nil {
		return err
	}
	if os.SameFile(target, link) {
		return nil
	}
	targetStat, ok1 := target.Sys().(*syscall.Stat_t)
	linkStat, ok2 := link.Sys().(*syscall.Stat_t)
	if ok1 && ok2 && link.Mode()&os.ModeSymlink != 0 && (linkStat.Uid == 0 || linkStat.Uid == targetStat.Uid) {
		return nil
	}
	return errors.New("symbolic link and its target have different owners")
}
