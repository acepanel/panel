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

// selfSignedCN 自签名证书的 CN，用于识别本包签发的证书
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
	// 跳过 EC PARAMETERS 等非私钥块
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
		// X25519 等私钥不能签名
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

// parseMLDSAKey 解析标准库不支持的带展开密钥 ML-DSA 私钥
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

	// 标准库只能从种子构造私钥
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
	var err error
	switch key := key.(type) {
	case *ecdsa.PrivateKey:
		pemType = "EC PRIVATE KEY"
		keyBytes, err = x509.MarshalECPrivateKey(key)
	case *rsa.PrivateKey:
		pemType = "RSA PRIVATE KEY"
		keyBytes = x509.MarshalPKCS1PrivateKey(key)
	case ed25519.PrivateKey:
		pemType = "ED25519 PRIVATE KEY"
		keyBytes, err = x509.MarshalPKCS8PrivateKey(key)
	case *mldsa.PrivateKey:
		pemType = "PRIVATE KEY"
		keyBytes, err = x509.MarshalPKCS8PrivateKey(key)
	default:
		return nil, fmt.Errorf("unsupported key type %T", key)
	}
	if err != nil {
		return nil, err
	}
	pemKey := pem.Block{Type: pemType, Bytes: keyBytes}
	return pem.EncodeToMemory(&pemKey), nil
}

func GenerateSelfSigned(names []string) (cert []byte, key []byte, err error) {
	priv, err := ecdsa.GenerateKey(elliptic.P384(), rand.Reader)
	if err != nil {
		return nil, nil, fmt.Errorf("generate ecdsa key: %w", err)
	}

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

	serialLimit := new(big.Int).Lsh(big.NewInt(1), 128)
	serial, err := rand.Int(rand.Reader, serialLimit)
	if err != nil {
		return nil, nil, err
	}

	now := time.Now().Add(-5 * time.Minute) // 容忍时钟偏差

	tmpl := x509.Certificate{
		SerialNumber: serial,
		Subject:      pkix.Name{CommonName: selfSignedCN},
		NotBefore:    now,
		NotAfter:     now.AddDate(1, 0, 0),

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

	cert = pem.EncodeToMemory(&pem.Block{Type: "CERTIFICATE", Bytes: der})

	keyBytes, err := x509.MarshalPKCS8PrivateKey(priv)
	if err != nil {
		return nil, nil, err
	}
	key = pem.EncodeToMemory(&pem.Block{Type: "PRIVATE KEY", Bytes: keyBytes})

	return cert, key, nil
}

// IsPanelSelfSigned 判断是否为面板生成的自签名证书
func IsPanelSelfSigned(cert x509.Certificate) bool {
	return cert.Subject.CommonName == selfSignedCN && bytes.Equal(cert.RawIssuer, cert.RawSubject)
}

// Outdated 判断自签名证书是否使用了弃用的密钥算法
func Outdated(cert x509.Certificate) bool {
	if !IsPanelSelfSigned(cert) {
		return false
	}
	pub, ok := cert.PublicKey.(*ecdsa.PublicKey)
	return !ok || pub.Curve != elliptic.P384()
}
