package data

import (
	"bytes"
	"context"
	"crypto/ed25519"
	"crypto/rand"
	"fmt"
	"net"
	"net/netip"
	"os"
	"path/filepath"
	"sync/atomic"
	"testing"
	"time"

	"github.com/leonelquinteros/gotext"
	"github.com/libtnb/assert/check"
	"github.com/libtnb/assert/must"
	"github.com/pkg/sftp"
	cryptossh "golang.org/x/crypto/ssh"

	"github.com/acepanel/panel/v3/internal/biz"
	"github.com/acepanel/panel/v3/internal/request"
)

func TestSSHLocalFileOps(t *testing.T) {
	repo := &sshRepo{t: gotext.NewLocale("", "en"), conns: make(map[uint]*sftpConn)}
	dir := t.TempDir()

	data := make([]byte, 2<<20)
	_, _ = rand.Read(data)
	src := filepath.Join(dir, "src.bin")
	if err := os.WriteFile(src, data, 0640); err != nil {
		t.Fatal(err)
	}

	files, err := repo.ListFiles(0, dir)
	if err != nil {
		t.Fatalf("ListFiles: %v", err)
	}
	if len(files) != 1 || files[0].Name != "src.bin" || files[0].Size != int64(len(data)) {
		t.Fatalf("unexpected files: %+v", files[0])
	}

	sub := filepath.Join(dir, "sub/deep")
	if err = repo.Mkdir(0, sub); err != nil {
		t.Fatalf("Mkdir: %v", err)
	}

	dst := filepath.Join(sub, "dst.bin")
	var calls int
	var lastTransferred, lastTotal int64
	err = repo.TransferFile(context.Background(), 0, src, 0, dst, func(transferred, total int64) {
		calls++
		lastTransferred, lastTotal = transferred, total
	})
	if err != nil {
		t.Fatalf("TransferFile: %v", err)
	}
	if calls == 0 || lastTransferred != int64(len(data)) || lastTotal != int64(len(data)) {
		t.Fatalf("progress not reported: calls=%d transferred=%d total=%d", calls, lastTransferred, lastTotal)
	}
	got, err := os.ReadFile(dst)
	if err != nil {
		t.Fatal(err)
	}
	if !bytes.Equal(got, data) {
		t.Fatal("content mismatch")
	}
	if stat, _ := os.Stat(dst); stat.Mode().Perm() != 0640 {
		t.Fatalf("mode not preserved: %v", stat.Mode())
	}

	tree := filepath.Join(dir, "tree")
	if err = os.MkdirAll(filepath.Join(tree, "a/b"), 0755); err != nil {
		t.Fatal(err)
	}
	if err = os.WriteFile(filepath.Join(tree, "root.txt"), []byte("root"), 0644); err != nil {
		t.Fatal(err)
	}
	if err = os.WriteFile(filepath.Join(tree, "a/b/deep.txt"), []byte("deep"), 0600); err != nil {
		t.Fatal(err)
	}
	treeDst := filepath.Join(dir, "tree-copy")
	var treeTransferred, treeTotal int64
	if err = repo.TransferFile(context.Background(), 0, tree, 0, treeDst, func(transferred, total int64) {
		treeTransferred, treeTotal = transferred, total
	}); err != nil {
		t.Fatalf("transfer directory: %v", err)
	}
	if treeTransferred != 8 || treeTotal != 8 {
		t.Fatalf("directory progress mismatch: transferred=%d total=%d", treeTransferred, treeTotal)
	}
	for name, want := range map[string]string{"root.txt": "root", "a/b/deep.txt": "deep"} {
		got, err := os.ReadFile(filepath.Join(treeDst, name))
		if err != nil || string(got) != want {
			t.Fatalf("directory content mismatch for %s: %v", name, err)
		}
	}
	if stat, _ := os.Stat(filepath.Join(treeDst, "a/b/deep.txt")); stat.Mode().Perm() != 0600 {
		t.Fatalf("directory file mode not preserved: %v", stat.Mode())
	}

	ctx, cancel := context.WithCancel(context.Background())
	cancel()
	if err = repo.TransferFile(ctx, 0, src, 0, filepath.Join(dir, "cancelled.bin"), func(int64, int64) {}); err == nil {
		t.Fatal("expected error for cancelled transfer")
	}
}

func TestSSHTransferInterrupted(t *testing.T) {
	db := newDBForTest(t)
	must.NoError(t, db.AutoMigrate(&biz.SSH{}))
	repo := &sshRepo{t: gotext.NewLocale("", "en"), db: db, conns: make(map[uint]*sftpConn)}

	root := t.TempDir()
	must.NoError(t, repo.Create(&request.SSHCreate{Name: "host", Host: "127.0.0.1", Port: newSFTPServerForTest(t, root), AuthMethod: "password", User: "root", Password: "secret"}))
	hosts, _, err := repo.List(1, 10)
	must.NoError(t, err)

	src := filepath.Join(t.TempDir(), "src.bin")
	must.NoError(t, os.WriteFile(src, bytes.Repeat([]byte("x"), 1<<20), 0640))

	local := t.TempDir()
	for _, target := range []struct {
		id        uint
		dir, path string
	}{
		{0, local, filepath.Join(local, "dst.bin")},
		{hosts[0].ID, root, "dst.bin"},
	} {
		file := filepath.Join(target.dir, "dst.bin")
		must.NoError(t, os.WriteFile(file, []byte("old"), 0644))

		// 传输途中取消，目标文件不变且不留临时文件
		ctx, cancel := context.WithCancel(t.Context())
		check.Error(t, repo.TransferFile(ctx, 0, src, target.id, target.path, func(int64, int64) { cancel() }))
		got, err := os.ReadFile(file)
		must.NoError(t, err)
		check.Equal(t, string(got), "old")
		entries, err := os.ReadDir(target.dir)
		must.NoError(t, err)
		check.Len(t, entries, 1)

		must.NoError(t, repo.TransferFile(t.Context(), 0, src, target.id, target.path, func(int64, int64) {}))
		stat, err := os.Stat(file)
		must.NoError(t, err)
		check.Equal(t, stat.Size(), int64(1<<20))
		check.Equal(t, stat.Mode().Perm(), os.FileMode(0640))
	}
}

func TestSSHTransferIgnoresPlantedLink(t *testing.T) {
	db := newDBForTest(t)
	must.NoError(t, db.AutoMigrate(&biz.SSH{}))
	repo := &sshRepo{t: gotext.NewLocale("", "en"), db: db, conns: make(map[uint]*sftpConn)}

	root := t.TempDir()
	must.NoError(t, repo.Create(&request.SSHCreate{Name: "host", Host: "127.0.0.1", Port: newSFTPServerForTest(t, root), AuthMethod: "password", User: "root", Password: "secret"}))
	hosts, _, err := repo.List(1, 10)
	must.NoError(t, err)

	outside := t.TempDir()
	src, secret := filepath.Join(outside, "src.txt"), filepath.Join(outside, "secret")
	must.NoError(t, os.WriteFile(src, []byte("new"), 0644))
	must.NoError(t, os.WriteFile(secret, []byte("secret"), 0600))

	local := t.TempDir()
	for _, target := range []struct {
		id        uint
		dir, path string
	}{
		{0, local, filepath.Join(local, "dst.txt")},
		{hosts[0].ID, root, "dst.txt"},
	} {
		file := filepath.Join(target.dir, "dst.txt")
		must.NoError(t, os.WriteFile(file, []byte("old"), 0644))
		must.NoError(t, os.Symlink(secret, file+".transfer"))

		must.NoError(t, repo.TransferFile(t.Context(), 0, src, target.id, target.path, func(int64, int64) {}))
		got, err := os.ReadFile(secret)
		must.NoError(t, err)
		check.Equal(t, string(got), "secret")
		stat, err := os.Lstat(file)
		must.NoError(t, err)
		check.True(t, stat.Mode().IsRegular())
		// 只有目标文件和预置的链接
		entries, err := os.ReadDir(target.dir)
		must.NoError(t, err)
		check.Len(t, entries, 2)
	}
}

func TestSSHCachedConnDroppedOnUpdateAndDelete(t *testing.T) {
	db := newDBForTest(t)
	must.NoError(t, db.AutoMigrate(&biz.SSH{}))
	repo := &sshRepo{t: gotext.NewLocale("", "en"), db: db, conns: make(map[uint]*sftpConn)}

	rootA, rootB := t.TempDir(), t.TempDir()
	must.NoError(t, os.WriteFile(filepath.Join(rootA, "a.txt"), nil, 0644))
	must.NoError(t, os.WriteFile(filepath.Join(rootB, "b.txt"), nil, 0644))
	portA, portB := newSFTPServerForTest(t, rootA), newSFTPServerForTest(t, rootB)

	create := request.SSHCreate{Name: "host", Host: "127.0.0.1", Port: portA, AuthMethod: "password", User: "root", Password: "secret"}
	must.NoError(t, repo.Create(&create))
	hosts, _, err := repo.List(1, 10)
	must.NoError(t, err)
	must.Len(t, hosts, 1)
	id := hosts[0].ID

	files, err := repo.ListFiles(id, ".")
	must.NoError(t, err)
	must.Len(t, files, 1)
	check.Equal(t, files[0].Name, "a.txt")

	create.Port = portB
	must.NoError(t, repo.Update(&request.SSHUpdate{ID: id, SSHCreate: create}))
	files, err = repo.ListFiles(id, ".")
	must.NoError(t, err)
	must.Len(t, files, 1)
	check.Equal(t, files[0].Name, "b.txt")

	cached := repo.conns[id].sftp
	must.NoError(t, repo.Delete(id))
	check.Len(t, repo.conns, 0)
	_, err = cached.Getwd()
	check.Error(t, err)
}

func TestSSHDropConnSilentPeer(t *testing.T) {
	db := newDBForTest(t)
	must.NoError(t, db.AutoMigrate(&biz.SSH{}))
	repo := &sshRepo{t: gotext.NewLocale("", "en"), db: db, conns: make(map[uint]*sftpConn)}

	var silent atomic.Bool
	port := newSilentProxyForTest(t, newSFTPServerForTest(t, t.TempDir()), &silent)
	must.NoError(t, repo.Create(&request.SSHCreate{Name: "host", Host: "127.0.0.1", Port: port, AuthMethod: "password", User: "root", Password: "secret"}))
	hosts, _, err := repo.List(1, 10)
	must.NoError(t, err)
	must.Len(t, hosts, 1)
	_, err = repo.ListFiles(hosts[0].ID, ".")
	must.NoError(t, err)

	silent.Store(true)
	done := make(chan error, 1)
	go func() { done <- repo.Delete(hosts[0].ID) }()
	select {
	case err = <-done:
		must.NoError(t, err)
		check.Len(t, repo.conns, 0)
	case <-time.After(5 * time.Second):
		t.Fatal("Delete blocked on a silent peer")
	}
}

func TestSSHProbeSilentPeer(t *testing.T) {
	db := newDBForTest(t)
	must.NoError(t, db.AutoMigrate(&biz.SSH{}))
	repo := &sshRepo{t: gotext.NewLocale("", "en"), db: db, conns: make(map[uint]*sftpConn)}

	var silent atomic.Bool
	portA := newSilentProxyForTest(t, newSFTPServerForTest(t, t.TempDir()), &silent)
	portB := newSFTPServerForTest(t, t.TempDir())
	must.NoError(t, repo.Create(&request.SSHCreate{Name: "a", Host: "127.0.0.1", Port: portA, AuthMethod: "password", User: "root", Password: "secret"}))
	must.NoError(t, repo.Create(&request.SSHCreate{Name: "b", Host: "127.0.0.1", Port: portB, AuthMethod: "password", User: "root", Password: "secret"}))
	hosts, _, err := repo.List(1, 10)
	must.NoError(t, err)
	must.Len(t, hosts, 2)
	// 列表按 id 倒序
	a, b := hosts[1].ID, hosts[0].ID
	_, err = repo.ListFiles(a, ".")
	must.NoError(t, err)

	silent.Store(true)
	listed := make(chan error, 1)
	go func() {
		_, err := repo.ListFiles(a, ".")
		listed <- err
	}()
	// 等待 ListFiles 阻塞在探活上并持有缓存锁
	for repo.mu.TryLock() {
		repo.mu.Unlock()
		select {
		case err = <-listed:
			t.Fatalf("ListFiles returned without blocking on the probe: %v", err)
		case <-time.After(10 * time.Millisecond):
		}
	}
	deleted := make(chan error, 1)
	go func() { deleted <- repo.Delete(b) }()
	select {
	case err = <-deleted:
		must.NoError(t, err)
		check.ErrorContains(t, <-listed, "failed to connect to a")
		check.MapNotContainsKey(t, repo.conns, a)
	case <-time.After(10 * time.Second):
		t.Fatal("Delete blocked behind a probe on a silent peer")
	}
}

// newSFTPServerForTest 启动本地 SFTP 服务并返回端口
func newSFTPServerForTest(t *testing.T, root string) uint {
	t.Helper()
	_, key, err := ed25519.GenerateKey(rand.Reader)
	must.NoError(t, err)
	signer, err := cryptossh.NewSignerFromKey(key)
	must.NoError(t, err)
	config := &cryptossh.ServerConfig{
		PasswordCallback: func(cryptossh.ConnMetadata, []byte) (*cryptossh.Permissions, error) { return nil, nil },
	}
	config.AddHostKey(signer)

	ln, err := net.Listen("tcp", "127.0.0.1:0")
	must.NoError(t, err)
	t.Cleanup(func() { _ = ln.Close() })
	go func() {
		for {
			conn, err := ln.Accept()
			if err != nil {
				return
			}
			go serveSFTPForTest(conn, config, root)
		}
	}()

	return uint(netip.MustParseAddrPort(ln.Addr().String()).Port())
}

// newSilentProxyForTest 启动可静默丢包的转发代理
func newSilentProxyForTest(t *testing.T, target uint, silent *atomic.Bool) uint {
	t.Helper()
	ln, err := net.Listen("tcp", "127.0.0.1:0")
	must.NoError(t, err)
	t.Cleanup(func() { _ = ln.Close() })
	pipe := func(dst, src net.Conn) {
		buf := make([]byte, 32<<10)
		for {
			n, err := src.Read(buf)
			if err != nil {
				_ = dst.Close()
				_ = src.Close()
				return
			}
			if !silent.Load() {
				_, _ = dst.Write(buf[:n])
			}
		}
	}
	go func() {
		for {
			client, err := ln.Accept()
			if err != nil {
				return
			}
			if silent.Load() {
				_ = client.Close()
				continue
			}
			server, err := net.Dial("tcp", fmt.Sprintf("127.0.0.1:%d", target))
			if err != nil {
				_ = client.Close()
				continue
			}
			go pipe(server, client)
			go pipe(client, server)
		}
	}()

	return uint(netip.MustParseAddrPort(ln.Addr().String()).Port())
}

func serveSFTPForTest(conn net.Conn, config *cryptossh.ServerConfig, root string) {
	_, chans, reqs, err := cryptossh.NewServerConn(conn, config)
	if err != nil {
		return
	}
	go cryptossh.DiscardRequests(reqs)
	for newChan := range chans {
		if newChan.ChannelType() != "session" {
			_ = newChan.Reject(cryptossh.UnknownChannelType, "")
			continue
		}
		channel, requests, err := newChan.Accept()
		if err != nil {
			continue
		}
		go func() {
			for req := range requests {
				// 负载为带 4 字节长度前缀的子系统名
				ok := req.Type == "subsystem" && len(req.Payload) > 4 && string(req.Payload[4:]) == "sftp"
				_ = req.Reply(ok, nil)
				if !ok {
					continue
				}
				server, err := sftp.NewServer(channel, sftp.WithServerWorkingDirectory(root))
				if err != nil {
					_ = channel.Close()
					continue
				}
				go func() {
					_ = server.Serve()
					_ = channel.Close()
				}()
			}
		}()
	}
}
