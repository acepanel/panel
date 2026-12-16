package acme

import (
	"context"
	"net/http"
	"net/http/httptest"
	"strconv"
	"sync"
	"testing"

	"github.com/libtnb/assert/check"
	"github.com/mholt/acmez/v3/acme"
)

// 依赖 -race 检测 tokens 的并发访问
func TestPanelSolverConcurrentTokens(t *testing.T) {
	const prefix = "/.well-known/acme-challenge/"
	// 模拟内置服务器已启动，Present 不再加锁和监听端口
	s := &panelSolver{tokens: make(map[string]string), server: new(http.Server), presentCount: 1}

	var wg sync.WaitGroup
	wg.Go(func() {
		for i := range 1000 {
			_ = s.Present(context.Background(), acme.Challenge{Token: strconv.Itoa(i), KeyAuthorization: "auth"})
		}
	})
	wg.Go(func() {
		for range 1000 {
			s.serveToken(httptest.NewRecorder(), httptest.NewRequest(http.MethodGet, prefix+"0", nil))
		}
	})
	wg.Wait()

	w := httptest.NewRecorder()
	s.serveToken(w, httptest.NewRequest(http.MethodGet, prefix+"999", nil))
	check.Equal(t, w.Code, http.StatusOK)
	check.Equal(t, w.Body.String(), "auth")

	w = httptest.NewRecorder()
	s.serveToken(w, httptest.NewRequest(http.MethodGet, prefix+"missing", nil))
	check.Equal(t, w.Code, http.StatusNotFound)
}
