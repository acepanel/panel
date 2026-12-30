package data

import (
	"context"
	"crypto/tls"
	"errors"
	"fmt"
	"io"
	"net/http"
	"net/url"
	"os"
	"path/filepath"
	"strings"
	"time"

	"github.com/leonelquinteros/gotext"
	"github.com/samber/lo"
	"github.com/spf13/cast"
	"resty.dev/v3"

	"github.com/acepanel/panel/v3/internal/biz"
	"github.com/acepanel/panel/v3/internal/request"
	"github.com/acepanel/panel/v3/pkg/types"
)

// migrationAdapter 来源面板的 API 适配
type migrationAdapter interface {
	Probe(ctx context.Context) (*types.MigrationSource, error)
	Items(ctx context.Context) ([]types.MigrationItem, error)
	Detail(ctx context.Context, item types.MigrationItem) (*types.MigrationDetail, error)
	SetRunning(ctx context.Context, item types.MigrationItem, running bool) error
	Backup(ctx context.Context, detail *types.MigrationDetail) (string, error)
	Download(ctx context.Context, remote, local string, progress types.MigrationProgress) error
}

type migrationSourceRepo struct {
	t        *gotext.Locale
	client   *resty.Client
	insecure *resty.Client // 忽略证书校验
}

func NewMigrationSourceRepo(t *gotext.Locale) biz.MigrationSourceRepo {
	return &migrationSourceRepo{
		t: t,
		// 来源面板的会话 cookie 不能带进后续请求
		client:   resty.New().SetCookieJar(nil),
		insecure: resty.New().SetCookieJar(nil).SetTLSClientConfig(&tls.Config{InsecureSkipVerify: true}), //nolint:gosec
	}
}

func (r *migrationSourceRepo) Probe(
	ctx context.Context,
	conn *request.ToolboxMigrationConnection,
) (*types.MigrationSource, error) {
	adapter, err := r.adapter(conn)
	if err != nil {
		return nil, err
	}
	return adapter.Probe(ctx)
}

func (r *migrationSourceRepo) Items(
	ctx context.Context,
	conn *request.ToolboxMigrationConnection,
) ([]types.MigrationItem, error) {
	adapter, err := r.adapter(conn)
	if err != nil {
		return nil, err
	}
	return adapter.Items(ctx)
}

func (r *migrationSourceRepo) Detail(
	ctx context.Context,
	conn *request.ToolboxMigrationConnection,
	item types.MigrationItem,
) (*types.MigrationDetail, error) {
	adapter, err := r.adapter(conn)
	if err != nil {
		return nil, err
	}
	return adapter.Detail(ctx, item)
}

func (r *migrationSourceRepo) SetRunning(
	ctx context.Context,
	conn *request.ToolboxMigrationConnection,
	item types.MigrationItem,
	running bool,
) error {
	adapter, err := r.adapter(conn)
	if err != nil {
		return err
	}
	return adapter.SetRunning(ctx, item, running)
}

func (r *migrationSourceRepo) Backup(
	ctx context.Context,
	conn *request.ToolboxMigrationConnection,
	detail *types.MigrationDetail,
) (string, error) {
	adapter, err := r.adapter(conn)
	if err != nil {
		return "", err
	}
	return adapter.Backup(ctx, detail)
}

func (r *migrationSourceRepo) Download(
	ctx context.Context,
	conn *request.ToolboxMigrationConnection,
	remote, local string,
	progress types.MigrationProgress,
) error {
	adapter, err := r.adapter(conn)
	if err != nil {
		return err
	}
	return adapter.Download(ctx, remote, local, progress)
}

func (r *migrationSourceRepo) adapter(conn *request.ToolboxMigrationConnection) (migrationAdapter, error) {
	client := lo.Ternary(conn.SkipVerify, r.insecure, r.client)
	switch conn.SourcePanel {
	case "baota":
		return &baotaAdapter{t: r.t, migrationClient: newBaotaClient(conn, client)}, nil
	case "onepanel":
		return &onePanelAdapter{t: r.t, migrationClient: newOnePanelClient(conn, client)}, nil
	default:
		return nil, errors.New(r.t.Get("unsupported source panel: %s", conn.SourcePanel))
	}
}

// migrationClient 来源面板的 HTTP 客户端
type migrationClient struct {
	client *resty.Client
	url    string
	// sign 为每个请求注入认证信息
	sign func(*resty.Request)
	// form 为真时提交表单，为假时提交 JSON
	form bool
	// unwrap 从响应体中取出业务数据
	unwrap func([]byte) (any, error)
	// 文件下载接口的路径与参数名
	downloadPath  string
	downloadParam string
}

// call 调用来源面板 API 并返回业务数据
func (c *migrationClient) call(ctx context.Context, method, path string, body map[string]any) (any, error) {
	return c.callTimeout(ctx, method, path, body, 45*time.Second)
}

// callTimeout 同 call，可指定超时
func (c *migrationClient) callTimeout(
	ctx context.Context,
	method, path string,
	body map[string]any,
	timeout time.Duration,
) (any, error) {
	req := c.client.R().SetContext(ctx).SetTimeout(timeout)
	c.sign(req)
	switch {
	case method == http.MethodGet:
		req.SetQueryParams(cast.ToStringMapString(body))
	case c.form:
		req.SetFormData(cast.ToStringMapString(body))
	case body != nil:
		req.SetBody(body)
	}

	resp, err := req.Execute(method, c.origin()+path)
	if err != nil {
		return nil, err
	}
	if resp.StatusCode() != http.StatusOK {
		return nil, fmt.Errorf("status %d: %s", resp.StatusCode(), strings.TrimSpace(resp.String()))
	}
	return c.unwrap(resp.Bytes())
}

func (c *migrationClient) download(ctx context.Context, remote, local string, progress types.MigrationProgress) error {
	req := c.client.R().SetContext(ctx).SetTimeout(6*time.Hour).SetResponseDoNotParse(true).SetQueryParam(c.downloadParam, remote)
	c.sign(req)
	resp, err := req.Get(c.origin() + c.downloadPath)
	if err != nil {
		return err
	}
	defer func() { _ = resp.Body.Close() }()
	if resp.StatusCode() != http.StatusOK {
		body, _ := io.ReadAll(io.LimitReader(resp.Body, 4096))
		return fmt.Errorf("status %d: %s", resp.StatusCode(), strings.TrimSpace(string(body)))
	}

	if err = os.MkdirAll(filepath.Dir(local), 0755); err != nil {
		return err
	}
	file, err := os.Create(local)
	if err != nil {
		return err
	}
	defer func() { _ = file.Close() }()

	var body io.Reader = resp.Body
	if progress != nil {
		body = &progressReader{reader: resp.Body, total: cast.ToInt64(resp.Header().Get("Content-Length")), progress: progress}
	}
	_, err = io.Copy(file, body)

	return err
}

// origin 去掉地址中的安全入口路径，API 都在根路径下
func (c *migrationClient) origin() string {
	address := strings.TrimRight(c.url, "/")
	parsed, err := url.Parse(address)
	if err != nil || parsed.Host == "" {
		return address
	}

	return parsed.Scheme + "://" + parsed.Host
}

// rows 把列表响应转换为若干行
func (c *migrationClient) rows(value any) []map[string]any {
	values, ok := value.([]any)
	if !ok {
		return nil
	}
	return lo.FilterMap(values, func(value any, _ int) (map[string]any, bool) {
		row := cast.ToStringMap(value)
		return row, len(row) > 0
	})
}

// phpVersion 把 8.3、php-8.3.2 等写法转为 83
func (c *migrationClient) phpVersion(version string) uint {
	digits := strings.Map(func(char rune) rune {
		if char >= '0' && char <= '9' {
			return char
		}
		return -1
	}, version)
	if len(digits) < 2 {
		return 0
	}

	return cast.ToUint(digits[:2])
}

// progressReader 在读取过程中回报累计字节数
type progressReader struct {
	reader      io.Reader
	total       int64
	transferred int64
	progress    types.MigrationProgress
}

func (r *progressReader) Read(p []byte) (int, error) {
	n, err := r.reader.Read(p)
	r.transferred += int64(n)
	r.progress(r.transferred, r.total)

	return n, err
}
