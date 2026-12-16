package tlscert

import (
	"crypto/tls"
	"crypto/x509"
	"encoding/pem"
	"fmt"
	"os"
	"path/filepath"
	"sync"

	"github.com/fsnotify/fsnotify"

	pkgcert "github.com/acepanel/panel/v3/pkg/cert"
)

// Reloader 证书热重载器
type Reloader struct {
	certFile string
	keyFile  string

	mu   sync.RWMutex
	cert *tls.Certificate

	onReload func()

	watcher *fsnotify.Watcher
	done    chan struct{}
}

// NewReloader 创建证书热重载器，onReload 在重载成功后调用
func NewReloader(certFile, keyFile string, onReload func()) (*Reloader, error) {
	r := &Reloader{
		certFile: certFile,
		keyFile:  keyFile,
		onReload: onReload,
		done:     make(chan struct{}),
	}
	if err := r.loadCert(); err != nil {
		return nil, err
	}

	watcher, err := fsnotify.NewWatcher()
	if err != nil {
		return nil, fmt.Errorf("failed to create file watcher: %w", err)
	}
	r.watcher = watcher

	certDir := filepath.Dir(certFile)
	if err = watcher.Add(certDir); err != nil {
		_ = watcher.Close()
		return nil, fmt.Errorf("failed to watch directory %s: %w", certDir, err)
	}

	go r.watch()

	return r, nil
}

func (r *Reloader) GetCertificate(_ *tls.ClientHelloInfo) (*tls.Certificate, error) {
	r.mu.RLock()
	defer r.mu.RUnlock()
	return r.cert, nil
}

func (r *Reloader) Close() error {
	close(r.done)
	return r.watcher.Close()
}

// watch 在证书文件变更时自动重载
func (r *Reloader) watch() {
	certBase := filepath.Base(r.certFile)
	keyBase := filepath.Base(r.keyFile)
	for {
		select {
		case event, ok := <-r.watcher.Events:
			if !ok {
				return
			}
			name := filepath.Base(event.Name)
			if name != certBase && name != keyBase {
				continue
			}
			if !event.Has(fsnotify.Write) && !event.Has(fsnotify.Create) {
				continue
			}
			if err := r.loadCert(); err == nil {
				fmt.Println("[TLS] certificate reloaded successfully")
				// onReload 可能耗时，不能阻塞监听循环
				go r.onReload()
			}
		case err, ok := <-r.watcher.Errors:
			if !ok {
				return
			}
			fmt.Println("[TLS] file watcher error:", err)
		case <-r.done:
			return
		}
	}
}

// loadCert 从文件加载并验证证书
func (r *Reloader) loadCert() error {
	certPEM, err := os.ReadFile(r.certFile)
	if err != nil {
		return err
	}
	keyPEM, err := os.ReadFile(r.keyFile)
	if err != nil {
		return err
	}

	// 转为 PKCS#8，标准库读不了 OpenSSL 导出的 ML-DSA 私钥
	key, err := pkgcert.ParseKey(keyPEM)
	if err != nil {
		return err
	}
	der, err := x509.MarshalPKCS8PrivateKey(key)
	if err != nil {
		return err
	}
	cert, err := tls.X509KeyPair(certPEM, pem.EncodeToMemory(&pem.Block{Type: "PRIVATE KEY", Bytes: der}))
	if err != nil {
		return err
	}

	r.mu.Lock()
	r.cert = &cert
	r.mu.Unlock()

	return nil
}
