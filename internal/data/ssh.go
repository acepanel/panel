package data

import (
	"context"
	"errors"
	"fmt"
	"io"
	"io/fs"
	"os"
	"path/filepath"
	"slices"
	"strings"
	"sync"
	"syscall"
	"time"

	"github.com/leonelquinteros/gotext"
	"github.com/libtnb/utils/str"
	"github.com/pkg/sftp"
	cryptossh "golang.org/x/crypto/ssh"
	"gorm.io/gorm"

	"github.com/acepanel/panel/v3/internal/biz"
	"github.com/acepanel/panel/v3/internal/request"
	pkgssh "github.com/acepanel/panel/v3/pkg/ssh"
)

type sshRepo struct {
	t     *gotext.Locale
	db    *gorm.DB
	mu    sync.Mutex
	conns map[uint]*sftpConn
}

func NewSSHRepo(db *gorm.DB, t *gotext.Locale) biz.SSHRepo {
	return &sshRepo{
		t:     t,
		db:    db,
		conns: make(map[uint]*sftpConn),
	}
}

func (r *sshRepo) List(page, limit uint) ([]*biz.SSH, int64, error) {
	ssh := make([]*biz.SSH, 0)
	var total int64
	err := r.db.Model(&biz.SSH{}).Omit("Hosts").Order("id desc").Count(&total).Offset(int((page - 1) * limit)).Limit(int(limit)).Find(&ssh).Error
	return ssh, total, err
}

func (r *sshRepo) Get(id uint) (*biz.SSH, error) {
	ssh := new(biz.SSH)
	if err := r.db.Where("id = ?", id).First(ssh).Error; err != nil {
		return nil, err
	}

	return ssh, nil
}

func (r *sshRepo) Create(req *request.SSHCreate) error {
	conf := pkgssh.ClientConfig{
		AuthMethod: pkgssh.AuthMethod(req.AuthMethod),
		Host:       fmt.Sprintf("%s:%d", req.Host, req.Port),
		User:       req.User,
		Password:   req.Password,
		Key:        req.Key,
		Passphrase: req.Passphrase,
	}
	client, err := pkgssh.NewSSHClient(conf)
	if err != nil {
		return errors.New(r.t.Get("failed to check ssh connection: %v", err))
	}
	defer func(client *cryptossh.Client) { _ = client.Close() }(client)

	ssh := &biz.SSH{
		Name:   req.Name,
		Host:   req.Host,
		Port:   req.Port,
		Config: conf,
		Remark: req.Remark,
	}

	if err = r.db.Create(ssh).Error; err != nil {
		return err
	}

	return nil
}

func (r *sshRepo) Update(req *request.SSHUpdate) error {
	conf := pkgssh.ClientConfig{
		AuthMethod: pkgssh.AuthMethod(req.AuthMethod),
		Host:       fmt.Sprintf("%s:%d", req.Host, req.Port),
		User:       req.User,
		Password:   req.Password,
		Key:        req.Key,
		Passphrase: req.Passphrase,
	}
	client, err := pkgssh.NewSSHClient(conf)
	if err != nil {
		return errors.New(r.t.Get("failed to check ssh connection: %v", err))
	}
	defer func(client *cryptossh.Client) { _ = client.Close() }(client)

	ssh := &biz.SSH{
		ID:     req.ID,
		Name:   req.Name,
		Host:   req.Host,
		Port:   req.Port,
		Config: conf,
		Remark: req.Remark,
	}

	if err = r.db.Model(ssh).Where("id = ?", req.ID).Select("*").Omit("CreatedAt").Updates(ssh).Error; err != nil {
		return err
	}
	r.dropConn(req.ID)

	return nil
}

func (r *sshRepo) Delete(id uint) error {
	if err := r.db.Delete(&biz.SSH{}, id).Error; err != nil {
		return err
	}
	r.dropConn(id)

	return nil
}

func (r *sshRepo) ListFiles(hostID uint, path string) ([]*biz.SSHFileInfo, error) {
	var infos []os.FileInfo
	if hostID == 0 {
		entries, err := os.ReadDir(path)
		if err != nil {
			return nil, err
		}
		for _, entry := range entries {
			info, err := entry.Info()
			if err != nil {
				continue
			}
			infos = append(infos, info)
		}
	} else {
		client, err := r.getSftp(hostID)
		if err != nil {
			return nil, err
		}
		if infos, err = client.ReadDir(path); err != nil {
			return nil, err
		}
	}

	files := make([]*biz.SSHFileInfo, 0, len(infos))
	for _, info := range infos {
		files = append(files, &biz.SSHFileInfo{
			Name:    info.Name(),
			Size:    info.Size(),
			Mode:    info.Mode().String(),
			ModTime: info.ModTime().Unix(),
			IsDir:   info.IsDir(),
			IsLink:  info.Mode()&os.ModeSymlink != 0,
		})
	}
	// 目录在前，按名称升序
	slices.SortFunc(files, func(a, b *biz.SSHFileInfo) int {
		if a.IsDir != b.IsDir {
			if a.IsDir {
				return -1
			}
			return 1
		}
		return strings.Compare(a.Name, b.Name)
	})

	return files, nil
}

func (r *sshRepo) Mkdir(hostID uint, path string) error {
	if hostID == 0 {
		return os.MkdirAll(path, 0755)
	}
	client, err := r.getSftp(hostID)
	if err != nil {
		return err
	}

	return client.MkdirAll(path)
}

func (r *sshRepo) TransferFile(
	ctx context.Context,
	srcID uint,
	srcPath string,
	dstID uint,
	dstPath string,
	progress func(transferred, total int64),
) error {
	// 传输独立建连，不复用缓存连接
	var srcSftp, dstSftp *sftp.Client
	if srcID != 0 {
		sshClient, sftpClient, err := r.dial(srcID)
		if err != nil {
			return err
		}
		defer func() { _ = sftpClient.Close(); _ = sshClient.Close() }()
		srcSftp = sftpClient
	}
	if dstID != 0 {
		sshClient, sftpClient, err := r.dial(dstID)
		if err != nil {
			return err
		}
		defer func() { _ = sftpClient.Close(); _ = sshClient.Close() }()
		dstSftp = sftpClient
	}

	var stat os.FileInfo
	var err error
	if srcSftp == nil {
		stat, err = os.Stat(srcPath)
	} else {
		stat, err = srcSftp.Stat(srcPath)
	}
	if err != nil {
		return err
	}
	if !stat.IsDir() {
		return r.transferOne(ctx, srcSftp, dstSftp, srcPath, dstPath, stat.Mode().Perm(), stat.Size(), 0, stat.Size(), progress)
	}

	// 只传输目录和常规文件，跳过符号链接等特殊文件
	type transferEntry struct {
		rel  string
		size int64
		mode os.FileMode
	}
	var dirs []string
	var files []transferEntry
	var total int64
	collect := func(rel string, info os.FileInfo) {
		if rel == "." {
			return
		}
		if info.IsDir() {
			dirs = append(dirs, rel)
		} else if info.Mode().IsRegular() {
			files = append(files, transferEntry{rel: rel, size: info.Size(), mode: info.Mode().Perm()})
			total += info.Size()
		}
	}
	if srcSftp == nil {
		err = filepath.WalkDir(srcPath, func(p string, d fs.DirEntry, err error) error {
			if err != nil {
				return err
			}
			info, err := d.Info()
			if err != nil {
				return err
			}
			rel, err := filepath.Rel(srcPath, p)
			if err != nil {
				return err
			}
			collect(rel, info)
			return nil
		})
	} else {
		walker := srcSftp.Walk(srcPath)
		for walker.Step() {
			if err = walker.Err(); err != nil {
				break
			}
			var rel string
			if rel, err = filepath.Rel(srcPath, walker.Path()); err != nil {
				break
			}
			collect(rel, walker.Stat())
		}
	}
	if err != nil {
		return err
	}

	mkdir := func(p string) error {
		if dstSftp == nil {
			return os.MkdirAll(p, 0755)
		}
		return dstSftp.MkdirAll(p)
	}
	if err = mkdir(dstPath); err != nil {
		return err
	}
	for _, d := range dirs {
		if err = mkdir(filepath.Join(dstPath, d)); err != nil {
			return err
		}
	}

	var done int64
	for _, f := range files {
		if err = ctx.Err(); err != nil {
			return err
		}
		if err = r.transferOne(ctx, srcSftp, dstSftp, filepath.Join(srcPath, f.rel), filepath.Join(dstPath, f.rel), f.mode, f.size, done, total, progress); err != nil {
			return err
		}
		done += f.size
	}
	progress(total, total)

	return nil
}

// getSftp 获取或重建缓存连接并清理闲置连接
func (r *sshRepo) getSftp(hostID uint) (*sftp.Client, error) {
	r.mu.Lock()
	defer r.mu.Unlock()

	for id, conn := range r.conns {
		if id != hostID && time.Since(conn.lastUsed) > 10*time.Minute {
			r.closeConn(id)
		}
	}

	if conn, ok := r.conns[hostID]; ok {
		if conn.alive() {
			conn.lastUsed = time.Now()
			return conn.sftp, nil
		}
		// 探活超时后断开连接才能让 Getwd 返回
		r.closeConn(hostID)
	}

	sshClient, sftpClient, err := r.dial(hostID)
	if err != nil {
		return nil, err
	}
	r.conns[hostID] = &sftpConn{ssh: sshClient, sftp: sftpClient, lastUsed: time.Now()}

	return sftpClient, nil
}

// dropConn 关闭主机的缓存连接
func (r *sshRepo) dropConn(hostID uint) {
	r.mu.Lock()
	defer r.mu.Unlock()
	r.closeConn(hostID)
}

// closeConn 关闭缓存连接，调用方须持有 r.mu
func (r *sshRepo) closeConn(hostID uint) {
	if conn, ok := r.conns[hostID]; ok {
		// 先关 SSH，避免 sftp.Close 阻塞
		_ = conn.ssh.Close()
		_ = conn.sftp.Close()
		delete(r.conns, hostID)
	}
}

// dial 与主机建立 SSH 和 SFTP 连接
func (r *sshRepo) dial(hostID uint) (*cryptossh.Client, *sftp.Client, error) {
	info, err := r.Get(hostID)
	if err != nil {
		return nil, nil, err
	}
	sshClient, err := pkgssh.NewSSHClient(info.Config)
	if err != nil {
		return nil, nil, errors.New(r.t.Get("failed to connect to %s: %v", info.Name, err))
	}
	sftpClient, err := sftp.NewClient(sshClient, sftp.UseConcurrentWrites(true))
	if err != nil {
		_ = sshClient.Close()
		return nil, nil, errors.New(r.t.Get("failed to open sftp session on %s: %v", info.Name, err))
	}

	return sshClient, sftpClient, nil
}

// transferOne 传输单个文件，按整体累计上报进度
func (r *sshRepo) transferOne(
	ctx context.Context,
	srcSftp, dstSftp *sftp.Client,
	srcPath, dstPath string,
	mode os.FileMode,
	size, base, grandTotal int64,
	progress func(transferred, total int64),
) error {
	var reader io.ReadCloser
	var err error
	if srcSftp == nil {
		reader, err = os.Open(srcPath)
	} else {
		reader, err = srcSftp.Open(srcPath)
	}
	if err != nil {
		return err
	}
	defer func() { _ = reader.Close() }()

	// 先写临时文件再改名，中断时目标文件保持原样
	target, err := newTransferTarget(dstSftp, dstPath)
	if err != nil {
		return err
	}
	defer target.discard()

	report := func(transferred, _ int64) {
		progress(base+transferred, grandTotal)
	}

	// 探针包装本机一侧，保留 sftp 的并发读写优化
	if srcSftp != nil {
		probe := &transferProbe{ctx: ctx, w: target.file, total: size, progress: report}
		_, err = io.Copy(probe, reader)
	} else {
		probe := &transferProbe{ctx: ctx, r: reader, total: size, progress: report}
		_, err = io.Copy(target.file, probe)
	}
	if err != nil {
		return err
	}

	return target.commit(mode)
}

// sftpConn 缓存的 SFTP 连接
type sftpConn struct {
	ssh      *cryptossh.Client
	sftp     *sftp.Client
	lastUsed time.Time
}

// alive 限时探活，失联时 Getwd 会长时间阻塞
func (c *sftpConn) alive() bool {
	done := make(chan error, 1)
	go func() {
		_, err := c.sftp.Getwd()
		done <- err
	}()
	select {
	case err := <-done:
		return err == nil
	case <-time.After(5 * time.Second):
		return false
	}
}

// transferTarget 互传的写入端，client 为 nil 时写本机
type transferTarget struct {
	client *sftp.Client
	file   io.WriteCloser
	path   string
	temp   string
}

func newTransferTarget(client *sftp.Client, path string) (*transferTarget, error) {
	target := &transferTarget{client: client, path: path}
	// 目标是符号链接时写入它指向的文件
	if client == nil {
		if resolved, err := filepath.EvalSymlinks(path); err == nil {
			target.path = resolved
		}
	} else if resolved, err := client.RealPath(path); err == nil {
		target.path = resolved
	}
	target.temp = filepath.Join(filepath.Dir(target.path), ".transfer-"+str.Random(16))

	var err error
	if client == nil {
		target.file, err = os.OpenFile(target.temp, os.O_WRONLY|os.O_CREATE|os.O_EXCL, 0600)
	} else {
		target.file, err = client.OpenFile(target.temp, os.O_WRONLY|os.O_CREATE|os.O_EXCL)
	}
	return target, err
}

// commit 以临时文件替换目标，已有文件保留属主
func (t *transferTarget) commit(mode os.FileMode) error {
	if err := t.file.Close(); err != nil {
		return err
	}

	if t.client == nil {
		if info, err := os.Stat(t.path); err == nil {
			if stat, ok := info.Sys().(*syscall.Stat_t); ok {
				_ = os.Chown(t.temp, int(stat.Uid), int(stat.Gid))
			}
		}
		if err := os.Chmod(t.temp, mode); err != nil {
			return err
		}
		return os.Rename(t.temp, t.path)
	}

	if info, err := t.client.Stat(t.path); err == nil {
		if stat, ok := info.Sys().(*sftp.FileStat); ok {
			_ = t.client.Chown(t.temp, int(stat.UID), int(stat.GID))
		}
	}
	_ = t.client.Chmod(t.temp, mode)
	if err := t.client.PosixRename(t.temp, t.path); err == nil {
		return nil
	}
	// 不支持覆盖改名的服务端须先删除目标
	_ = t.client.Remove(t.path)
	return t.client.Rename(t.temp, t.path)
}

// discard 清理未提交的临时文件
func (t *transferTarget) discard() {
	_ = t.file.Close()
	if t.client == nil {
		_ = os.Remove(t.temp)
	} else {
		_ = t.client.Remove(t.temp)
	}
}

// transferProbe 统计传输进度并响应取消
type transferProbe struct {
	ctx         context.Context
	r           io.Reader
	w           io.Writer
	transferred int64
	total       int64
	progress    func(transferred, total int64)
}

func (t *transferProbe) Read(p []byte) (int, error) {
	if err := t.ctx.Err(); err != nil {
		return 0, err
	}
	n, err := t.r.Read(p)
	t.advance(n)
	return n, err
}

func (t *transferProbe) Write(p []byte) (int, error) {
	if err := t.ctx.Err(); err != nil {
		return 0, err
	}
	n, err := t.w.Write(p)
	t.advance(n)
	return n, err
}

func (t *transferProbe) advance(n int) {
	if n > 0 {
		t.transferred += int64(n)
		t.progress(t.transferred, t.total)
	}
}
