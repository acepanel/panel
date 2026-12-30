//go:build linux

package tamper

import (
	"fmt"
	"io/fs"
	"log/slog"
	"maps"
	"os"
	"path/filepath"
	"slices"
	"strconv"
	"strings"
	"sync"
	"syscall"
	"time"

	"github.com/fsnotify/fsnotify"
	"github.com/leonelquinteros/gotext"
	"golang.org/x/sys/unix"
)

// mountinfo 短期缓存，避免突发事件反复读取
var (
	mountsMu sync.Mutex
	mounts   []mountDev
	mountsAt time.Time
)

type Manager struct {
	cfg    Config
	t      *gotext.Locale
	log    *slog.Logger
	roots  ruleRoots
	eng    engine
	isEBPF bool

	watcher *fsnotify.Watcher

	mu         sync.RWMutex
	entries    map[string]fileEntry // 以路径为键
	inodePath  map[fileKey]string   // eBPF 事件回填路径
	nFiles     int
	nWatchDirs int
	running    bool

	out    chan Event
	closed chan struct{}
	once   sync.Once
}

func NewManager(cfg Config, t *gotext.Locale, log *slog.Logger) (*Manager, error) {
	m := &Manager{
		cfg:       cfg,
		t:         t,
		log:       log,
		entries:   make(map[string]fileEntry),
		inodePath: make(map[fileKey]string),
		out:       make(chan Event, 256),
		closed:    make(chan struct{}),
	}
	for _, r := range cfg.Rules {
		m.roots = append(m.roots, r.Paths...)
	}

	switch cfg.Mode {
	case ModeEBPF:
		st := DetectEBPF()
		if !st.Available {
			return nil, fmt.Errorf("eBPF mode unavailable: %s", st.Reason)
		}
		var exts []string
		for _, r := range cfg.Rules {
			exts = append(exts, r.Exts...)
		}
		eng, err := newEBPFEngine(t, log, cfg.BlockNewFiles, exts)
		if err != nil {
			return nil, err
		}
		m.eng = eng
		m.isEBPF = true
	case ModeChattr:
		m.eng = newChattrEngine(m.roots)
	default:
		return nil, fmt.Errorf("unknown tamper mode: %s", cfg.Mode)
	}

	return m, nil
}

func (m *Manager) Start() error {
	refreshMountDevs()
	entries := m.scan()

	m.remember(entries)
	m.mu.Lock()
	m.running = true
	m.mu.Unlock()

	if err := m.eng.apply(entries); err != nil {
		return fmt.Errorf("failed to apply protection: %w", err)
	}
	if err := m.eng.start(); err != nil {
		return fmt.Errorf("failed to start protection: %w", err)
	}

	if ch := m.eng.events(); ch != nil {
		go m.forwardEvents(ch)
	}

	// 仅 chattr 模式需要 fsnotify 监控新建
	if !m.isEBPF {
		if err := m.startWatcher(); err != nil {
			m.log.Warn(m.t.Get("failed to start tamper file watcher, new file interception unavailable"),
				slog.Any("err", err))
		}
	}

	go m.rescanLoop()

	st := m.Stats()
	m.log.Info(m.t.Get("tamper protection enabled"),
		slog.String("mode", string(m.cfg.Mode)),
		slog.Int("files", st.ProtectedFiles),
		slog.Int("dirs", st.ProtectedDirs))
	return nil
}

func (m *Manager) Stop() error {
	m.once.Do(func() { close(m.closed) })

	if m.watcher != nil {
		_ = m.watcher.Close()
	}

	// eBPF 保护随引擎关闭销毁
	if !m.isEBPF {
		m.mu.RLock()
		entries := slices.Collect(maps.Values(m.entries))
		m.mu.RUnlock()
		_ = m.eng.remove(entries)
	}

	m.mu.Lock()
	m.running = false
	m.mu.Unlock()

	return m.eng.close()
}

func (m *Manager) Events() <-chan Event { return m.out }

func (m *Manager) Stats() Stats {
	m.mu.RLock()
	defer m.mu.RUnlock()
	return Stats{
		Mode:           m.cfg.Mode,
		Running:        m.running,
		ProtectedFiles: m.nFiles,
		ProtectedDirs:  m.nWatchDirs,
	}
}

func (m *Manager) Unlock(paths []string) {
	entries := m.statEntries(paths)
	m.forget(entries)
	_ = m.eng.remove(entries)
}

// Relock 重新登记移动或替换后的路径
func (m *Manager) Relock(paths []string) {
	refreshMountDevs()
	entries := m.statEntries(paths)
	for i := range entries {
		if entries[i].isDir {
			if r := m.ruleOf(entries[i].path); r != nil {
				entries[i].exts = r.Exts
			}
		}
	}
	m.dropReplaced(entries)
	m.remember(entries)
	_ = m.eng.apply(entries)
}

// scan 扫描规则条目，同一目录合并扩展名
func (m *Manager) scan() []fileEntry {
	mounts := cachedMountDevs()
	var entries []fileEntry
	seen := make(map[string]bool)
	dirIdx := make(map[string]int)

	for _, rule := range m.cfg.Rules {
		for _, root := range rule.Paths {
			walkRule(mounts, root, &rule, func(e fileEntry) {
				if !e.isDir {
					if seen[e.path] {
						return
					}
					seen[e.path] = true
					entries = append(entries, e)
					return
				}
				i, ok := dirIdx[e.path]
				if !ok {
					dirIdx[e.path] = len(entries)
					entries = append(entries, e)
					return
				}
				if len(entries[i].exts) == 0 || len(e.exts) == 0 {
					entries[i].exts = nil
					return
				}
				merged := slices.Clone(entries[i].exts) // 避免 append 污染 rule.Exts

				for _, x := range e.exts {
					if !slices.Contains(merged, x) {
						merged = append(merged, x)
					}
				}
				entries[i].exts = merged
			})
		}
	}

	return entries
}

func (m *Manager) rescanLoop() {
	const rescanInterval = 5 * time.Minute

	ticker := time.NewTicker(rescanInterval)
	defer ticker.Stop()
	for {
		select {
		case <-m.closed:
			return
		case <-ticker.C:
			m.rescan()
		}
	}
}

func (m *Manager) rescan() {
	m.mu.RLock()
	running := m.running
	m.mu.RUnlock()
	if !running {
		return
	}

	refreshMountDevs()
	entries := m.scan()
	current := make(map[string]fileEntry, len(entries))
	for _, e := range entries {
		current[e.path] = e
	}

	m.mu.RLock()
	var added, removed []fileEntry
	for path, e := range current {
		if old, ok := m.entries[path]; !ok || !old.sameObject(e) {
			added = append(added, e)
		}
	}
	for path, e := range m.entries {
		if c, ok := current[path]; !ok || !c.sameObject(e) {
			removed = append(removed, e)
		}
	}
	m.mu.RUnlock()

	if len(added) == 0 && len(removed) == 0 {
		return
	}

	// 须先移除再添加，同一路径可能换了 inode
	if len(removed) > 0 {
		if err := m.eng.remove(removed); err != nil {
			m.log.Warn(m.t.Get("failed to drop stale tamper entries"), slog.Any("err", err))
		}
		m.forget(removed)
	}
	if len(added) > 0 {
		if err := m.eng.apply(added); err != nil {
			m.log.Warn(m.t.Get("failed to protect new tamper entries"), slog.Any("err", err))
		}
		m.remember(added)
	}

	st := m.Stats()
	m.log.Debug(m.t.Get("tamper protection rescanned"),
		slog.Int("added", len(added)), slog.Int("removed", len(removed)),
		slog.Int("files", st.ProtectedFiles), slog.Int("dirs", st.ProtectedDirs))
}

func (m *Manager) startWatcher() error {
	w, err := fsnotify.NewWatcher()
	if err != nil {
		return err
	}
	m.watcher = w

	dirs := make(map[string]bool)
	for _, rule := range m.cfg.Rules {
		for _, root := range rule.Paths {
			_ = filepath.WalkDir(root, func(path string, d fs.DirEntry, err error) error {
				if err != nil || !d.IsDir() {
					return nil //nolint:nilerr
				}
				if isExcluded(path, rule.Excludes) {
					return filepath.SkipDir
				}
				dirs[path] = true
				return nil
			})
		}
	}
	failed := 0
	for dir := range dirs {
		if err := w.Add(dir); err != nil {
			failed++
		}
	}
	if failed > 0 {
		// 多为 max_user_watches 耗尽
		m.log.Warn(m.t.Get("failed to watch some tamper directories, new files may be missed"),
			slog.Int("failed", failed), slog.Int("total", len(dirs)))
	}

	m.mu.Lock()
	m.nWatchDirs = len(dirs) - failed
	m.mu.Unlock()

	go m.watchLoop()
	return nil
}

func (m *Manager) watchLoop() {
	for {
		select {
		case <-m.closed:
			return
		case ev, ok := <-m.watcher.Events:
			if !ok {
				return
			}
			if ev.Op&fsnotify.Create != 0 {
				m.onCreate(ev.Name)
			}
		case err, ok := <-m.watcher.Errors:
			if !ok {
				return
			}
			m.log.Warn(m.t.Get("tamper watcher error"), slog.Any("err", err))
		}
	}
}

// onCreate 处理新建，新目录会补扫已落入的条目
func (m *Manager) onCreate(path string) {
	info, err := os.Lstat(path)
	if err != nil {
		return
	}

	if info.IsDir() {
		if m.watcher != nil {
			if err := m.watcher.Add(path); err == nil {
				m.mu.Lock()
				m.nWatchDirs++
				m.mu.Unlock()
			}
		}
		if items, err := os.ReadDir(path); err == nil {
			for _, it := range items {
				m.onCreate(filepath.Join(path, it.Name()))
			}
		}
		return
	}

	rule := m.ruleOf(path)
	if rule == nil || isExcluded(path, rule.Excludes) || !MatchExt(path, rule.Exts) {
		return
	}

	dev, ino := statOf(cachedMountDevs(), path)
	ev := Event{
		Path:  path,
		Dev:   dev,
		Inode: ino,
		Op:    OpCreate,
		OpStr: OpCreate.String(),
		Time:  time.Now(),
	}

	if m.cfg.BlockNewFiles {
		// 整树模式父目录带 +a，删除前须临时解除
		if err := m.roots.unlink(path); err != nil && len(rule.Exts) == 0 {
			if _, ok := m.eng.(*chattrEngine); ok {
				parent := []fileEntry{{path: filepath.Dir(path), isDir: true}}
				_ = m.eng.remove(parent)
				_ = m.roots.unlink(path)
				_ = m.eng.apply(parent)
			}
		}
	} else {
		m.remember([]fileEntry{{path: path, dev: dev, inode: ino}})
		if e, ok := m.eng.(*chattrEngine); ok {
			e.lockOne(path)
		}
	}

	m.emit(ev)
}

func (m *Manager) ruleOf(path string) *Rule {
	for i := range m.cfg.Rules {
		for _, root := range m.cfg.Rules[i].Paths {
			if UnderRoot(path, root) {
				return &m.cfg.Rules[i]
			}
		}
	}
	return nil
}

// forwardEvents 回填路径并转发引擎事件
func (m *Manager) forwardEvents(ch <-chan Event) {
	for {
		select {
		case <-m.closed:
			return
		case ev, ok := <-ch:
			if !ok {
				return
			}
			m.mu.RLock()
			ev.Path = m.inodePath[fileKey{ev.Dev, ev.Inode}]
			m.mu.RUnlock()
			ev.Time = time.Now()
			if ev.Op == OpCreate {
				if ev.Path == "" || ev.Name == "" {
					continue
				}
				ev.Path = filepath.Join(ev.Path, ev.Name)
				if ev.Denied {
					m.emit(ev)
				} else {
					go m.handleCreate(ev)
				}
				continue
			}
			m.emit(ev)
		}
	}
}

// handleCreate 纳保新建，hook 早于落盘需重试
func (m *Manager) handleCreate(ev Event) {
	var entries []fileEntry
	for range 5 {
		if entries = m.statEntries([]string{ev.Path}); len(entries) > 0 {
			break
		}
		time.Sleep(10 * time.Millisecond)
	}
	if len(entries) == 0 {
		return
	}

	// 内核不感知排除规则
	rule := m.ruleOf(ev.Path)
	if rule == nil || isExcluded(ev.Path, rule.Excludes) {
		return
	}
	if entries[0].isDir {
		entries = entries[:0]
		walkRule(cachedMountDevs(), ev.Path, rule, func(e fileEntry) { entries = append(entries, e) })
	} else if !MatchExt(ev.Path, rule.Exts) {
		return
	}
	m.remember(entries)
	_ = m.eng.apply(entries)
	m.emit(ev)
}

func (m *Manager) emit(ev Event) {
	select {
	case m.out <- ev:
	case <-m.closed:
	default:
	}
}

func (m *Manager) remember(entries []fileEntry) {
	m.mu.Lock()
	defer m.mu.Unlock()
	for _, e := range entries {
		m.inodePath[fileKey{e.dev, e.inode}] = e.path
		if old, ok := m.entries[e.path]; ok {
			m.count(old, -1)
		}
		m.entries[e.path] = e
		m.count(e, 1)
	}
}

func (m *Manager) forget(entries []fileEntry) {
	m.mu.Lock()
	defer m.mu.Unlock()
	for _, e := range entries {
		delete(m.inodePath, fileKey{e.dev, e.inode})
		if old, ok := m.entries[e.path]; ok {
			m.count(old, -1)
			delete(m.entries, e.path)
		}
	}
}

// count 更新计数，调用方须持锁
func (m *Manager) count(e fileEntry, delta int) {
	switch {
	case !e.isDir:
		m.nFiles += delta
	case m.isEBPF:
		m.nWatchDirs += delta
	}
}

// dropReplaced 摘掉这些路径上已经换掉的旧对象
func (m *Manager) dropReplaced(entries []fileEntry) {
	m.mu.RLock()
	var stale []fileEntry
	for _, e := range entries {
		if old, ok := m.entries[e.path]; ok && !old.sameObject(e) {
			stale = append(stale, old)
		}
	}
	m.mu.RUnlock()

	if len(stale) == 0 {
		return
	}
	if err := m.eng.remove(stale); err != nil {
		m.log.Warn(m.t.Get("failed to drop replaced tamper entries"), slog.Any("err", err))
		return
	}
	m.forget(stale)
}

type fileEntry struct {
	path  string
	dev   uint64
	inode uint64
	isDir bool
	exts  []string // 目录的规则扩展名，为空表示整树
}

// sameObject 判断是否为同一内核对象
func (e fileEntry) sameObject(other fileEntry) bool {
	return e.dev == other.dev && e.inode == other.inode
}

type fileKey struct {
	dev   uint64
	inode uint64
}

type engine interface {
	apply(entries []fileEntry) error
	remove(entries []fileEntry) error
	start() error
	events() <-chan Event
	close() error
}

type mountDev struct {
	point  string
	prefix string // 带尾斜杠的挂载点
	dev    uint64
}

func cachedMountDevs() []mountDev {
	const mountsTTL = time.Second

	mountsMu.Lock()
	if time.Since(mountsAt) > mountsTTL {
		mounts = loadMountDevs()
		mountsAt = time.Now()
	}
	m := mounts
	mountsMu.Unlock()
	return m
}

func refreshMountDevs() {
	mountsMu.Lock()
	mounts = loadMountDevs()
	mountsAt = time.Now()
	mountsMu.Unlock()
}

// loadMountDevs 读取各挂载点的内核 s_dev
func loadMountDevs() []mountDev {
	data, err := os.ReadFile("/proc/self/mountinfo")
	if err != nil {
		return nil
	}
	mountUnescape := strings.NewReplacer(`\040`, " ", `\011`, "\t", `\012`, "\n", `\134`, `\`)
	var mounts []mountDev
	for line := range strings.Lines(string(data)) {
		f := strings.Fields(line)
		if len(f) < 5 {
			continue
		}
		majS, minS, ok := strings.Cut(f[2], ":")
		if !ok {
			continue
		}
		maj, err1 := strconv.ParseUint(majS, 10, 32)
		minNum, err2 := strconv.ParseUint(minS, 10, 32)
		if err1 != nil || err2 != nil {
			continue
		}
		point := mountUnescape.Replace(f[4])
		mounts = append(mounts, mountDev{
			point:  point,
			prefix: strings.TrimRight(point, "/") + "/",
			dev:    maj<<20 | minNum&0xfffff,
		})
	}
	// 按深度降序，同一挂载点后挂载的在前
	slices.Reverse(mounts)
	slices.SortStableFunc(mounts, func(a, b mountDev) int { return len(b.point) - len(a.point) })

	return mounts
}

// devOfPath 返回路径所在挂载点的设备号
func devOfPath(mounts []mountDev, path string, st *syscall.Stat_t) uint64 {
	for _, m := range mounts {
		if path == m.point || strings.HasPrefix(path, m.prefix) {
			return m.dev
		}
	}
	return uint64(unix.Major(st.Dev))<<20 | uint64(unix.Minor(st.Dev))&0xfffff
}

func statOf(mounts []mountDev, path string) (dev, ino uint64) {
	var st syscall.Stat_t
	if err := syscall.Lstat(path, &st); err != nil {
		return 0, 0
	}
	return devOfPath(mounts, path, &st), st.Ino
}

// walkRule 遍历规则目录，文件按扩展名过滤
func walkRule(mounts []mountDev, root string, rule *Rule, emit func(fileEntry)) {
	_ = filepath.WalkDir(root, func(path string, d fs.DirEntry, err error) error {
		if err != nil {
			return nil //nolint:nilerr
		}
		if isExcluded(path, rule.Excludes) {
			if d.IsDir() {
				return filepath.SkipDir
			}
			return nil
		}
		if d.IsDir() {
			dev, ino := statOf(mounts, path)
			emit(fileEntry{path: path, dev: dev, inode: ino, isDir: true, exts: rule.Exts})
			return nil
		}
		if MatchExt(path, rule.Exts) {
			dev, ino := statOf(mounts, path)
			emit(fileEntry{path: path, dev: dev, inode: ino, isDir: false})
		}
		return nil
	})
}

// statEntries 实时读取受保护路径的设备号与 inode
func (m *Manager) statEntries(paths []string) []fileEntry {
	mounts := cachedMountDevs()
	entries := make([]fileEntry, 0, len(paths))
	for _, p := range paths {
		f, err := m.roots.open(p, unix.O_PATH)
		if err != nil {
			continue
		}
		var st syscall.Stat_t
		err = syscall.Fstat(int(f.Fd()), &st)
		_ = f.Close()
		isDir := st.Mode&syscall.S_IFMT == syscall.S_IFDIR
		if err != nil || !Covered(m.cfg.Rules, p, isDir) {
			continue
		}
		entries = append(entries, fileEntry{path: p, dev: devOfPath(mounts, p, &st), inode: st.Ino, isDir: isDir})
	}
	return entries
}

// ruleRoots 规则根目录，其内的路径途经符号链接时一律拒绝
type ruleRoots []string

func (r ruleRoots) open(path string, flags uint64) (*os.File, error) {
	for _, root := range r {
		if !UnderRoot(path, root) {
			continue
		}
		// 从上级打开，根自身被换成链接时也拒绝
		base := filepath.Dir(filepath.Clean(root))
		name, err := filepath.Rel(base, path)
		if err != nil {
			return nil, err
		}
		dir, err := unix.Open(base, unix.O_PATH|unix.O_DIRECTORY|unix.O_CLOEXEC, 0)
		if err != nil {
			return nil, err
		}
		defer func() { _ = unix.Close(dir) }()
		fd, err := unix.Openat2(dir, name, &unix.OpenHow{
			Flags:   flags | unix.O_NOFOLLOW | unix.O_CLOEXEC,
			Resolve: unix.RESOLVE_NO_SYMLINKS,
		})
		if err != nil {
			return nil, err
		}
		return os.NewFile(uintptr(fd), path), nil
	}
	return nil, fs.ErrNotExist
}

func (r ruleRoots) unlink(path string) error {
	dir, err := r.open(filepath.Dir(path), unix.O_PATH|unix.O_DIRECTORY)
	if err != nil {
		return err
	}
	defer func() { _ = dir.Close() }()
	return unix.Unlinkat(int(dir.Fd()), filepath.Base(path), 0)
}
