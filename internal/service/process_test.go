package service

import (
	"context"
	"encoding/json"
	"fmt"
	"log/slog"
	"net/http"
	"net/http/httptest"
	"os/exec"
	"testing"

	"github.com/go-chi/chi/v5"
	"github.com/leonelquinteros/gotext"
	"github.com/libtnb/assert/check"
	"github.com/libtnb/assert/must"
	"github.com/libtnb/validator"
	"github.com/samber/lo"

	"github.com/acepanel/panel/v3/internal/rule"
	"github.com/acepanel/panel/v3/pkg/types"
)

func TestSortProcesses(t *testing.T) {
	data := []types.ProcessData{{PID: 3}, {PID: 1, CPU: 5}, {PID: 4}, {PID: 2}}
	pids := func() []int32 {
		return lo.Map(data, func(p types.ProcessData, _ int) int32 { return p.PID })
	}
	s := &ProcessService{}

	s.sortProcesses(data, "cpu", "desc")
	check.DeepEqual(t, pids(), []int32{1, 4, 3, 2})

	s.sortProcesses(data, "cpu", "asc")
	check.DeepEqual(t, pids(), []int32{2, 3, 4, 1})

	s.sortProcesses(data, "pid", "desc")
	check.DeepEqual(t, pids(), []int32{4, 3, 2, 1})
}

func TestProcessListStatus(t *testing.T) {
	locale := gotext.NewLocale("", "en")
	prev := defaultValidator
	SetValidator(validator.MustNew(validator.WithStrictRequired(), validator.WithRules(rule.Rules(locale)...)))
	t.Cleanup(func() { SetValidator(prev) })
	svc := &ProcessService{t: locale, log: slog.New(slog.DiscardHandler)}

	cmd := exec.Command("sleep", "60")
	must.NoError(t, cmd.Start())
	t.Cleanup(func() {
		_ = cmd.Process.Kill()
		_ = cmd.Wait()
	})
	pid := cmd.Process.Pid

	listed := func(status string) bool {
		w := httptest.NewRecorder()
		r := httptest.NewRequest(http.MethodGet, fmt.Sprintf("/?page=1&limit=10000&keyword=%d&status=%s", pid, status), nil)
		svc.List(w, r.WithContext(context.WithValue(r.Context(), chi.RouteCtxKey, chi.NewRouteContext())))
		must.Equal(t, w.Code, http.StatusOK)
		var body struct {
			Data struct {
				Items []types.ProcessData `json:"items"`
			} `json:"data"`
		}
		must.NoError(t, json.Unmarshal(w.Body.Bytes(), &body))
		return lo.ContainsBy(body.Data.Items, func(p types.ProcessData) bool { return int(p.PID) == pid })
	}
	check.Eventually(t, func() bool { return listed("S") })
	check.False(t, listed("Z"))
}
