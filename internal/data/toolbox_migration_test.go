package data

import (
	"crypto/tls"
	"net"
	"net/http"
	"net/http/httptest"
	"os"
	"path/filepath"
	"sync"
	"sync/atomic"
	"testing"

	"github.com/leonelquinteros/gotext"
	"github.com/libtnb/assert/check"
	"github.com/libtnb/assert/must"

	"github.com/acepanel/panel/v3/internal/request"
)

func TestMigrationSourceClientReusesConnectionWithoutCookies(t *testing.T) {
	var (
		mu      sync.Mutex
		paths   []string
		cookies []string
		conns   atomic.Int32
	)
	srv := httptest.NewUnstartedServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		mu.Lock()
		paths = append(paths, r.URL.Path)
		cookies = append(cookies, r.Header.Get("Cookie"))
		mu.Unlock()
		http.SetCookie(w, &http.Cookie{Name: "session", Value: "source", Path: "/", Secure: true, HttpOnly: true, SameSite: http.SameSiteLaxMode})
		if r.URL.Path == "/download" {
			_, _ = w.Write([]byte("archive"))
			return
		}
		_, _ = w.Write([]byte(`{"status":true,"data":{"version":"9.0"}}`))
	}))
	srv.Config.ConnState = func(_ net.Conn, state http.ConnState) {
		if state == http.StateNew {
			conns.Add(1)
		}
	}
	srv.StartTLS()
	t.Cleanup(srv.Close)

	repo := NewMigrationSourceRepo(gotext.NewLocale("", "en"))
	conn := &request.ToolboxMigrationConnection{SourcePanel: "baota", URL: srv.URL + "/entrance", APIKey: "key", SkipVerify: true}
	for range 3 {
		source, err := repo.Probe(t.Context(), conn)
		must.NoError(t, err)
		check.Equal(t, source.Version, "9.0")
	}
	local := filepath.Join(t.TempDir(), "backup.tar.gz")
	must.NoError(t, repo.Download(t.Context(), conn, "/www/backup.tar.gz", local, nil))
	content, err := os.ReadFile(local)
	must.NoError(t, err)
	check.Equal(t, string(content), "archive")

	check.DeepEqual(t, paths, []string{"/system", "/system", "/system", "/download"})
	check.DeepEqual(t, cookies, []string{"", "", "", ""})
	check.Equal(t, conns.Load(), 1)

	conn.SkipVerify = false
	_, err = repo.Probe(t.Context(), conn)
	var certErr *tls.CertificateVerificationError
	check.ErrorAs(t, err, &certErr)
}
