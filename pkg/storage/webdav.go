package storage

import (
	"context"
	"fmt"
	"io"
	"net"
	"net/http"
	"path/filepath"
	"strings"
	"time"

	"github.com/studio-b12/gowebdav"
)

type WebDavConfig struct {
	URL      string
	Username string
	Password string
	BasePath string
	Timeout  time.Duration // 默认 30 秒
}

type webDavStorage struct {
	client *gowebdav.Client
	config WebDavConfig
}

func NewWebDav(config WebDavConfig) (Storage, error) {
	if config.Timeout == 0 {
		config.Timeout = 30 * time.Second
	}
	config.BasePath = strings.TrimSuffix(config.BasePath, "/")

	client := gowebdav.NewClient(config.URL, config.Username, config.Password)
	client.SetTimeout(config.Timeout)
	// 上传时关闭整体超时，由传输层分阶段超时兜底
	client.SetTransport(newTransport())

	if err := client.Connect(); err != nil {
		return nil, fmt.Errorf("failed to connect to WebDAV server: %w", err)
	}

	w := &webDavStorage{
		client: client,
		config: config,
	}

	if w.config.BasePath != "" {
		if err := w.client.MkdirAll(w.config.BasePath, 0755); err != nil {
			return nil, fmt.Errorf("failed to create base path: %w", err)
		}
	}

	return w, nil
}

func (w *webDavStorage) Delete(_ context.Context, files ...string) error {
	for _, file := range files {
		remotePath := joinPath(w.config.BasePath, file)
		if err := w.client.Remove(remotePath); err != nil {
			return err
		}
	}
	return nil
}

func (w *webDavStorage) List(_ context.Context, path string) ([]File, error) {
	entries, err := w.client.ReadDir(joinPath(w.config.BasePath, path))
	if err != nil {
		return nil, err
	}
	return toFiles(entries), nil
}

// Put 不可取消，content 非 io.Seeker 时会整个读入内存
func (w *webDavStorage) Put(_ context.Context, file string, content io.Reader) error {
	remotePath := joinPath(w.config.BasePath, file)

	remoteDir := filepath.Dir(remotePath)
	if remoteDir != "." {
		if err := w.client.MkdirAll(remoteDir, 0755); err != nil {
			return err
		}
	}

	w.client.SetTimeout(0)
	defer w.client.SetTimeout(w.config.Timeout)

	return w.client.WriteStream(remotePath, content, 0644)
}

func (w *webDavStorage) Rename(_ context.Context, src, dst string) error {
	return w.client.Rename(joinPath(w.config.BasePath, src), joinPath(w.config.BasePath, dst), true)
}

// newTransport 构造只设分阶段超时的传输层
func newTransport() *http.Transport {
	return &http.Transport{
		Proxy:                 http.ProxyFromEnvironment,
		DialContext:           (&net.Dialer{Timeout: 30 * time.Second, KeepAlive: 30 * time.Second}).DialContext,
		ForceAttemptHTTP2:     true,
		MaxIdleConns:          100,
		IdleConnTimeout:       90 * time.Second,
		TLSHandshakeTimeout:   10 * time.Second,
		ExpectContinueTimeout: time.Second,
		ResponseHeaderTimeout: time.Minute,
	}
}
