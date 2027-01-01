package service

import (
	"context"
	"log/slog"
	"net/http"
	"net/http/httptest"
	"testing"
	"time"

	"github.com/go-chi/chi/v5"
	"github.com/leonelquinteros/gotext"
	"github.com/libtnb/assert/check"
	"github.com/libtnb/assert/must"
	"github.com/xuri/excelize/v2"

	"github.com/acepanel/panel/v3/internal/biz"
	mocks "github.com/acepanel/panel/v3/internal/mocks/biz"
)

func exportLog(t *testing.T, query string, entries []biz.LogEntry) (*httptest.ResponseRecorder, [][]string) {
	t.Helper()
	locale := gotext.NewLocale("", "en")
	log := slog.New(slog.DiscardHandler)
	repo := &mocks.LogRepo{
		ListFunc: func(_ string, limit int, _, _, _ string) ([]biz.LogEntry, error) {
			return entries[:min(limit, len(entries))], nil
		},
	}
	svc := NewLogService(biz.NewLogUsecase(locale, log, repo), locale, log)

	r := httptest.NewRequest(http.MethodGet, "/api/log/export?"+query, nil)
	r = r.WithContext(context.WithValue(r.Context(), chi.RouteCtxKey, chi.NewRouteContext()))
	w := httptest.NewRecorder()
	svc.Export(w, r)
	must.Equal(t, w.Code, http.StatusOK)

	f, err := excelize.OpenReader(w.Body)
	must.NoError(t, err)
	t.Cleanup(func() { _ = f.Close() })
	rows, err := f.GetRows(f.GetSheetName(0))
	must.NoError(t, err)

	return w, rows
}

func TestLogExportOperation(t *testing.T) {
	at := time.Date(2026, 12, 31, 8, 30, 0, 0, time.Local)
	w, rows := exportLog(t, "type=app&entry_type=cert&date=2026-12-31&level=&keyword=", []biz.LogEntry{
		{Time: at, Level: "INFO", Msg: "cert uploaded", Type: "cert", OperatorID: 1, OperatorName: "admin", Extra: map[string]any{"name": "a&b"}},
		{Time: at, Level: "INFO", Msg: "website created", Type: "website"},
	})

	check.Equal(t, w.Header().Get("Content-Disposition"), `attachment; filename="app_log_2026-12-31.xlsx"`)
	check.DeepEqual(t, rows, [][]string{
		{"time", "level", "msg", "type", "operator_id", "operator_name", "extra"},
		{"2026-12-31 08:30:00.000", "INFO", "cert uploaded", "cert", "1", "admin", `{"name":"a&b"}`},
	})
}

func TestLogExportHTTP(t *testing.T) {
	entries := make([]biz.LogEntry, 1500)
	for i := range entries {
		entries[i] = biz.LogEntry{Level: "INFO", Msg: "GET /", Extra: map[string]any{"url.path": "/", "http.response.status_code": float64(200)}}
	}
	_, rows := exportLog(t, "type=http", entries)

	must.Len(t, rows, len(entries)+1)
	check.DeepEqual(t, rows[0], []string{"time", "level", "msg", "http.response.status_code", "url.path"})
	check.DeepEqual(t, rows[1500][1:], []string{"INFO", "GET /", "200", "/"})
}
