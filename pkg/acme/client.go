package acme

import (
	"context"
	"crypto/x509"
	"net"
	"slices"

	"github.com/libdns/libdns"
	"github.com/mholt/acmez/v3"
	"github.com/mholt/acmez/v3/acme"

	"github.com/acepanel/panel/v3/pkg/cert"
)

type Certificate struct {
	PrivateKey []byte
	acme.Certificate
}

type Client struct {
	Account acme.Account
	zClient acmez.Client
}

// UseDns 使用 DNS 接口验证
// alias 验证别名映射 (domain → delegated domain)，progress 进度回调，均可为 nil
func (c *Client) UseDns(dnsType DnsType, param DNSParam, alias map[string]string, progress func(string)) {
	c.zClient.ChallengeSolvers = map[string]acmez.Solver{
		acme.ChallengeTypeDNS01: &dnsSolver{
			dns:              dnsType,
			param:            param,
			records:          make(map[string][]libdns.Record),
			alias:            alias,
			progressCallback: progress,
		},
	}
}

// UseHTTP 使用 HTTP 验证
// confs 域名到配置文件路径的映射，token 会按域名投放到对应网站
// fallback 域名未命中 confs 时写入的配置文件列表
// writer 负责按 Web 服务器语法投放验证配置
func (c *Client) UseHTTP(confs map[string]string, fallback []string, writer HTTPChallengeWriter) {
	c.zClient.ChallengeSolvers = map[string]acmez.Solver{
		acme.ChallengeTypeHTTP01: httpSolver{
			confs:    confs,
			fallback: fallback,
			writer:   writer,
		},
	}
}

// UsePanel 使用面板 HTTP 验证
// conf 配置文件路径
// writer 负责按 Web 服务器语法投放验证配置
func (c *Client) UsePanel(conf string, writer HTTPChallengeWriter) {
	c.zClient.ChallengeSolvers = map[string]acmez.Solver{
		acme.ChallengeTypeHTTP01: &panelSolver{
			conf:   conf,
			writer: writer,
			tokens: make(map[string]string),
		},
	}
}

// ObtainCertificate 签发 SSL 证书
func (c *Client) ObtainCertificate(ctx context.Context, sans []string, keyType KeyType) (Certificate, error) {
	certPrivateKey, err := generatePrivateKey(keyType)
	if err != nil {
		return Certificate{}, err
	}
	pemPrivateKey, err := cert.EncodeKey(certPrivateKey)
	if err != nil {
		return Certificate{}, err
	}

	csr, err := acmez.NewCSR(certPrivateKey, sans)
	if err != nil {
		return Certificate{}, err
	}

	params, err := acmez.OrderParametersFromCSR(c.Account, csr)
	if err != nil {
		return Certificate{}, err
	}
	// Let's Encrypt 只在 shortlived 配置下签发 IP 证书
	if slices.ContainsFunc(sans, func(san string) bool { return net.ParseIP(san) != nil }) {
		params.Profile = "shortlived"
	}

	certs, err := c.zClient.ObtainCertificate(ctx, params)
	if err != nil {
		return Certificate{}, err
	}

	return Certificate{PrivateKey: pemPrivateKey, Certificate: certs[0]}, nil
}

// GetRenewalInfo 获取续签建议
func (c *Client) GetRenewalInfo(ctx context.Context, cert x509.Certificate) (acme.RenewalInfo, error) {
	return c.zClient.GetRenewalInfo(ctx, &cert)
}
