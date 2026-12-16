package acme

import (
	"context"
	"errors"
	"fmt"
	"net"
	"net/http"
	"slices"
	"strings"
	"sync"
	"time"

	"github.com/libdns/alidns"
	"github.com/libdns/cloudflare"
	"github.com/libdns/cloudns"
	"github.com/libdns/gcore"
	"github.com/libdns/huaweicloud"
	"github.com/libdns/libdns"
	"github.com/libdns/namesilo"
	"github.com/libdns/porkbun"
	"github.com/libdns/tencentcloud"
	"github.com/libdns/westcn"
	"github.com/mholt/acmez/v3/acme"
	"golang.org/x/net/publicsuffix"

	pkgos "github.com/acepanel/panel/v3/pkg/os"
)

type DnsType string

const (
	AliYun     DnsType = "aliyun"
	Tencent    DnsType = "tencent"
	Huawei     DnsType = "huawei"
	Westcn     DnsType = "westcn"
	CloudFlare DnsType = "cloudflare"
	Gcore      DnsType = "gcore"
	Porkbun    DnsType = "porkbun"
	NameSilo   DnsType = "namesilo"
	ClouDNS    DnsType = "cloudns"
)

var panelSolverGlobal sync.Mutex

// HTTPChallengeWriter 投放验证配置，返回配置是否变化
type HTTPChallengeWriter interface {
	WriteSiteChallenge(conf, path, token string) (bool, error)
	RemoveSiteChallenge(conf, path, token string) (bool, error)
	WritePanelChallenge(conf string, names []string, tokens map[string]string) (bool, error)
	RemovePanelChallenge(conf string) (bool, error)
	Reload(ctx context.Context) error
}

type DNSParam struct {
	AK         string `form:"ak" json:"ak"`
	SK         string `form:"sk" json:"sk"`
	DnsServer  string `form:"dns_server" json:"dns_server"`
	SkipVerify bool   `form:"skip_verify" json:"skip_verify"`
}

type DNSProvider interface {
	libdns.RecordAppender
	libdns.RecordDeleter
}

// NewDNSProvider 按提供商类型构造 libdns 客户端
func NewDNSProvider(dnsType DnsType, param DNSParam) (DNSProvider, error) {
	var dns DNSProvider

	switch dnsType {
	case AliYun:
		dns = &alidns.Provider{
			AccessKeyID:     param.AK,
			AccessKeySecret: param.SK,
		}
	case Tencent:
		dns = &tencentcloud.Provider{
			SecretId:  param.AK,
			SecretKey: param.SK,
		}
	case Huawei:
		dns = &huaweicloud.Provider{
			AccessKeyId:     param.AK,
			SecretAccessKey: param.SK,
		}
	case Westcn:
		dns = &westcn.Provider{
			Username:    param.SK,
			APIPassword: param.AK,
		}
	case CloudFlare:
		dns = &cloudflare.Provider{
			APIToken: param.AK,
		}
	case Gcore:
		dns = &gcore.Provider{
			APIKey: param.AK,
		}
	case Porkbun:
		dns = &porkbun.Provider{
			APIKey:       param.AK,
			APISecretKey: param.SK,
		}
	case NameSilo:
		dns = &namesilo.Provider{
			APIToken: param.AK,
		}
	case ClouDNS:
		if after, ok := strings.CutPrefix(param.AK, "sub-"); ok {
			dns = &cloudns.Provider{
				SubAuthId:    after,
				AuthPassword: param.SK,
			}
		} else {
			dns = &cloudns.Provider{
				AuthId:       param.AK,
				AuthPassword: param.SK,
			}
		}
	default:
		return nil, fmt.Errorf("unsupported DNS provider: %s", dnsType)
	}

	return dns, nil
}

type panelSolver struct {
	names  []string
	conf   string
	writer HTTPChallengeWriter
	server *http.Server
	// mu 保护 tokens，内置服务器会并发读取
	mu sync.RWMutex
	// tokens 请求路径到 key authorization 的映射
	tokens       map[string]string
	presentCount int
	cleanupCount int
	useBuiltin   bool
}

func (s *panelSolver) Present(ctx context.Context, challenge acme.Challenge) error {
	if s.presentCount == 0 {
		panelSolverGlobal.Lock()
	}

	path := challenge.HTTP01ResourcePath()
	token := challenge.KeyAuthorization

	s.mu.Lock()
	s.tokens[path] = token
	s.mu.Unlock()
	s.names = append(s.names, challenge.Identifier.Value)
	s.presentCount++

	if s.server != nil {
		return nil
	}

	if s.writer == nil || !pkgos.TCPPortInUse(80) { //nolint:contextcheck
		s.useBuiltin = true
		return s.startServer()
	}

	s.useBuiltin = false
	changed, err := s.writer.WritePanelChallenge(s.conf, s.names, s.tokens)
	if err != nil || !changed {
		return err
	}

	return s.writer.Reload(ctx)
}

// CleanUp 在最后一个验证完成后清理
func (s *panelSolver) CleanUp(ctx context.Context, _ acme.Challenge) error {
	s.cleanupCount++

	if s.cleanupCount < s.presentCount {
		return nil
	}

	defer panelSolverGlobal.Unlock()

	// 清理不受取消影响
	ctx = context.WithoutCancel(ctx)

	// 内置服务器启动失败时不动 Web 服务器配置
	if s.useBuiltin {
		if s.server == nil {
			return nil
		}
		shutdownCtx, cancel := context.WithTimeout(ctx, 5*time.Second)
		defer cancel()
		if err := s.server.Shutdown(shutdownCtx); err != nil {
			return fmt.Errorf("failed to shutdown HTTP server: %w", err)
		}
		s.server = nil
		return nil
	}

	changed, err := s.writer.RemovePanelChallenge(s.conf)
	if err != nil || !changed {
		return err
	}

	return s.writer.Reload(ctx)
}

func (s *panelSolver) startServer() error {
	s.server = &http.Server{
		Addr:              ":80",
		ReadHeaderTimeout: 10 * time.Second,
		ReadTimeout:       30 * time.Second,
		WriteTimeout:      30 * time.Second,
		Handler:           http.HandlerFunc(s.serveToken),
	}

	errChan := make(chan error, 1)
	go func() {
		if err := s.server.ListenAndServe(); err != nil && !errors.Is(err, http.ErrServerClosed) {
			errChan <- err
		}
		close(errChan)
	}()

	select {
	case err := <-errChan:
		s.server = nil
		return fmt.Errorf("failed to start HTTP server: %w", err)
	case <-time.After(500 * time.Millisecond):
		return nil
	}
}

func (s *panelSolver) serveToken(w http.ResponseWriter, r *http.Request) {
	s.mu.RLock()
	token, ok := s.tokens[r.URL.Path]
	s.mu.RUnlock()
	if !ok {
		http.NotFound(w, r)
		return
	}
	w.Header().Set("Content-Type", "text/plain")
	_, _ = w.Write([]byte(token))
}

type httpSolver struct {
	// confs 域名到网站 acme 配置文件的映射
	confs map[string]string
	// fallback 未命中 confs 时写入的配置文件
	fallback []string
	writer   HTTPChallengeWriter
}

func (s httpSolver) Present(ctx context.Context, challenge acme.Challenge) error {
	path := challenge.HTTP01ResourcePath()
	token := challenge.KeyAuthorization
	reload := false
	for _, conf := range s.confsFor(challenge.Identifier.Value) {
		changed, err := s.writer.WriteSiteChallenge(conf, path, token)
		if err != nil {
			return err
		}
		reload = reload || changed
	}
	if !reload {
		return nil
	}

	return s.writer.Reload(ctx)
}

// CleanUp 移除网站配置里的验证片段
func (s httpSolver) CleanUp(ctx context.Context, challenge acme.Challenge) error {
	path := challenge.HTTP01ResourcePath()
	token := challenge.KeyAuthorization
	reload := false
	for _, conf := range s.confsFor(challenge.Identifier.Value) {
		changed, err := s.writer.RemoveSiteChallenge(conf, path, token)
		if err != nil {
			return err
		}
		reload = reload || changed
	}
	if !reload {
		return nil
	}

	// 清理不受取消影响
	return s.writer.Reload(context.WithoutCancel(ctx))
}

// confsFor 取域名对应的配置文件列表
func (s httpSolver) confsFor(domain string) []string {
	domain = strings.ToLower(strings.TrimSuffix(domain, "."))
	if conf, ok := s.confs[domain]; ok {
		return []string{conf}
	}
	// 回退匹配泛域名网站
	if _, parent, found := strings.Cut(domain, "."); found {
		if conf, ok := s.confs["*."+parent]; ok {
			return []string{conf}
		}
	}

	return s.fallback
}

type dnsSolver struct {
	mu               sync.Mutex
	dns              DnsType
	param            DNSParam
	records          map[string][]libdns.Record // dnsName → 已写入的记录
	alias            map[string]string          // 域名 → 实际写入的记录名
	progressCallback func(string)
}

func (s *dnsSolver) Present(ctx context.Context, challenge acme.Challenge) error {
	dnsName, zone, err := s.resolveAlias(challenge)
	if err != nil {
		return err
	}
	keyAuth := challenge.DNS01KeyAuthorization()
	provider, err := s.getDNSProvider()
	if err != nil {
		return fmt.Errorf("failed to get DNS provider: %w", err)
	}

	s.report("setting DNS TXT record " + dnsName)

	// 主域与通配符共用 TXT 记录名，只能追加
	rec := libdns.TXT{
		Name: libdns.RelativeName(dnsName+".", zone+"."),
		Text: keyAuth,
	}
	results, err := provider.AppendRecords(ctx, zone+".", []libdns.Record{rec})
	if err != nil {
		return fmt.Errorf("failed to append DNS record %q for %q: %w", dnsName, zone, err)
	}
	if len(results) != 1 {
		return fmt.Errorf("DNS provider returned %d records after appending %q, expected 1", len(results), dnsName)
	}

	s.mu.Lock()
	s.records[dnsName] = append(s.records[dnsName], results[0])
	s.mu.Unlock()

	s.report(fmt.Sprintf("DNS TXT record %s set successfully", dnsName))
	return nil
}

// Wait 等待 TXT 记录传播完成
func (s *dnsSolver) Wait(ctx context.Context, challenge acme.Challenge) error {
	const defaultDNSServer = "8.8.8.8"

	if s.param.SkipVerify {
		s.report("skip DNS verification, waiting 60s for propagation")
		timer := time.NewTimer(60 * time.Second)
		defer timer.Stop()
		select {
		case <-timer.C:
			return nil
		case <-ctx.Done():
			return ctx.Err()
		}
	}

	dnsName, _, err := s.resolveAlias(challenge)
	if err != nil {
		return err
	}
	expected := challenge.DNS01KeyAuthorization()

	dnsServer := s.param.DnsServer
	if dnsServer == "" {
		dnsServer = defaultDNSServer
	}

	resolver := &net.Resolver{
		PreferGo: true,
		Dial: func(ctx context.Context, network, address string) (net.Conn, error) {
			d := net.Dialer{Timeout: 10 * time.Second}
			server := dnsServer
			if _, _, err := net.SplitHostPort(server); err != nil {
				server = net.JoinHostPort(server, "53")
			}
			return d.DialContext(ctx, network, server)
		},
	}

	const maxAttempts = 120
	ticker := time.NewTicker(5 * time.Second)
	defer ticker.Stop()

	s.report(fmt.Sprintf("verifying TXT record %s via DNS server %s", dnsName, dnsServer))

	for i := 1; i <= maxAttempts; i++ {
		txts, err := resolver.LookupTXT(ctx, dnsName)
		if err == nil {
			if slices.Contains(txts, expected) {
				s.report(fmt.Sprintf("DNS TXT record verified (attempt %d)", i))
				return nil
			}
		}

		s.report(fmt.Sprintf("polling DNS record (%d/%d)", i, maxAttempts))

		select {
		case <-ticker.C:
		case <-ctx.Done():
			return ctx.Err()
		}
	}

	return fmt.Errorf("DNS propagation timeout after %d attempts", maxAttempts)
}

func (s *dnsSolver) CleanUp(ctx context.Context, challenge acme.Challenge) error {
	dnsName, zone, err := s.resolveAlias(challenge)
	if err != nil {
		return err
	}
	provider, err := s.getDNSProvider()
	if err != nil {
		return fmt.Errorf("failed to get DNS provider: %w", err)
	}

	ctx, cancel := context.WithTimeout(ctx, 2*time.Minute)
	defer cancel()

	s.report("cleaning up DNS TXT records")

	// 首次 CleanUp 删除同名下的全部记录
	s.mu.Lock()
	records := s.records[dnsName]
	delete(s.records, dnsName)
	s.mu.Unlock()

	if len(records) > 0 {
		_, _ = provider.DeleteRecords(ctx, zone+".", records)
	}
	return nil
}

func (s *dnsSolver) getDNSProvider() (DNSProvider, error) {
	return NewDNSProvider(s.dns, s.param)
}

// resolveAlias 按别名映射解析记录名和 zone
func (s *dnsSolver) resolveAlias(challenge acme.Challenge) (dnsName string, zone string, err error) {
	dnsName = challenge.DNS01TXTRecordName()

	// 通配符域名没有别名时回退到裸域名
	if s.alias != nil {
		domain := challenge.Identifier.Value
		if target, ok := s.alias[domain]; ok {
			dnsName = target
		} else if bare, ok := strings.CutPrefix(domain, "*."); ok {
			if target, ok := s.alias[bare]; ok {
				dnsName = target
			}
		}
	}

	zone, err = publicsuffix.EffectiveTLDPlusOne(dnsName)
	if err != nil {
		err = fmt.Errorf("failed to get the effective TLD+1 for %q: %w", dnsName, err)
	}
	return dnsName, zone, err
}

func (s *dnsSolver) report(msg string) {
	if s.progressCallback != nil {
		s.progressCallback(msg)
	}
}
