package common

import (
	"bytes"
	"context"
	"encoding/json"
	"errors"
	"log/slog"
	"net/http"
	"net/http/httptest"
	"os"
	"path/filepath"
	"strings"
	"testing"

	"github.com/go-chi/chi/v5"
	"github.com/leonelquinteros/gotext"
	"github.com/libtnb/assert/check"
	"github.com/libtnb/assert/must"

	"github.com/acepanel/panel/v3/internal/app"
	pkgcert "github.com/acepanel/panel/v3/pkg/cert"
	"github.com/acepanel/panel/v3/pkg/config"
)

// certFixture 面板根目录指向临时目录，applied 记录最近一次交给应用的证书
type certFixture struct {
	cert      *Cert
	dir       string
	applied   [2]string
	applyErr  error
	absent    bool
	logs      bytes.Buffer
	panelCert string
	panelKey  string
}

func newCertFixture(t *testing.T, tls string) *certFixture {
	t.Helper()
	root := app.Root
	app.Root = t.TempDir()
	t.Cleanup(func() { app.Root = root })

	panelCert, panelKey, err := pkgcert.GenerateSelfSigned([]string{"panel.test"})
	must.NoError(t, err)
	must.NoError(t, os.MkdirAll(filepath.Join(app.Root, "panel/storage"), 0700))
	must.NoError(t, os.WriteFile(filepath.Join(app.Root, "panel/storage/cert.pem"), panelCert, 0600))
	must.NoError(t, os.WriteFile(filepath.Join(app.Root, "panel/storage/cert.key"), panelKey, 0600))

	conf := &config.Config{}
	conf.HTTP.TLS = tls
	f := &certFixture{dir: t.TempDir(), panelCert: string(panelCert), panelKey: string(panelKey)}
	f.cert = NewCert(gotext.NewLocale("", "en"), slog.New(slog.NewTextHandler(&f.logs, nil)), conf, "test", f.dir, func() bool { return !f.absent }, func(_ context.Context, cert, key string) (bool, error) {
		if f.applyErr != nil {
			return false, f.applyErr
		}
		f.applied = [2]string{cert, key}
		return true, nil
	})

	return f
}

func (f *certFixture) update(t *testing.T, body any) *httptest.ResponseRecorder {
	t.Helper()
	raw, err := json.Marshal(body)
	must.NoError(t, err)
	// 请求绑定依赖 chi 的路由上下文
	router := chi.NewRouter()
	router.Post("/cert", f.cert.Update)
	req := httptest.NewRequest(http.MethodPost, "/cert", strings.NewReader(string(raw)))
	req.Header.Set("Content-Type", "application/json")
	rec := httptest.NewRecorder()
	router.ServeHTTP(rec, req)

	return rec
}

func TestCertAlign(t *testing.T) {
	t.Run("跟随面板证书", func(t *testing.T) {
		f := newCertFixture(t, "acme")
		_, err := f.cert.align(t.Context())
		must.NoError(t, err)
		check.Equal(t, f.applied, [2]string{f.panelCert, f.panelKey})
	})

	t.Run("面板没开 HTTPS 时不启用", func(t *testing.T) {
		f := newCertFixture(t, "off")
		f.applied = [2]string{"stale", "stale"}
		_, err := f.cert.align(t.Context())
		must.NoError(t, err)
		check.Equal(t, f.applied, [2]string{"", ""})
	})

	t.Run("应用没装时不动", func(t *testing.T) {
		f := newCertFixture(t, "acme")
		f.absent = true
		changed, err := f.cert.align(t.Context())
		must.NoError(t, err)
		check.False(t, changed)
		check.Equal(t, f.applied, [2]string{"", ""})
	})

	t.Run("面板证书写到一半时等下一轮", func(t *testing.T) {
		f := newCertFixture(t, "acme")
		_, otherKey, err := pkgcert.GenerateSelfSigned([]string{"panel.test"})
		must.NoError(t, err)
		must.NoError(t, os.WriteFile(filepath.Join(app.Root, "panel/storage/cert.key"), otherKey, 0600))
		_, err = f.cert.align(t.Context())
		check.Error(t, err)
		check.Equal(t, f.applied, [2]string{"", ""})
	})
}

func TestCertSync(t *testing.T) {
	f := newCertFixture(t, "acme")
	run := func() string {
		f.logs.Reset()
		f.cert.Sync(t.Context())
		return f.logs.String()
	}

	// 有改动记一条
	check.Equal(t, strings.Count(run(), "app cert synced"), 1)

	// 同一个原因每次触发都会再失败，只记第一次；原因变了或恢复后再失败要重新记
	f.applyErr = errors.New("config test failed")
	check.Equal(t, strings.Count(run(), "failed to sync app cert"), 1)
	check.Equal(t, run(), "")
	f.applyErr = errors.New("permission denied")
	check.Equal(t, strings.Count(run(), "failed to sync app cert"), 1)
	f.applyErr = nil
	check.Equal(t, strings.Count(run(), "failed to sync app cert"), 0)
	f.applyErr = errors.New("permission denied")
	check.Equal(t, strings.Count(run(), "failed to sync app cert"), 1)
}

func TestCertUpdate(t *testing.T) {
	customCert, customKey, err := pkgcert.GenerateSelfSigned([]string{"custom.test"})
	must.NoError(t, err)
	custom := map[string]string{"mode": "custom", "cert": string(customCert), "key": string(customKey)}

	t.Run("自定义证书不受面板是否开 HTTPS 影响", func(t *testing.T) {
		f := newCertFixture(t, "off")
		check.Equal(t, f.update(t, custom).Code, http.StatusOK)
		check.Equal(t, f.applied, [2]string{string(customCert), string(customKey)})

		// 改回跟随后自定义证书不留在盘上
		check.Equal(t, f.update(t, map[string]string{"mode": "panel"}).Code, http.StatusOK)
		check.Equal(t, f.applied, [2]string{"", ""})
		_, err := os.Stat(filepath.Join(f.dir, "custom.key"))
		check.True(t, os.IsNotExist(err))
	})

	t.Run("证书与私钥不成对时拒绝", func(t *testing.T) {
		f := newCertFixture(t, "acme")
		rec := f.update(t, map[string]string{"mode": "custom", "cert": string(customCert), "key": f.panelKey})
		check.Equal(t, rec.Code, http.StatusUnprocessableEntity)
		_, _, saved := f.cert.custom()
		check.False(t, saved)
	})

	t.Run("应用不上时还原成之前的设置", func(t *testing.T) {
		f := newCertFixture(t, "acme")
		f.applyErr = errors.New("config test failed")
		check.Equal(t, f.update(t, custom).Code, http.StatusInternalServerError)
		_, _, saved := f.cert.custom()
		check.False(t, saved)
	})
}
