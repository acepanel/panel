package db

import (
	"encoding/json"
	"io"
	"net/http"
	"net/http/httptest"
	"strings"
	"sync"
	"testing"

	"github.com/libtnb/assert/check"
	"github.com/libtnb/assert/must"
)

// fakeElasticsearch 记录请求并返回总数为 12345 的空结果
type fakeElasticsearch struct {
	mu       sync.Mutex
	requests []string
	bodies   []string
}

func (f *fakeElasticsearch) ServeHTTP(w http.ResponseWriter, r *http.Request) {
	body, _ := io.ReadAll(r.Body)
	f.mu.Lock()
	f.requests = append(f.requests, r.Method+" "+r.URL.EscapedPath())
	f.bodies = append(f.bodies, string(body))
	f.mu.Unlock()

	w.Header().Set("Content-Type", "application/json")
	if r.Method == http.MethodPost && strings.HasSuffix(r.URL.Path, "/_doc") {
		w.WriteHeader(http.StatusCreated)
	}
	_, _ = w.Write([]byte(`{"_source":{},"hits":{"total":{"value":12345},"hits":[]}}`))
}

func (f *fakeElasticsearch) last() (string, string) {
	f.mu.Lock()
	defer f.mu.Unlock()
	return f.requests[len(f.requests)-1], f.bodies[len(f.bodies)-1]
}

func TestElasticsearchEscapesPath(t *testing.T) {
	fake := new(fakeElasticsearch)
	server := httptest.NewServer(fake)
	defer server.Close()

	es, err := NewElasticsearch(t.Context(), strings.TrimPrefix(server.URL, "http://"), "", "", TLSDisabled)
	must.NoError(t, err)
	defer es.Close()

	ctx := t.Context()
	id := "a/b?c d#e%f"
	escaped := "/logs/_doc/a%2Fb%3Fc%20d%23e%25f"

	must.NoError(t, es.IndexCreate(ctx, "logs"))
	req, _ := fake.last()
	check.Equal(t, req, "PUT /logs")

	_, err = es.DocumentGet(ctx, "logs", id)
	must.NoError(t, err)
	req, _ = fake.last()
	check.Equal(t, req, "GET "+escaped)

	must.NoError(t, es.DocumentCreate(ctx, "logs", `{}`))
	req, _ = fake.last()
	check.Equal(t, req, "POST /logs/_doc")

	must.NoError(t, es.DocumentUpdate(ctx, "logs", id, `{}`))
	req, _ = fake.last()
	check.Equal(t, req, "PUT "+escaped)

	must.NoError(t, es.DocumentDelete(ctx, "logs", id))
	req, _ = fake.last()
	check.Equal(t, req, "DELETE "+escaped)

	must.NoError(t, es.IndexDelete(ctx, "logs"))
	req, _ = fake.last()
	check.Equal(t, req, "DELETE /logs")
}

func TestElasticsearchSearchTracksTotalHits(t *testing.T) {
	fake := new(fakeElasticsearch)
	server := httptest.NewServer(fake)
	defer server.Close()

	es, err := NewElasticsearch(t.Context(), strings.TrimPrefix(server.URL, "http://"), "", "", TLSDisabled)
	must.NoError(t, err)
	defer es.Close()

	_, total, err := es.Search(t.Context(), "logs", "level:error", 2, 20)
	must.NoError(t, err)
	check.Equal(t, total, int64(12345))

	req, body := fake.last()
	check.Equal(t, req, "POST /logs/_search")
	var sent map[string]any
	must.NoError(t, json.Unmarshal([]byte(body), &sent))
	check.Equal(t, sent["track_total_hits"], any(true))
	check.Equal(t, sent["from"], any(float64(20)))
}
