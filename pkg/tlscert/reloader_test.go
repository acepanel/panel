package tlscert

import (
	"crypto/mldsa"
	"crypto/rand"
	"crypto/x509"
	"crypto/x509/pkix"
	"encoding/asn1"
	"encoding/pem"
	"math/big"
	"os"
	"path/filepath"
	"testing"
	"time"

	"github.com/libtnb/assert/check"
	"github.com/libtnb/assert/must"

	pkgcert "github.com/acepanel/panel/v3/pkg/cert"
)

func TestReloader(t *testing.T) {
	selfSignedCert, selfSignedKey, err := pkgcert.GenerateSelfSigned([]string{"haozi.dev"})
	must.NoError(t, err)

	// OpenSSL 默认导出的 ML-DSA 私钥同时带种子和展开密钥，标准库的 tls.X509KeyPair 读不了
	mldsaKey, err := mldsa.GenerateKey(mldsa.MLDSA65())
	must.NoError(t, err)
	tmpl := &x509.Certificate{
		SerialNumber: big.NewInt(1),
		Subject:      pkix.Name{CommonName: "haozi.dev"},
		NotBefore:    time.Now().Add(-time.Minute),
		NotAfter:     time.Now().Add(time.Hour),
	}
	der, err := x509.CreateCertificate(rand.Reader, tmpl, tmpl, mldsaKey.Public(), mldsaKey)
	must.NoError(t, err)
	mldsaCert := pem.EncodeToMemory(&pem.Block{Type: "CERTIFICATE", Bytes: der})
	both, err := asn1.Marshal(struct{ Seed, Expanded []byte }{mldsaKey.Bytes(), make([]byte, 64)})
	must.NoError(t, err)
	der, err = asn1.Marshal(struct {
		Version    int
		Algo       pkix.AlgorithmIdentifier
		PrivateKey []byte
	}{Algo: pkix.AlgorithmIdentifier{Algorithm: asn1.ObjectIdentifier{2, 16, 840, 1, 101, 3, 4, 3, 18}}, PrivateKey: both})
	must.NoError(t, err)
	mldsaKeyPEM := pem.EncodeToMemory(&pem.Block{Type: "PRIVATE KEY", Bytes: der})

	tests := []struct {
		name string
		cert []byte
		key  []byte
	}{
		{name: "self-signed", cert: selfSignedCert, key: selfSignedKey},
		{name: "ML-DSA with expanded key", cert: mldsaCert, key: mldsaKeyPEM},
	}
	for _, tt := range tests {
		t.Run(tt.name, func(t *testing.T) {
			dir := t.TempDir()
			certFile, keyFile := filepath.Join(dir, "cert.pem"), filepath.Join(dir, "cert.key")
			must.NoError(t, os.WriteFile(certFile, tt.cert, 0600))
			must.NoError(t, os.WriteFile(keyFile, tt.key, 0600))

			reloader, err := NewReloader(certFile, keyFile)
			must.NoError(t, err)
			t.Cleanup(func() { _ = reloader.Close() })

			cert, err := reloader.GetCertificate(nil)
			must.NoError(t, err)
			check.NotNil(t, cert.PrivateKey)
		})
	}

	// 私钥与证书不成对时拒绝加载
	dir := t.TempDir()
	certFile, keyFile := filepath.Join(dir, "cert.pem"), filepath.Join(dir, "cert.key")
	must.NoError(t, os.WriteFile(certFile, selfSignedCert, 0600))
	must.NoError(t, os.WriteFile(keyFile, mldsaKeyPEM, 0600))
	_, err = NewReloader(certFile, keyFile)
	check.Error(t, err)
}
