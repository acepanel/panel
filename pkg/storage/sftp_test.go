package storage

import (
	"bytes"
	"context"
	"crypto/ed25519"
	"crypto/rand"
	"net"
	"os"
	"path/filepath"
	"strconv"
	"testing"
	"time"

	"github.com/libtnb/assert/check"
	"github.com/libtnb/assert/must"
	"github.com/pkg/sftp"
	"golang.org/x/crypto/ssh"
)

func TestSFTPPut(t *testing.T) {
	dir := t.TempDir()
	client, err := NewSFTP(SFTPConfig{Host: "127.0.0.1", Port: serveSFTP(t), Username: "user", Password: "pass", BasePath: dir})
	must.NoError(t, err)

	content := make([]byte, 5<<20+123)
	_, _ = rand.Read(content)
	must.NoError(t, client.Put(t.Context(), "sub/backup.tar.gz", bytes.NewReader(content)))

	got, err := os.ReadFile(filepath.Join(dir, "sub", "backup.tar.gz"))
	must.NoError(t, err)
	check.True(t, bytes.Equal(got, content))
}

func TestSFTPCancelDuringHandshake(t *testing.T) {
	listener, err := net.Listen("tcp", "127.0.0.1:0")
	must.NoError(t, err)
	stop := make(chan struct{})
	defer close(stop)
	go func() {
		conn, acceptErr := listener.Accept()
		if acceptErr != nil {
			return
		}
		<-stop
		_ = conn.Close()
	}()
	defer func() { _ = listener.Close() }()

	_, portText, err := net.SplitHostPort(listener.Addr().String())
	must.NoError(t, err)
	port, err := strconv.Atoi(portText)
	must.NoError(t, err)
	client, err := NewSFTP(SFTPConfig{Host: "127.0.0.1", Port: port, Username: "user", Password: "pass"})
	must.NoError(t, err)

	ctx, cancel := context.WithTimeout(t.Context(), 200*time.Millisecond)
	defer cancel()
	done := make(chan error, 1)
	go func() {
		_, listErr := client.List(ctx, "")
		done <- listErr
	}()

	select {
	case err = <-done:
		check.Error(t, err)
	case <-time.After(5 * time.Second):
		t.Fatal("握手阶段没有响应取消")
	}
}

// serveSFTP 启动接受任意密码的本地 SFTP 服务并返回端口
func serveSFTP(t *testing.T) int {
	t.Helper()
	_, key, err := ed25519.GenerateKey(nil)
	must.NoError(t, err)
	signer, err := ssh.NewSignerFromKey(key)
	must.NoError(t, err)
	config := &ssh.ServerConfig{
		PasswordCallback: func(ssh.ConnMetadata, []byte) (*ssh.Permissions, error) { return nil, nil },
	}
	config.AddHostKey(signer)

	listener, err := net.Listen("tcp", "127.0.0.1:0")
	must.NoError(t, err)
	t.Cleanup(func() { _ = listener.Close() })
	go func() {
		for {
			conn, acceptErr := listener.Accept()
			if acceptErr != nil {
				return
			}
			go serveSFTPConn(conn, config)
		}
	}()

	_, portText, err := net.SplitHostPort(listener.Addr().String())
	must.NoError(t, err)
	port, err := strconv.Atoi(portText)
	must.NoError(t, err)
	return port
}

func serveSFTPConn(conn net.Conn, config *ssh.ServerConfig) {
	defer func() { _ = conn.Close() }()
	_, chans, reqs, err := ssh.NewServerConn(conn, config)
	if err != nil {
		return
	}
	go ssh.DiscardRequests(reqs)

	for newChannel := range chans {
		if newChannel.ChannelType() != "session" {
			_ = newChannel.Reject(ssh.UnknownChannelType, "")
			continue
		}
		channel, requests, acceptErr := newChannel.Accept()
		if acceptErr != nil {
			return
		}
		go func() {
			for req := range requests {
				_ = req.Reply(req.Type == "subsystem", nil)
			}
		}()
		server, serverErr := sftp.NewServer(channel)
		if serverErr != nil {
			return
		}
		_ = server.Serve()
		_ = channel.Close()
	}
}
