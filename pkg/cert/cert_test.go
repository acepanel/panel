package cert

import (
	"crypto"
	"crypto/ecdsa"
	"crypto/elliptic"
	"crypto/mldsa"
	"crypto/rand"
	"crypto/x509"
	"crypto/x509/pkix"
	"encoding/asn1"
	"encoding/pem"
	"math/big"
	"testing"
	"time"

	"github.com/libtnb/assert/check"
	"github.com/libtnb/assert/must"
)

// issue 用 signer 给 pub 签一张证书，parent 为 nil 时自签
func issue(t *testing.T, cn string, pub crypto.PublicKey, signer crypto.Signer, parent *x509.Certificate) x509.Certificate {
	t.Helper()
	tmpl := &x509.Certificate{
		SerialNumber: big.NewInt(1),
		Subject:      pkix.Name{CommonName: cn},
		NotBefore:    time.Now().Add(-time.Minute),
		NotAfter:     time.Now().Add(time.Hour),
		DNSNames:     []string{"haozi.dev"},
	}
	if parent == nil {
		parent = tmpl
	}
	der, err := x509.CreateCertificate(rand.Reader, tmpl, parent, pub, signer)
	must.NoError(t, err)
	parsed, err := ParseCert(pem.EncodeToMemory(&pem.Block{Type: "CERTIFICATE", Bytes: der}))
	must.NoError(t, err)
	return parsed
}

func TestGenerateSelfSigned(t *testing.T) {
	certPEM, keyPEM, err := GenerateSelfSigned([]string{"haozi.dev", "192.0.2.1", "2001:db8::1"})
	must.NoError(t, err)

	block, _ := pem.Decode(certPEM)
	must.NotNil(t, block)
	check.Equal(t, block.Type, "CERTIFICATE")

	parsed, err := ParseCert(certPEM)
	must.NoError(t, err)
	check.DeepEqual(t, parsed.DNSNames, []string{"haozi.dev"})
	check.Equal(t, parsed.Subject.CommonName, "AcePanel")
	check.DeepEqual(t, SANs(parsed), []string{"haozi.dev", "192.0.2.1", "2001:db8::1"})
	check.Equal(t, parsed.SignatureAlgorithm, x509.ECDSAWithSHA384)
	pub, ok := parsed.PublicKey.(*ecdsa.PublicKey)
	must.True(t, ok)
	check.Equal(t, pub.Curve, elliptic.P384())
	check.False(t, Outdated(parsed))

	keyDecoded, _ := pem.Decode(keyPEM)
	must.NotNil(t, keyDecoded)
	check.Equal(t, keyDecoded.Type, "PRIVATE KEY")
}

func TestMatch(t *testing.T) {
	certPEM, keyPEM, err := GenerateSelfSigned([]string{"haozi.dev"})
	must.NoError(t, err)
	_, otherPEM, err := GenerateSelfSigned([]string{"haozi.dev"})
	must.NoError(t, err)

	cert, err := ParseCert(certPEM)
	must.NoError(t, err)
	key, err := ParseKey(keyPEM)
	must.NoError(t, err)
	other, err := ParseKey(otherPEM)
	must.NoError(t, err)

	check.True(t, Match(cert, key))
	check.False(t, Match(cert, other))
}

func TestParseKeySkipsLeadingBlocks(t *testing.T) {
	certPEM, keyPEM, err := GenerateSelfSigned([]string{"haozi.dev"})
	must.NoError(t, err)
	cert, err := ParseCert(certPEM)
	must.NoError(t, err)

	// openssl ecparam -genkey 会在私钥前面带一个参数块
	params := pem.EncodeToMemory(&pem.Block{Type: "EC PARAMETERS", Bytes: []byte{0x06, 0x05, 0x2b, 0x81, 0x04, 0x00, 0x22}})
	key, err := ParseKey(append(params, keyPEM...))
	must.NoError(t, err)
	check.True(t, Match(cert, key))

	_, err = ParseKey(certPEM)
	check.ErrorContains(t, err, "no private key found")
	_, err = ParseKey([]byte("not pem"))
	check.ErrorContains(t, err, "no private key found")
}

func TestOutdated(t *testing.T) {
	p256, err := ecdsa.GenerateKey(elliptic.P256(), rand.Reader)
	must.NoError(t, err)
	p384, err := ecdsa.GenerateKey(elliptic.P384(), rand.Reader)
	must.NoError(t, err)

	// 旧版本签发的自签名证书
	check.True(t, Outdated(issue(t, "AcePanel", &p256.PublicKey, p256, nil)))
	check.False(t, Outdated(issue(t, "AcePanel", &p384.PublicKey, p384, nil)))

	// 不是本包签发的证书不管用什么算法都不算
	check.False(t, Outdated(issue(t, "haozi.dev", &p256.PublicKey, p256, nil)))
	ca := issue(t, "Some CA", &p384.PublicKey, p384, nil)
	check.False(t, Outdated(issue(t, "AcePanel", &p256.PublicKey, p384, &ca)))
}

func TestParseKeyMLDSA(t *testing.T) {
	oids := map[mldsa.Parameters]asn1.ObjectIdentifier{
		mldsa.MLDSA44(): oidMLDSA44,
		mldsa.MLDSA65(): oidMLDSA65,
		mldsa.MLDSA87(): oidMLDSA87,
	}
	type pkcs8 struct {
		Version    int
		Algo       pkix.AlgorithmIdentifier
		PrivateKey []byte
	}

	for params, oid := range oids {
		t.Run(params.String(), func(t *testing.T) {
			key, err := mldsa.GenerateKey(params)
			must.NoError(t, err)
			cert := issue(t, "haozi.dev", key.Public(), key, nil)

			// 纯种子
			der, err := x509.MarshalPKCS8PrivateKey(key)
			must.NoError(t, err)
			parsed, err := ParseKey(pem.EncodeToMemory(&pem.Block{Type: "PRIVATE KEY", Bytes: der}))
			must.NoError(t, err)
			check.True(t, Match(cert, parsed))

			// 种子加展开密钥，OpenSSL 的默认导出格式
			both, err := asn1.Marshal(struct{ Seed, Expanded []byte }{key.Bytes(), make([]byte, 64)})
			must.NoError(t, err)
			der, err = asn1.Marshal(pkcs8{Algo: pkix.AlgorithmIdentifier{Algorithm: oid}, PrivateKey: both})
			must.NoError(t, err)
			parsed, err = ParseKey(pem.EncodeToMemory(&pem.Block{Type: "PRIVATE KEY", Bytes: der}))
			must.NoError(t, err)
			check.True(t, Match(cert, parsed))

			// 只有展开密钥
			expanded, err := asn1.Marshal(make([]byte, 64))
			must.NoError(t, err)
			der, err = asn1.Marshal(pkcs8{Algo: pkix.AlgorithmIdentifier{Algorithm: oid}, PrivateKey: expanded})
			must.NoError(t, err)
			_, err = ParseKey(pem.EncodeToMemory(&pem.Block{Type: "PRIVATE KEY", Bytes: der}))
			must.ErrorContains(t, err, "without seed")
		})
	}
}
