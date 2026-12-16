package storage

import (
	"context"
	"errors"
	"fmt"
	"io"
	"net"
	"os"
	"path/filepath"
	"strings"
	"time"

	"github.com/pkg/sftp"
	"golang.org/x/crypto/ssh"
)

type SFTPConfig struct {
	Host       string
	Port       int // 默认 22
	Username   string
	Password   string
	PrivateKey string
	BasePath   string
	Timeout    time.Duration // 连接超时，默认 30 秒
}

type sftpStorage struct {
	config SFTPConfig
}

func NewSFTP(config SFTPConfig) (Storage, error) {
	if config.Port == 0 {
		config.Port = 22
	}
	if config.Timeout == 0 {
		config.Timeout = 30 * time.Second
	}
	config.BasePath = strings.TrimSuffix(config.BasePath, "/")

	if config.Username == "" || (config.Password == "" && config.PrivateKey == "") {
		return nil, errors.New("username and either password or private key must be provided")
	}

	return &sftpStorage{config: config}, nil
}

func (s *sftpStorage) Delete(ctx context.Context, files ...string) error {
	client, cleanup, err := s.connect(ctx)
	if err != nil {
		return err
	}
	defer cleanup()

	for _, file := range files {
		remotePath := joinPath(s.config.BasePath, file)
		if err = client.Remove(remotePath); err != nil && !errors.Is(err, os.ErrNotExist) {
			return err
		}
	}
	return nil
}

func (s *sftpStorage) List(ctx context.Context, path string) ([]File, error) {
	client, cleanup, err := s.connect(ctx)
	if err != nil {
		return nil, err
	}
	defer cleanup()

	if s.config.BasePath != "" {
		_ = client.MkdirAll(s.config.BasePath)
	}

	entries, err := client.ReadDir(joinPath(s.config.BasePath, path))
	if err != nil {
		return nil, err
	}
	return toFiles(entries), nil
}

func (s *sftpStorage) Put(ctx context.Context, file string, content io.Reader) error {
	client, cleanup, err := s.connect(ctx)
	if err != nil {
		return err
	}
	defer cleanup()

	remotePath := joinPath(s.config.BasePath, file)

	remoteDir := filepath.Dir(remotePath)
	if remoteDir != "." {
		_ = client.MkdirAll(remoteDir)
	}

	remoteFile, err := client.Create(remotePath)
	if err != nil {
		return err
	}

	// 并发写入，io.Copy 顺序写在高延迟链路上很慢
	if _, err = remoteFile.ReadFromWithConcurrency(&ctxReader{ctx: ctx, r: content}, 0); err != nil {
		_ = remoteFile.Close()
		return err
	}

	// 写入错误可能到 Close 才暴露，不能忽略
	return remoteFile.Close()
}

func (s *sftpStorage) Rename(ctx context.Context, src, dst string) error {
	client, cleanup, err := s.connect(ctx)
	if err != nil {
		return err
	}
	defer cleanup()

	return client.Rename(joinPath(s.config.BasePath, src), joinPath(s.config.BasePath, dst))
}

func (s *sftpStorage) connect(ctx context.Context) (*sftp.Client, func(), error) {
	var auth []ssh.AuthMethod
	if s.config.Password != "" {
		auth = append(auth, ssh.Password(s.config.Password))
	}
	if s.config.PrivateKey != "" {
		signer, err := ssh.ParsePrivateKey([]byte(s.config.PrivateKey))
		if err != nil {
			return nil, nil, fmt.Errorf("failed to parse private key: %w", err)
		}
		auth = append(auth, ssh.PublicKeys(signer))
	}

	clientConfig := &ssh.ClientConfig{
		User:            s.config.Username,
		Auth:            auth,
		Timeout:         s.config.Timeout,
		HostKeyCallback: ssh.InsecureIgnoreHostKey(), //nolint:gosec
	}

	addr := fmt.Sprintf("%s:%d", s.config.Host, s.config.Port)
	conn, err := (&net.Dialer{Timeout: s.config.Timeout}).DialContext(ctx, "tcp", addr)
	if err != nil {
		return nil, nil, fmt.Errorf("failed to connect to SSH server: %w", err)
	}
	// ClientConfig.Timeout 只管拨号，取消时关闭连接以中断读写
	stop := context.AfterFunc(ctx, func() { _ = conn.Close() })

	sshConn, chans, reqs, err := ssh.NewClientConn(conn, addr, clientConfig)
	if err != nil {
		stop()
		_ = conn.Close()
		return nil, nil, fmt.Errorf("failed to connect to SSH server: %w", err)
	}
	sshClient := ssh.NewClient(sshConn, chans, reqs)

	sftpClient, err := sftp.NewClient(sshClient)
	if err != nil {
		stop()
		_ = sshClient.Close()
		return nil, nil, fmt.Errorf("failed to create SFTP client: %w", err)
	}

	cleanup := func() {
		stop()
		_ = sftpClient.Close()
		_ = sshClient.Close()
	}

	return sftpClient, cleanup, nil
}
