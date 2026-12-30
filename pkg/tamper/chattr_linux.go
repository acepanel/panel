//go:build linux

package tamper

import (
	"golang.org/x/sys/unix"

	"github.com/acepanel/panel/v3/pkg/chattr"
)

// chattrEngine 用 chattr 属性实现防篡改
type chattrEngine struct {
	roots ruleRoots
}

func newChattrEngine(roots ruleRoots) *chattrEngine { return &chattrEngine{roots: roots} }

func (c *chattrEngine) apply(entries []fileEntry) error {
	for _, e := range entries {
		if e.isDir {
			continue
		}
		_ = c.setFlag(e.path, chattr.FS_IMMUTABLE_FL)
	}
	for _, e := range entries {
		if !e.isDir || len(e.exts) > 0 {
			continue
		}
		_ = c.setFlag(e.path, chattr.FS_APPEND_FL)
	}
	return nil
}

// remove 按 apply 的逆序解锁
func (c *chattrEngine) remove(entries []fileEntry) error {
	for _, e := range entries {
		if !e.isDir || len(e.exts) > 0 {
			continue
		}
		_ = c.unsetFlag(e.path, chattr.FS_APPEND_FL)
	}
	for _, e := range entries {
		if e.isDir {
			continue
		}
		_ = c.unsetFlag(e.path, chattr.FS_IMMUTABLE_FL)
	}
	return nil
}

func (c *chattrEngine) lockOne(path string) {
	_ = c.setFlag(path, chattr.FS_IMMUTABLE_FL)
}

func (c *chattrEngine) start() error { return nil }

func (c *chattrEngine) events() <-chan Event { return nil }

func (c *chattrEngine) close() error { return nil }

func (c *chattrEngine) setFlag(path string, flag uint32) error {
	f, err := c.roots.open(path, unix.O_RDONLY|unix.O_NONBLOCK)
	if err != nil {
		return err
	}
	defer func() { _ = f.Close() }()
	return chattr.SetAttr(f, flag)
}

func (c *chattrEngine) unsetFlag(path string, flag uint32) error {
	f, err := c.roots.open(path, unix.O_RDONLY|unix.O_NONBLOCK)
	if err != nil {
		return err
	}
	defer func() { _ = f.Close() }()
	return chattr.UnsetAttr(f, flag)
}
