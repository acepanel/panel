package cert

import (
	"bytes"
	"crypto"
	"crypto/ecdsa"
	"crypto/ed25519"
	"crypto/elliptic"
	"crypto/mldsa"
	"crypto/rand"
	"crypto/rsa"
	"crypto/x509"
	"crypto/x509/pkix"
	"encoding/asn1"
	"encoding/pem"
	"errors"
	"fmt"
	"math/big"
	"net"
	"slices"
	"strings"
	"time"

	"github.com/samber/lo"
)

// selfSignedCN 自签名证书的使用者名称，也用来辨认证书是否出自本包
const selfSignedCN = "AcePanel"

var errNotMLDSA = errors.New("not an ML-DSA private key")

var (
	oidMLDSA44 = asn1.ObjectIdentifier{2, 16, 840, 1, 101, 3, 4, 3, 17}
	oidMLDSA65 = asn1.ObjectIdentifier{2, 16, 840, 1, 101, 3, 4, 3, 18}
	oidMLDSA87 = asn1.ObjectIdentifier{2, 16, 840, 1, 101, 3, 4, 3, 19}
)

func ParseCert(crt []byte) (x509.Certificate, error) {
	certBlock, _ := pem.Decode(crt)
	if certBlock == nil {
		return x509.Certificate{}, errors.New("invalid PEM block")
	}
	cert, err := x509.ParseCertificate(certBlock.Bytes)
	if err != nil {
		return x509.Certificate{}, err
	}

	return *cert, nil
}

// SANs 取证书的全部使用者可选名称，域名在前、IP 在后
func SANs(cert x509.Certificate) []string {
	return slices.Concat(cert.DNSNames, lo.Map(cert.IPAddresses, func(ip net.IP, _ int) string {
		return ip.String()
	}))
}

func ParseKey(key []byte) (crypto.Signer, error) {
	// 私钥前面可能还有别的块，如 openssl ecparam 输出的 EC PARAMETERS
	var keyBlockDER *pem.Block
	for {
		keyBlockDER, key = pem.Decode(key)
		if keyBlockDER == nil {
			return nil, errors.New("no private key found in PEM data")
		}
		if keyBlockDER.Type == "PRIVATE KEY" || strings.HasSuffix(keyBlockDER.Type, " PRIVATE KEY") {
			break
		}
	}

	if parse, err := x509.ParsePKCS1PrivateKey(keyBlockDER.Bytes); err == nil {
		return parse, nil
	}

	if parse, err := x509.ParsePKCS8PrivateKey(keyBlockDER.Bytes); err == nil {
		// X25519 这类只能做密钥交换的私钥配不了证书
		signer, ok := parse.(crypto.Signer)
		if !ok {
			return nil, fmt.Errorf("found unknown private key type in PKCS#8 wrapping: %T", parse)
		}
		return signer, nil
	}

	if parse, err := parseMLDSAKey(keyBlockDER.Bytes); !errors.Is(err, errNotMLDSA) {
		return parse, err
	}

	return x509.ParseECPrivateKey(keyBlockDER.Bytes)
}

// parseMLDSAKey 解析同时带种子和展开密钥的 ML-DSA 私钥，OpenSSL 默认导出这种格式而标准库只认纯种子
func parseMLDSAKey(der []byte) (crypto.Signer, error) {
	var pkcs8 struct {
		Version    int
		Algo       pkix.AlgorithmIdentifier
		PrivateKey []byte
	}
	if _, err := asn1.Unmarshal(der, &pkcs8); err != nil {
		return nil, errNotMLDSA
	}

	var params mldsa.Parameters
	switch {
	case pkcs8.Algo.Algorithm.Equal(oidMLDSA44):
		params = mldsa.MLDSA44()
	case pkcs8.Algo.Algorithm.Equal(oidMLDSA65):
		params = mldsa.MLDSA65()
	case pkcs8.Algo.Algorithm.Equal(oidMLDSA87):
		params = mldsa.MLDSA87()
	default:
		return nil, errNotMLDSA
	}

	// 只有展开密钥时无从还原种子，标准库也没有从展开密钥构造私钥的入口
	var both struct {
		Seed     []byte
		Expanded []byte
	}
	if rest, err := asn1.Unmarshal(pkcs8.PrivateKey, &both); err != nil || len(rest) > 0 {
		return nil, errors.New("ML-DSA private key without seed is not supported")
	}

	key, err := mldsa.NewPrivateKey(params, both.Seed)
	if err != nil {
		return nil, err
	}
	return key, nil
}

// Match 判断私钥与证书是否成对
func Match(cert x509.Certificate, key crypto.Signer) bool {
	pub, ok := cert.PublicKey.(interface{ Equal(crypto.PublicKey) bool })
	return ok && pub.Equal(key.Public())
}

func EncodeKey(key crypto.Signer) ([]byte, error) {
	var pemType string
	var keyBytes []byte
	switch key := key.(type) {
	case *ecdsa.PrivateKey:
		var err error
		pemType = "EC"
		keyBytes, err = x509.MarshalECPrivateKey(key)
		if err != nil {
			return nil, err
		}
	case *rsa.PrivateKey:
		pemType = "RSA"
		keyBytes = x509.MarshalPKCS1PrivateKey(key)
	case ed25519.PrivateKey:
		var err error
		pemType = "ED25519"
		keyBytes, err = x509.MarshalPKCS8PrivateKey(key)
		if err != nil {
			return nil, err
		}
	default:
		return nil, fmt.Errorf("unsupported key type %T", key)
	}
	pemKey := pem.Block{Type: pemType + " PRIVATE KEY", Bytes: keyBytes}
	return pem.EncodeToMemory(&pemKey), nil
}

// GenerateSelfSigned 生成自签名证书
func GenerateSelfSigned(names []string) (cert []byte, key []byte, err error) {
	// 1) 生成 ECDSA P-384 密钥对
	priv, err := ecdsa.GenerateKey(elliptic.P384(), rand.Reader)
	if err != nil {
		return nil, nil, fmt.Errorf("generate ecdsa key: %w", err)
	}

	// 2) 解析 SAN
	var dnsNames []string
	var ipAddrs []net.IP
	for _, n := range names {
		if ip := net.ParseIP(n); ip != nil {
			ipAddrs = append(ipAddrs, ip)
		} else if n != "" {
			dnsNames = append(dnsNames, n)
		}
	}
	if len(dnsNames) == 0 && len(ipAddrs) == 0 {
		return nil, nil, errors.New("names is empty: SAN must not be empty")
	}

	// 3) 随机 128 位序列号
	serialLimit := new(big.Int).Lsh(big.NewInt(1), 128)
	serial, err := rand.Int(rand.Reader, serialLimit)
	if err != nil {
		return nil, nil, err
	}

	now := time.Now().Add(-5 * time.Minute) // 避免时钟偏差导致 not yet valid

	// 4) 组装证书模板
	tmpl := x509.Certificate{
		SerialNumber: serial,
		Subject:      pkix.Name{CommonName: selfSignedCN},
		NotBefore:    now,
		NotAfter:     now.AddDate(1, 0, 0), // 1 年

		DNSNames:    dnsNames,
		IPAddresses: ipAddrs,

		KeyUsage:              x509.KeyUsageDigitalSignature | x509.KeyUsageKeyEncipherment,
		ExtKeyUsage:           []x509.ExtKeyUsage{x509.ExtKeyUsageServerAuth},
		BasicConstraintsValid: true,
	}

	der, err := x509.CreateCertificate(rand.Reader, &tmpl, &tmpl, &priv.PublicKey, priv)
	if err != nil {
		return nil, nil, err
	}

	// 5) 输出 PEM 证书
	cert = pem.EncodeToMemory(&pem.Block{Type: "CERTIFICATE", Bytes: der})

	keyBytes, err := x509.MarshalPKCS8PrivateKey(priv)
	if err != nil {
		return nil, nil, err
	}
	key = pem.EncodeToMemory(&pem.Block{Type: "PRIVATE KEY", Bytes: keyBytes})

	return cert, key, nil
}

// Outdated 判断证书是否由 GenerateSelfSigned 用已弃用的密钥算法签发
func Outdated(cert x509.Certificate) bool {
	if cert.Subject.CommonName != selfSignedCN || !bytes.Equal(cert.RawIssuer, cert.RawSubject) {
		return false
	}
	pub, ok := cert.PublicKey.(*ecdsa.PublicKey)
	return !ok || pub.Curve != elliptic.P384()
}
