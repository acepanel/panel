package service

import (
	"encoding/json"
	"errors"
	"fmt"
	"log/slog"
	"net/http"
	"slices"
	"strconv"
	"strings"
	"time"

	"github.com/leonelquinteros/gotext"
	"github.com/samber/lo"
	"github.com/xuri/excelize/v2"

	"github.com/acepanel/panel/v3/internal/biz"
	"github.com/acepanel/panel/v3/internal/request"
	"github.com/acepanel/panel/v3/pkg/sshlog"
)

type LogService struct {
	t       *gotext.Locale
	log     *slog.Logger
	logRepo *biz.LogUsecase
}

func NewLogService(logUsecase *biz.LogUsecase, t *gotext.Locale, log *slog.Logger) *LogService {
	return &LogService{
		t:       t,
		log:     log,
		logRepo: logUsecase,
	}
}

func (s *LogService) List(w http.ResponseWriter, r *http.Request) {
	req, err := Bind[request.LogList](r)
	if err != nil {
		Error(w, http.StatusUnprocessableEntity, "%v", err)
		return
	}

	if req.Limit == 0 {
		req.Limit = 100
	}

	entries, err := s.logRepo.List(req.Type, req.Limit, req.Date, req.Level, req.Keyword)
	if err != nil {
		Error(w, http.StatusInternalServerError, "%v", err)
		return
	}

	// 查看 app.log 时不记操作日志，避免自我记录
	if req.Type != biz.LogTypeApp {
		s.log.Info(s.t.Get("panel log viewed"), slog.String("type", biz.OperationTypePanel), slog.Uint64("operator_id", biz.OperatorID(r.Context())), slog.String("log_type", req.Type), slog.String("date", req.Date), slog.String("log_level", req.Level), slog.String("keyword", req.Keyword))
	}

	Success(w, entries)
}

// Export 导出当天符合条件的全部日志为 xlsx
func (s *LogService) Export(w http.ResponseWriter, r *http.Request) {
	req, err := Bind[request.LogExport](r)
	if err != nil {
		Error(w, http.StatusUnprocessableEntity, "%v", err)
		return
	}

	if req.Date == "" {
		req.Date = time.Now().Format(time.DateOnly)
	}

	entries, err := s.logRepo.ListAll(req.Type, req.EntryType, req.Date, req.Level, req.Keyword)
	if err != nil {
		Error(w, http.StatusInternalServerError, "%v", err)
		return
	}

	f := excelize.NewFile()
	defer func() { _ = f.Close() }()
	if err = s.writeSheet(f, req.Type, entries); err != nil {
		Error(w, http.StatusInternalServerError, "%v", err)
		return
	}

	s.log.Info(s.t.Get("panel log exported"), slog.String("type", biz.OperationTypePanel), slog.Uint64("operator_id", biz.OperatorID(r.Context())), slog.String("log_type", req.Type), slog.String("date", req.Date), slog.Int("count", len(entries)))
	w.Header().Set("Content-Type", "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet")
	w.Header().Set("Content-Disposition", fmt.Sprintf(`attachment; filename="%s_log_%s.xlsx"`, req.Type, req.Date))
	_ = f.Write(w)
}

// Dates 获取日志日期列表
func (s *LogService) Dates(w http.ResponseWriter, r *http.Request) {
	req, err := Bind[request.LogDates](r)
	if err != nil {
		Error(w, http.StatusUnprocessableEntity, "%v", err)
		return
	}

	dates, err := s.logRepo.ListDates(req.Type)
	if err != nil {
		Error(w, http.StatusInternalServerError, "%v", err)
		return
	}

	Success(w, dates)
}

// Clean 清理指定日期及之前的日志
func (s *LogService) Clean(w http.ResponseWriter, r *http.Request) {
	req, err := Bind[request.LogClean](r)
	if err != nil {
		Error(w, http.StatusUnprocessableEntity, "%v", err)
		return
	}

	if err = s.logRepo.Clean(r.Context(), req.Type, req.Date); err != nil {
		Error(w, http.StatusInternalServerError, "%v", err)
		return
	}

	Success(w, nil)
}

// SSH 获取 SSH 登录日志
func (s *LogService) SSH(w http.ResponseWriter, r *http.Request) {
	limit := 100
	if v := r.URL.Query().Get("limit"); v != "" {
		if n, err := strconv.Atoi(v); err == nil && n > 0 && n <= 1000 {
			limit = n
		}
	}

	logs, err := sshlog.Read(r.Context(), limit)
	if errors.Is(err, sshlog.ErrNotFound) {
		err = errors.New(s.t.Get("SSH log file not found"))
	}
	if err != nil {
		Error(w, http.StatusInternalServerError, "%v", err)
		return
	}

	s.log.Info(s.t.Get("ssh login log viewed"), slog.String("type", biz.OperationTypePanel), slog.Uint64("operator_id", biz.OperatorID(r.Context())), slog.Int("limit", limit))

	Success(w, logs)
}

// writeSheet 将日志写入首个工作表
func (s *LogService) writeSheet(f *excelize.File, logType string, entries []biz.LogEntry) error {
	sw, err := f.NewStreamWriter(f.GetSheetName(0))
	if err != nil {
		return err
	}
	if err = sw.SetColWidth(1, 1, 24); err != nil {
		return err
	}

	// 操作日志的附加字段因操作而异，合并为一列
	var keys []string
	header := []any{"time", "level", "msg", "type", "operator_id", "operator_name", "extra"}
	if logType != biz.LogTypeApp {
		keys = lo.Uniq(lo.FlatMap(entries, func(entry biz.LogEntry, _ int) []string {
			return lo.Keys(entry.Extra)
		}))
		slices.Sort(keys)
		header = append(header[:3], lo.ToAnySlice(keys)...)
	}
	if err = sw.SetRow("A1", header); err != nil {
		return err
	}

	for i, entry := range entries {
		row := []any{entry.Time.Format("2006-01-02 15:04:05.000"), entry.Level, entry.Msg}
		if logType == biz.LogTypeApp {
			row = append(row, entry.Type, entry.OperatorID, entry.OperatorName, s.cellValue(entry.Extra))
		}
		for _, key := range keys {
			row = append(row, s.cellValue(entry.Extra[key]))
		}
		if err = sw.SetRow(fmt.Sprintf("A%d", i+2), row); err != nil {
			return err
		}
	}

	return sw.Flush()
}

// cellValue 将对象和数组转为 JSON 文本
func (s *LogService) cellValue(value any) any {
	switch value.(type) {
	case map[string]any, []any:
		var text strings.Builder
		encoder := json.NewEncoder(&text)
		encoder.SetEscapeHTML(false)
		_ = encoder.Encode(value)
		return strings.TrimSpace(text.String())
	default:
		return value
	}
}
