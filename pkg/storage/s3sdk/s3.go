package s3sdk

import (
	"bytes"
	"context"
	"encoding/xml"
	"errors"
	"fmt"
	"io"
	"net"
	"net/http"
	"net/url"
	"strings"
	"sync"
	"time"
)

const (
	// minPartSize S3 规定的最小分片大小，最后一片除外
	minPartSize     = 5 * 1024 * 1024
	defaultPartSize = 5 * 1024 * 1024
	// maxParts S3 规定的单次上传最大分片数
	maxParts = 10000
	// maxBuffered 分片缓冲的内存上限，超出时降低并发
	maxBuffered = 128 * 1024 * 1024

	defaultMaxRetries = 3
)

// defaultClient 不设整体超时，大文件上传耗时不定
var defaultClient = &http.Client{
	Transport: &http.Transport{
		Proxy:                 http.ProxyFromEnvironment,
		DialContext:           (&net.Dialer{Timeout: 30 * time.Second, KeepAlive: 30 * time.Second}).DialContext,
		ForceAttemptHTTP2:     true,
		MaxIdleConns:          100,
		IdleConnTimeout:       90 * time.Second,
		TLSHandshakeTimeout:   10 * time.Second,
		ExpectContinueTimeout: time.Second,
		ResponseHeaderTimeout: time.Minute,
	},
}

// S3 绑定单个 bucket 的客户端
type S3 struct {
	region    string
	accessKey string
	secretKey string
	base      string // 已按寻址风格处理

	partSize    int64
	concurrency int
	maxRetries  int
	client      *http.Client

	mu       sync.Mutex
	keyDate  string // UTC yyyymmdd
	keyCache []byte
}

func New(cfg Config) *S3 {
	partSize := cfg.PartSize
	if partSize < minPartSize {
		partSize = defaultPartSize
	}
	concurrency := cfg.Concurrency
	if concurrency <= 0 {
		concurrency = 1
	}
	maxRetries := cfg.MaxRetries
	if maxRetries <= 0 {
		maxRetries = defaultMaxRetries
	}
	return &S3{
		region:      cfg.Region,
		accessKey:   cfg.AccessKey,
		secretKey:   cfg.SecretKey,
		base:        computeBase(cfg),
		partSize:    partSize,
		concurrency: concurrency,
		maxRetries:  maxRetries,
		client:      cfg.Client,
	}
}

// do 签名执行请求并重试，返回的响应体已读尽关闭
func (c *S3) do(ctx context.Context, req *http.Request, wantStatus int) ([]byte, *http.Response, error) {
	for attempt := 0; ; attempt++ {
		if attempt > 0 {
			// 用 GetBody 重放请求体
			if req.GetBody != nil {
				body, err := req.GetBody()
				if err != nil {
					return nil, nil, err
				}
				req.Body = body
			}
			select {
			case <-ctx.Done():
				return nil, nil, ctx.Err()
			case <-time.After(backoff(attempt)):
			}
		}

		body, res, err := c.doOnce(req, wantStatus)
		if err == nil || attempt >= c.maxRetries || !isRetryable(err) {
			return body, res, err
		}
	}
}

func (c *S3) doOnce(req *http.Request, wantStatus int) ([]byte, *http.Response, error) {
	c.signRequest(req)

	res, err := c.httpClient().Do(req)
	if err != nil {
		return nil, nil, err
	}
	defer func() {
		_, _ = io.Copy(io.Discard, res.Body)
		_ = res.Body.Close()
	}()

	body, err := io.ReadAll(res.Body)
	if err != nil {
		return nil, res, err
	}
	if res.StatusCode != wantStatus {
		return body, res, &apiError{status: res.StatusCode, statusText: res.Status, body: body}
	}
	return body, res, nil
}

func (c *S3) httpClient() *http.Client {
	if c.client == nil {
		return defaultClient
	}
	return c.client
}

func (c *S3) objectURL(key string) string {
	return c.base + "/" + uriEncode(key, false)
}

type Config struct {
	Region    string
	Bucket    string
	AccessKey string
	SecretKey string

	Endpoint  string // 不含 bucket，可省略协议
	Scheme    string // Endpoint 不含协议时使用，默认 https
	PathStyle bool   // false 为 virtual-hosted

	PartSize    int64 // 默认且最小 5MB
	Concurrency int   // 默认 1
	MaxRetries  int   // 单分片重试次数，默认 3

	Client *http.Client
}

// apiError 状态码不符预期的 S3 响应
type apiError struct {
	status     int
	statusText string
	body       []byte
}

func (e *apiError) Error() string {
	var x struct {
		Code    string `xml:"Code"`
		Message string `xml:"Message"`
	}
	if xml.Unmarshal(e.body, &x) == nil && x.Code != "" {
		return fmt.Sprintf("s3: %s: %s", x.Code, x.Message)
	}
	if trimmed := bytes.TrimSpace(e.body); len(trimmed) > 0 {
		return fmt.Sprintf("s3: unexpected status %s: %s", e.statusText, trimmed)
	}
	return "s3: unexpected status " + e.statusText
}

// computeBase 按寻址风格与端点计算基础 URL
func computeBase(cfg Config) string {
	scheme := cfg.Scheme
	if scheme == "" {
		scheme = "https"
	}

	if cfg.Endpoint != "" {
		ep := cfg.Endpoint
		if !strings.Contains(ep, "://") {
			ep = scheme + "://" + ep
		}
		ep = strings.TrimRight(ep, "/")

		if cfg.PathStyle {
			return ep + "/" + cfg.Bucket
		}
		if u, err := url.Parse(ep); err == nil {
			u.Host = cfg.Bucket + "." + u.Host
			return strings.TrimRight(u.String(), "/")
		}
		return ep
	}

	if cfg.PathStyle {
		return fmt.Sprintf("https://s3.%s.amazonaws.com/%s", cfg.Region, cfg.Bucket)
	}
	return fmt.Sprintf("https://%s.s3.%s.amazonaws.com", cfg.Bucket, cfg.Region)
}

// backoff 返回第 attempt 次重试前的指数退避时长
func backoff(attempt int) time.Duration {
	if d := time.Duration(1<<(attempt-1)) * 100 * time.Millisecond; d < 5*time.Second {
		return d
	}
	return 5 * time.Second
}

// isRetryable 5xx 和网络错误可重试
func isRetryable(err error) bool {
	if ae, ok := errors.AsType[*apiError](err); ok {
		return ae.status >= 500
	}
	var ne net.Error
	return errors.As(err, &ne)
}
