//go:build linux

package tamper

import (
	"log/slog"
	"os"
	"path/filepath"
	"slices"
	"syscall"
	"testing"
	"time"

	"github.com/leonelquinteros/gotext"
	"github.com/libtnb/assert/check"
	"github.com/libtnb/assert/must"
	"golang.org/x/sys/unix"

	"github.com/acepanel/panel/v3/pkg/chattr"
)

func writeFile(t *testing.T, path, content string) {
	t.Helper()
	if err := os.WriteFile(path, []byte(content), 0644); err != nil {
		t.Fatal(err)
	}
}

// tryWrite 以写方式打开文件，返回是否被拒绝
func tryWrite(path string) bool {
	f, err := os.OpenFile(path, os.O_WRONLY|os.O_TRUNC, 0644)
	if err != nil {
		return true
	}
	_ = f.Close()
	return false
}

func chattrSupported(dir string) bool {
	p := filepath.Join(dir, ".chattr_probe")
	if err := os.WriteFile(p, []byte("x"), 0644); err != nil {
		return false
	}
	defer func() { _ = os.Remove(p) }()
	f, err := os.Open(p)
	if err != nil {
		return false
	}
	defer func() { _ = f.Close() }()
	if err := chattr.SetAttr(f, chattr.FS_IMMUTABLE_FL); err != nil {
		return false
	}
	_ = chattr.UnsetAttr(f, chattr.FS_IMMUTABLE_FL)
	return true
}

func newLogger() *slog.Logger {
	return slog.New(slog.DiscardHandler)
}

func newLocale() *gotext.Locale {
	return gotext.NewLocale("", "en")
}

func TestChattrMode(t *testing.T) {
	if os.Geteuid() != 0 {
		t.Skip("需要 root")
	}
	dir := t.TempDir()
	if !chattrSupported(dir) {
		t.Skip("文件系统不支持 immutable 属性")
	}

	protected := filepath.Join(dir, "index.html")
	free := filepath.Join(dir, "cache.txt")
	writeFile(t, protected, "original")
	writeFile(t, free, "cache")

	m, err := NewManager(Config{
		Mode:  ModeChattr,
		Rules: []Rule{{Name: "test", Paths: []string{dir}, Exts: []string{"html"}}},
	}, newLocale(), newLogger())
	if err != nil {
		t.Fatal(err)
	}
	if err := m.Start(); err != nil {
		t.Fatal(err)
	}

	if !tryWrite(protected) {
		_ = m.Stop()
		t.Fatal("受保护文件应写入被拒")
	}
	if tryWrite(free) {
		_ = m.Stop()
		t.Fatal("非保护文件应可写")
	}

	if err := m.Stop(); err != nil {
		t.Fatal(err)
	}
	if tryWrite(protected) {
		t.Fatal("停止后受保护文件应恢复可写")
	}
	t.Log("chattr 模式: 保护生效、非保护放行、停止后恢复 ✓")
}

func TestChattrModeSpecialFiles(t *testing.T) {
	if os.Geteuid() != 0 {
		t.Skip("需要 root")
	}
	dir := t.TempDir()
	if !chattrSupported(dir) {
		t.Skip("文件系统不支持 immutable 属性")
	}
	root, outside := filepath.Join(dir, "public"), filepath.Join(dir, "outside")
	must.NoError(t, os.Mkdir(root, 0755))
	writeFile(t, outside, "x")
	must.NoError(t, os.Symlink(outside, filepath.Join(root, "old.php")))

	m, err := NewManager(Config{
		Mode:  ModeChattr,
		Rules: []Rule{{Name: "test", Paths: []string{root}, Exts: []string{"php"}}},
	}, newLocale(), newLogger())
	must.NoError(t, err)
	must.NoError(t, m.Start())
	defer func() { _ = m.Stop() }()

	must.NoError(t, os.Symlink(outside, filepath.Join(root, "new.php")))
	must.NoError(t, unix.Mkfifo(filepath.Join(root, "fifo.php"), 0644))
	file := filepath.Join(root, "file.php")
	writeFile(t, file, "x")

	// 管道不能卡住后续文件的加锁
	locked := false
	for range 100 {
		if locked = tryWrite(file); locked {
			break
		}
		time.Sleep(20 * time.Millisecond)
	}
	check.True(t, locked)
	check.False(t, tryWrite(outside), check.Msgf("不应锁定链接目标"))
}

func TestEBPFMode(t *testing.T) {
	if os.Geteuid() != 0 {
		t.Skip("需要 root")
	}
	st := DetectEBPF()
	if !st.Available {
		t.Skipf("eBPF 不可用: %s (lsm=%s)", st.Reason, st.ActiveLSM)
	}
	t.Logf("内核 %s, LSM=%s", st.KernelVersion, st.ActiveLSM)

	dir := t.TempDir()
	protected := filepath.Join(dir, "index.php")
	free := filepath.Join(dir, "upload.txt")
	victim := filepath.Join(dir, "del.php")
	writeFile(t, protected, "<?php original")
	writeFile(t, free, "upload")
	writeFile(t, victim, "<?php delete-me")

	m, err := NewManager(Config{
		Mode:  ModeEBPF,
		Rules: []Rule{{Name: "test", Paths: []string{dir}, Exts: []string{"php"}}},
	}, newLocale(), newLogger())
	if err != nil {
		t.Fatal(err)
	}
	if err := m.Start(); err != nil {
		t.Fatal(err)
	}
	defer func() { _ = m.Stop() }()

	if !tryWrite(protected) {
		t.Fatal("受保护 .php 应写入被拒")
	}
	if tryWrite(free) {
		t.Fatal("非保护 .txt 应可写")
	}
	if err := os.Remove(victim); err == nil {
		t.Fatal("受保护 .php 应删除被拒")
	}
	if err := os.Rename(protected, filepath.Join(dir, "renamed.php")); err == nil {
		t.Fatal("受保护 .php 应重命名被拒")
	}
	evil := filepath.Join(dir, "evil.txt")
	writeFile(t, evil, "evil")
	if err := os.Rename(evil, victim); err == nil {
		t.Fatal("改名覆盖受保护 .php 应被拒")
	}
	if err := os.Truncate(protected, 0); err == nil {
		t.Fatal("受保护 .php 应截断被拒")
	}
	if err := os.Chmod(protected, 0777); err == nil {
		t.Fatal("受保护 .php 应 chmod 被拒")
	}
	if err := unix.Setxattr(protected, "user.evil", []byte("x"), 0); err == nil {
		t.Fatal("受保护 .php 应 setxattr 被拒")
	}
	if err := os.Link(protected, filepath.Join(dir, "alias.php")); err == nil {
		t.Fatal("对受保护 .php 建硬链接应被拒")
	}
	subDir := filepath.Join(dir, "subdir")
	if err := os.Mkdir(subDir, 0755); err != nil {
		t.Fatal(err)
	}
	m.Relock([]string{subDir}) // 显式纳保空目录
	if err := os.Remove(subDir); err == nil {
		t.Fatal("受保护空目录应 rmdir 被拒")
	}
	if err := os.Rename(subDir, filepath.Join(dir, "renamed")); err == nil {
		t.Fatal("受保护目录应 rename 被拒")
	}
	if err := os.Chmod(subDir, 0700); err == nil {
		t.Fatal("受保护目录应 chmod 被拒")
	}

	select {
	case ev := <-m.Events():
		if ev.Path == "" {
			t.Error("事件应回填路径")
		}
		t.Logf("拦截事件: op=%s path=%s comm=%s pid=%d", ev.OpStr, ev.Path, ev.Comm, ev.PID)
	case <-time.After(2 * time.Second):
		t.Error("应收到拦截事件")
	}

	m.Unlock([]string{protected})
	if tryWrite(protected) {
		t.Error("解锁后应可写")
	}
	m.Relock([]string{protected})
	if !tryWrite(protected) {
		t.Error("恢复后应再次被拒")
	}

	t.Log("eBPF 模式: 写/删/改名/覆盖/截断/属性拦截、事件回填、解锁恢复 ✓")
}

func TestScanExcludeAndExt(t *testing.T) {
	dir := t.TempDir()
	writeFile(t, filepath.Join(dir, "a.php"), "1")
	writeFile(t, filepath.Join(dir, "b.txt"), "2")
	_ = os.MkdirAll(filepath.Join(dir, "cache"), 0755)
	writeFile(t, filepath.Join(dir, "cache", "c.php"), "3")

	m := &Manager{cfg: Config{
		Rules: []Rule{{Paths: []string{dir}, Exts: []string{"php"}, Excludes: []string{"cache"}}},
	}}
	entries := m.scan()

	var files, dirs []string
	for _, e := range entries {
		if e.isDir {
			dirs = append(dirs, e.path)
			if len(e.exts) != 1 || e.exts[0] != "php" {
				t.Fatalf("目录条目应携带规则扩展名,实得 %v", e.exts)
			}
			continue
		}
		files = append(files, filepath.Base(e.path))
	}
	if len(files) != 1 || files[0] != "a.php" {
		t.Fatalf("期望仅 a.php,实得 %v", files)
	}
	if len(dirs) != 1 || dirs[0] != dir {
		t.Fatalf("期望仅根目录条目(排除目录不产出),实得 %v", dirs)
	}
	var st syscall.Stat_t
	_ = syscall.Lstat(filepath.Join(dir, "a.php"), &st)
	for _, e := range entries {
		if !e.isDir && e.inode != st.Ino {
			t.Fatalf("inode 不匹配")
		}
	}

	m2 := &Manager{cfg: Config{Rules: []Rule{
		{Paths: []string{dir}, Exts: []string{"php"}},
		{Paths: []string{dir}, Exts: []string{"html"}},
	}}}
	for _, e := range m2.scan() {
		if e.isDir && e.path == dir && (len(e.exts) != 2 || !slices.Contains(e.exts, "html")) {
			t.Fatalf("重叠规则目录应合并扩展名,实得 %v", e.exts)
		}
	}
	m3 := &Manager{cfg: Config{Rules: []Rule{
		{Paths: []string{dir}, Exts: []string{"php"}},
		{Paths: []string{dir}},
	}}}
	for _, e := range m3.scan() {
		if e.isDir && e.path == dir && len(e.exts) != 0 {
			t.Fatalf("整树规则应覆盖扩展名规则,实得 %v", e.exts)
		}
	}
	t.Log("扫描: 后缀过滤 + 排除目录 + inode 采集 + 重叠规则合并 ✓")
}

// fakeEngine 记录下发给引擎的增删
type fakeEngine struct {
	applied []fileEntry
	removed []fileEntry
}

func (e *fakeEngine) apply(entries []fileEntry) error {
	e.applied = append(e.applied, entries...)
	return nil
}

func (e *fakeEngine) remove(entries []fileEntry) error {
	e.removed = append(e.removed, entries...)
	return nil
}

func (e *fakeEngine) start() error         { return nil }
func (e *fakeEngine) events() <-chan Event { return nil }
func (e *fakeEngine) close() error         { return nil }

func TestRelockDropsReplacedInode(t *testing.T) {
	dir := t.TempDir()
	path := filepath.Join(dir, "index.php")
	writeFile(t, path, "one")

	eng := &fakeEngine{}
	m := &Manager{
		cfg:       Config{Rules: []Rule{{Paths: []string{dir}}}},
		roots:     ruleRoots{dir},
		t:         newLocale(),
		log:       newLogger(),
		eng:       eng,
		entries:   make(map[string]fileEntry),
		inodePath: make(map[fileKey]string),
	}

	m.Relock([]string{path})
	must.Len(t, m.entries, 1)
	old := m.entries[path]
	check.Equal(t, m.inodePath[fileKey{old.dev, old.inode}], path)

	// 改名替换后路径不变但 inode 改变
	tmp := path + ".tmp"
	writeFile(t, tmp, "two")
	must.NoError(t, os.Rename(tmp, path))

	m.Relock([]string{path})

	cur := m.entries[path]
	must.False(t, cur.sameObject(old))
	must.Len(t, eng.removed, 1)
	check.True(t, eng.removed[0].sameObject(old))
	check.Equal(t, m.inodePath[fileKey{cur.dev, cur.inode}], path)
	_, stale := m.inodePath[fileKey{old.dev, old.inode}]
	check.False(t, stale)
	check.Len(t, m.entries, 1)
}

func TestRelockIgnoresUncovered(t *testing.T) {
	dir := t.TempDir()
	root := filepath.Join(dir, "public")
	must.NoError(t, os.Mkdir(root, 0755))
	eng := &fakeEngine{}
	m := &Manager{
		cfg:       Config{Rules: []Rule{{Paths: []string{root}, Exts: []string{"php"}}}},
		t:         newLocale(),
		log:       newLogger(),
		roots:     ruleRoots{root},
		eng:       eng,
		entries:   make(map[string]fileEntry),
		inodePath: make(map[fileKey]string),
	}
	paths := []string{filepath.Join(dir, "a.php"), filepath.Join(root, "b.txt"), filepath.Join(root, "c.php")}
	for _, p := range paths {
		writeFile(t, p, "x")
	}

	m.Relock(paths)
	must.Len(t, eng.applied, 1)
	check.Equal(t, eng.applied[0].path, paths[2])
}

func TestRuleRootsRejectSymlink(t *testing.T) {
	dir := t.TempDir()
	root, outside := filepath.Join(dir, "site", "public"), filepath.Join(dir, "outside")
	must.NoError(t, os.MkdirAll(filepath.Join(root, "real"), 0755))
	must.NoError(t, os.Mkdir(outside, 0755))
	writeFile(t, filepath.Join(root, "real", "f"), "x")
	writeFile(t, filepath.Join(outside, "f"), "x")
	must.NoError(t, os.Symlink(outside, filepath.Join(root, "sub")))
	must.NoError(t, os.Symlink(filepath.Join(outside, "f"), filepath.Join(root, "link")))
	roots := ruleRoots{root}

	f, err := roots.open(filepath.Join(root, "real", "f"), unix.O_RDONLY)
	must.NoError(t, err)
	_ = f.Close()
	for _, p := range []string{filepath.Join(root, "sub", "f"), filepath.Join(root, "link"), filepath.Join(outside, "f")} {
		_, err = roots.open(p, unix.O_RDONLY)
		check.Error(t, err, check.Msgf("应拒绝 %s", p))
	}

	check.Error(t, roots.unlink(filepath.Join(root, "sub", "f")))
	check.NoError(t, roots.unlink(filepath.Join(root, "link")))
	check.NoError(t, roots.unlink(filepath.Join(root, "real", "f")))
	_, err = os.Lstat(filepath.Join(outside, "f"))
	check.NoError(t, err)

	// 根自身被换成链接
	must.NoError(t, os.RemoveAll(root))
	must.NoError(t, os.Symlink(outside, root))
	_, err = roots.open(filepath.Join(root, "f"), unix.O_RDONLY)
	check.Error(t, err)
}

func TestRelockKeepsSameInode(t *testing.T) {
	dir := t.TempDir()
	path := filepath.Join(dir, "index.php")
	writeFile(t, path, "one")

	eng := &fakeEngine{}
	m := &Manager{
		cfg:       Config{Rules: []Rule{{Paths: []string{dir}}}},
		roots:     ruleRoots{dir},
		t:         newLocale(),
		log:       newLogger(),
		eng:       eng,
		entries:   make(map[string]fileEntry),
		inodePath: make(map[fileKey]string),
	}

	m.Relock([]string{path})
	m.Relock([]string{path})

	check.Empty(t, eng.removed)
	check.Len(t, m.entries, 1)
}

func TestManagerCount(t *testing.T) {
	for name, isEBPF := range map[string]bool{"ebpf": true, "chattr": false} {
		t.Run(name, func(t *testing.T) {
			// chattr 的目录数由 fsnotify 维护
			const watchDirs = 7
			dirs := func(n int) int {
				if isEBPF {
					return n
				}
				return watchDirs
			}
			m := &Manager{
				isEBPF:     isEBPF,
				entries:    make(map[string]fileEntry),
				inodePath:  make(map[fileKey]string),
				nWatchDirs: dirs(0),
			}

			m.remember([]fileEntry{
				{path: "/www/a.php", inode: 1},
				{path: "/www/b.php", inode: 2},
				{path: "/www/sub", inode: 3, isDir: true},
			})
			check.Equal(t, m.Stats().ProtectedFiles, 2)
			check.Equal(t, m.Stats().ProtectedDirs, dirs(1))

			m.remember([]fileEntry{{path: "/www/a.php", inode: 4}, {path: "/www/a.php", inode: 5}})
			check.Equal(t, m.Stats().ProtectedFiles, 2)

			m.remember([]fileEntry{{path: "/www/b.php", inode: 6, isDir: true}})
			check.Equal(t, m.Stats().ProtectedFiles, 1)
			check.Equal(t, m.Stats().ProtectedDirs, dirs(2))

			m.forget([]fileEntry{{path: "/www/a.php", inode: 5}, {path: "/www/a.php", inode: 5}, {path: "/www/none.php", inode: 8}})
			check.Equal(t, m.Stats().ProtectedFiles, 0)

			m.forget([]fileEntry{{path: "/www/sub", inode: 3, isDir: true}, {path: "/www/b.php", inode: 6, isDir: true}})
			check.Equal(t, m.Stats().ProtectedDirs, dirs(0))
			check.Empty(t, m.entries)
		})
	}
}
