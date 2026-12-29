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
)

type certFixture struct {
	cert      *Cert
	dir       string
	applied   [2]string
	applyErr  error
	logs      bytes.Buffer
	panelCert string
	panelKey  string
}

func newCertFixture(t *testing.T) *certFixture {
	t.Helper()
	root := app.Root
	app.Root = t.TempDir()
	t.Cleanup(func() { app.Root = root })

	panelCert, panelKey, err := pkgcert.GenerateSelfSigned([]string{"panel.test"})
	must.NoError(t, err)
	must.NoError(t, os.MkdirAll(filepath.Join(app.Root, "panel/storage"), 0700))
	must.NoError(t, os.WriteFile(filepath.Join(app.Root, "panel/storage/cert.pem"), panelCert, 0600))
	must.NoError(t, os.WriteFile(filepath.Join(app.Root, "panel/storage/cert.key"), panelKey, 0600))

	f := &certFixture{dir: t.TempDir(), panelCert: string(panelCert), panelKey: string(panelKey)}
	f.cert = NewCert(gotext.NewLocale("", "en"), slog.New(slog.NewTextHandler(&f.logs, nil)), "test", f.dir, func(_ context.Context, cert, key string) (bool, error) {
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
	router.Post("/cert", f.cert.UpdateCert)
	req := httptest.NewRequest(http.MethodPost, "/cert", strings.NewReader(string(raw)))
	req.Header.Set("Content-Type", "application/json")
	rec := httptest.NewRecorder()
	router.ServeHTTP(rec, req)

	return rec
}

func TestCertAlign(t *testing.T) {
	t.Run("跟随面板证书", func(t *testing.T) {
		f := newCertFixture(t)
		_, err := f.cert.align(t.Context())
		must.NoError(t, err)
		check.Equal(t, f.applied, [2]string{f.panelCert, f.panelKey})
	})

	t.Run("面板证书为空时保留已应用的证书", func(t *testing.T) {
		f := newCertFixture(t)
		_, err := f.cert.align(t.Context())
		must.NoError(t, err)
		must.NoError(t, os.Truncate(filepath.Join(app.Root, "panel/storage/cert.pem"), 0))
		must.NoError(t, os.Truncate(filepath.Join(app.Root, "panel/storage/cert.key"), 0))
		_, err = f.cert.align(t.Context())
		check.Error(t, err)
		check.Equal(t, f.applied, [2]string{f.panelCert, f.panelKey})
	})

	t.Run("面板证书写到一半时等下一轮", func(t *testing.T) {
		f := newCertFixture(t)
		_, err := f.cert.align(t.Context())
		must.NoError(t, err)
		_, otherKey, err := pkgcert.GenerateSelfSigned([]string{"panel.test"})
		must.NoError(t, err)
		must.NoError(t, os.WriteFile(filepath.Join(app.Root, "panel/storage/cert.key"), otherKey, 0600))
		_, err = f.cert.align(t.Context())
		check.Error(t, err)
		check.Equal(t, f.applied, [2]string{f.panelCert, f.panelKey})
	})
}

func TestCertSync(t *testing.T) {
	f := newCertFixture(t)
	run := func() string {
		f.logs.Reset()
		f.cert.SyncCert(t.Context())
		return f.logs.String()
	}

	check.Equal(t, strings.Count(run(), "app cert synced"), 1)
	f.applyErr = errors.New("config test failed")
	logs := run()
	check.Equal(t, strings.Count(logs, "failed to sync app cert"), 1)
	check.Equal(t, strings.Count(logs, "app cert synced"), 0)
}

func TestCertUpdate(t *testing.T) {
	customCert, customKey, err := pkgcert.GenerateSelfSigned([]string{"custom.test"})
	must.NoError(t, err)
	custom := map[string]string{"mode": "custom", "cert": string(customCert), "key": string(customKey)}

	t.Run("自定义证书可切回面板证书", func(t *testing.T) {
		f := newCertFixture(t)
		check.Equal(t, f.update(t, custom).Code, http.StatusOK)
		check.Equal(t, f.applied, [2]string{string(customCert), string(customKey)})

		check.Equal(t, f.update(t, map[string]string{"mode": "panel"}).Code, http.StatusOK)
		check.Equal(t, f.applied, [2]string{f.panelCert, f.panelKey})
		_, err := os.Stat(filepath.Join(f.dir, "custom.key"))
		check.True(t, os.IsNotExist(err))
	})

	t.Run("证书与私钥不成对时拒绝", func(t *testing.T) {
		f := newCertFixture(t)
		rec := f.update(t, map[string]string{"mode": "custom", "cert": string(customCert), "key": f.panelKey})
		check.Equal(t, rec.Code, http.StatusUnprocessableEntity)
		_, _, saved := f.cert.custom()
		check.False(t, saved)
	})

	t.Run("应用不上时还原成之前的设置", func(t *testing.T) {
		f := newCertFixture(t)
		f.applyErr = errors.New("config test failed")
		check.Equal(t, f.update(t, custom).Code, http.StatusInternalServerError)
		_, _, saved := f.cert.custom()
		check.False(t, saved)
	})
}
