package common

import (
	"context"
	"errors"
	"log/slog"
	"net/http"
	"path/filepath"
	"sync"

	"github.com/leonelquinteros/gotext"
	"github.com/libtnb/chix/v2"
	"github.com/samber/lo"

	"github.com/acepanel/panel/v3/internal/app"
	"github.com/acepanel/panel/v3/internal/biz"
	"github.com/acepanel/panel/v3/internal/request"
	"github.com/acepanel/panel/v3/internal/service"
	pkgcert "github.com/acepanel/panel/v3/pkg/cert"
	"github.com/acepanel/panel/v3/pkg/config"
	"github.com/acepanel/panel/v3/pkg/io"
)

const (
	certModePanel  = "panel"
	certModeCustom = "custom"
)

// Cert 管理应用的 HTTPS 证书，未自定义时跟随面板证书
type Cert struct {
	t     *gotext.Locale
	log   *slog.Logger
	conf  *config.Config
	slug  string
	dir   string
	apply func(ctx context.Context, cert, key string) (bool, error)

	mu sync.Mutex
}

// NewCert apply 以空证书表示关闭 HTTPS
func NewCert(
	t *gotext.Locale,
	log *slog.Logger,
	conf *config.Config,
	slug, dir string,
	apply func(ctx context.Context, cert, key string) (bool, error),
) *Cert {
	return &Cert{
		t:     t,
		log:   log,
		conf:  conf,
		slug:  slug,
		dir:   dir,
		apply: apply,
	}
}

func (c *Cert) GetCert(w http.ResponseWriter, r *http.Request) {
	cert, key, custom := c.custom()

	c.log.Info(c.t.Get("app cert viewed"), slog.String("type", biz.OperationTypeApp), slog.Uint64("operator_id", biz.OperatorID(r.Context())), slog.String("app", c.slug))

	service.Success(w, chix.M{
		"mode": lo.Ternary(custom, certModeCustom, certModePanel),
		"cert": cert,
		"key":  key,
	})
}

func (c *Cert) UpdateCert(w http.ResponseWriter, r *http.Request) {
	req, err := service.Bind[request.AppUpdateCert](r)
	if err != nil {
		service.Error(w, http.StatusUnprocessableEntity, "%v", err)
		return
	}
	if req.Mode == certModePanel {
		req.Cert, req.Key = "", ""
	} else if err = c.validate(req.Cert, req.Key); err != nil {
		service.Error(w, http.StatusUnprocessableEntity, "%v", err)
		return
	}

	// 应用失败时回滚到原证书
	oldCert, oldKey, _ := c.custom()
	// 证书落盘后的生效过程不随请求取消
	ctx := context.WithoutCancel(r.Context())
	if err = c.store(req.Cert, req.Key); err == nil {
		_, err = c.align(ctx)
	}
	if err != nil {
		_ = c.store(oldCert, oldKey)
		_, _ = c.align(ctx)
		service.Error(w, http.StatusInternalServerError, "%v", err)
		return
	}

	c.log.Info(c.t.Get("app cert updated"), slog.String("type", biz.OperationTypeApp), slog.Uint64("operator_id", biz.OperatorID(r.Context())), slog.String("app", c.slug), slog.String("mode", req.Mode))

	service.Success(w, nil)
}

// SyncCert 把当前设置的证书同步给应用
func (c *Cert) SyncCert(ctx context.Context) {
	changed, err := c.align(ctx)
	if err != nil {
		c.log.Warn(c.t.Get("failed to sync app cert"), slog.String("type", biz.OperationTypeApp), slog.Uint64("operator_id", 0), slog.String("app", c.slug), slog.Any("err", err))
		return
	}
	if changed {
		c.log.Info(c.t.Get("app cert synced"), slog.String("type", biz.OperationTypeApp), slog.Uint64("operator_id", 0), slog.String("app", c.slug))
	}
}

// align 把证书对齐到当前设置并返回是否有改动
func (c *Cert) align(ctx context.Context) (bool, error) {
	c.mu.Lock()
	defer c.mu.Unlock()

	cert, key, custom := c.custom()
	if !custom && c.conf.HTTP.IsHTTPS() {
		var err error
		if cert, err = io.Read(filepath.Join(app.Root, "panel/storage/cert.pem")); err != nil {
			return false, err
		}
		if key, err = io.Read(filepath.Join(app.Root, "panel/storage/cert.key")); err != nil {
			return false, err
		}
	}
	// 面板证书可能尚未写完，需校验配对
	if cert != "" || key != "" {
		if err := c.validate(cert, key); err != nil {
			return false, err
		}
	}

	return c.apply(ctx, cert, key)
}

// custom 读取自定义证书，没有时第三个返回值为 false
func (c *Cert) custom() (string, string, bool) {
	cert, certErr := io.Read(filepath.Join(c.dir, "custom.pem"))
	key, keyErr := io.Read(filepath.Join(c.dir, "custom.key"))
	if certErr != nil || keyErr != nil {
		return "", "", false
	}

	return cert, key, true
}

// store 保存自定义证书，证书为空表示改回跟随面板证书
func (c *Cert) store(cert, key string) error {
	certPath, keyPath := filepath.Join(c.dir, "custom.pem"), filepath.Join(c.dir, "custom.key")
	if cert == "" {
		return errors.Join(io.Remove(certPath), io.Remove(keyPath))
	}

	return errors.Join(io.Write(certPath, cert, 0600), io.Write(keyPath, key, 0600))
}

func (c *Cert) validate(cert, key string) error {
	parsedCert, err := pkgcert.ParseCert([]byte(cert))
	if err != nil {
		return errors.New(c.t.Get("failed to parse certificate: %v", err))
	}
	parsedKey, err := pkgcert.ParseKey([]byte(key))
	if err != nil {
		return errors.New(c.t.Get("failed to parse private key: %v", err))
	}
	if !pkgcert.Match(parsedCert, parsedKey) {
		return errors.New(c.t.Get("the private key does not match the certificate"))
	}

	return nil
}
