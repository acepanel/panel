package tlscert

import (
	"crypto/tls"
	"crypto/x509"
	"encoding/pem"
	"errors"
	"os"
	"sync"

	"github.com/acepanel/panel/v3/pkg/cert"
	"github.com/acepanel/panel/v3/pkg/io"
)

func LoadPair(certFile, keyFile string) (tls.Certificate, error) {
	crt, err := os.ReadFile(certFile)
	if err != nil {
		return tls.Certificate{}, err
	}
	key, err := os.ReadFile(keyFile)
	if err != nil {
		return tls.Certificate{}, err
	}
	return ParsePair(crt, key)
}

// ParsePair 统一证书保存与热加载的校验，兼容 OpenSSL 导出的 ML-DSA 私钥
func ParsePair(certPEM, keyPEM []byte) (tls.Certificate, error) {
	key, err := cert.ParseKey(keyPEM)
	if err != nil {
		return tls.Certificate{}, err
	}
	der, err := x509.MarshalPKCS8PrivateKey(key)
	if err != nil {
		return tls.Certificate{}, err
	}
	return tls.X509KeyPair(certPEM, pem.EncodeToMemory(&pem.Block{Type: "PRIVATE KEY", Bytes: der}))
}

var writeMu sync.Mutex

// WritePair 避免手动更换与自动续签交错写入，私钥写入失败时还原证书
func WritePair(certFile, keyFile string, certPEM, keyPEM []byte) error {
	if _, err := ParsePair(certPEM, keyPEM); err != nil {
		return err
	}

	writeMu.Lock()
	defer writeMu.Unlock()
	old, err := os.ReadFile(certFile)
	if err != nil && !errors.Is(err, os.ErrNotExist) {
		return err
	}
	if err := io.WritePrivate(certFile, certPEM); err != nil {
		return err
	}
	if err := io.WritePrivate(keyFile, keyPEM); err != nil {
		if old == nil {
			return errors.Join(err, os.Remove(certFile))
		}
		return errors.Join(err, io.WritePrivate(certFile, old))
	}
	return nil
}
