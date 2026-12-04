package job

import (
	"bytes"
	"context"
	"errors"
	"log/slog"
	"strings"
	"testing"

	"github.com/go-chi/chi/v5"
	"github.com/leonelquinteros/gotext"
	"github.com/libtnb/assert/check"
	"github.com/libtnb/assert/must"

	"github.com/acepanel/panel/v3/pkg/apploader"
)

// certApp 带网页入口的应用替身
type certApp struct {
	changed bool
	err     error
}

func (a *certApp) Route(chi.Router)              {}
func (a *certApp) Status(context.Context) string { return "" }
func (a *certApp) SyncCert(context.Context) (bool, error) {
	return a.changed, a.err
}

func TestAppCert(t *testing.T) {
	loader := new(apploader.Loader)
	app := &certApp{}
	loader.Add(app)

	var logs bytes.Buffer
	task := &AppCert{
		log:    slog.New(slog.NewTextHandler(&logs, nil)),
		loader: loader,
		t:      gotext.NewLocale("", "en"),
		failed: make(map[string]string),
	}
	run := func() string {
		logs.Reset()
		must.NoError(t, task.Run(t.Context()))
		return logs.String()
	}

	// 已对齐时不留痕迹，有改动才记一条
	check.Equal(t, run(), "")
	app.changed = true
	check.Equal(t, strings.Count(run(), "app cert synced"), 1)
	app.changed = false

	// 同一个原因每分钟都会再失败，只记第一次；原因变了或恢复后再失败要重新记
	app.err = errors.New("config test failed")
	check.Equal(t, strings.Count(run(), "failed to sync app cert"), 1)
	check.Equal(t, run(), "")
	app.err = errors.New("permission denied")
	check.Equal(t, strings.Count(run(), "failed to sync app cert"), 1)
	app.err = nil
	check.Equal(t, run(), "")
	app.err = errors.New("permission denied")
	check.Equal(t, strings.Count(run(), "failed to sync app cert"), 1)
}
