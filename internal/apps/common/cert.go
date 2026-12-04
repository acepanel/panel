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

// Cert 应用对外入口的证书：目录里存了自定义证书就用它，否则跟随面板证书，由各应用内嵌
type Cert struct {
	t     *gotext.Locale
	log   *slog.Logger
	conf  *config.Config
	slug  string
	dir   string
	apply func(ctx context.Context, cert, key string) (bool, error)

	mu sync.Mutex
}

// NewCert dir 是自定义证书的存放目录，随应用卸载一起清掉；apply 把证书用到应用上并返回是否有改动，
// 证书与私钥为空表示关闭 HTTPS，应用未安装或证书已生效时应当什么都不做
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

	// 应用不上的证书不能留在盘上，否则设置里显示的与应用实际用的对不上，失败时用原来的证书再对齐一遍
	oldCert, oldKey, _ := c.custom()
	// 证书已落盘，生效过程不跟随请求取消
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

// SyncCert 让应用用上当前设置对应的证书，面板启动、面板证书变化、打开应用页面和一键登录时调用，结果只记日志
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

// align 把证书对齐到当前设置并返回是否有改动，几个触发点可能同时到，串行执行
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
	// 面板证书可能正写到一半，不成对的证书不能交给应用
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
