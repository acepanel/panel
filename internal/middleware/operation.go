package middleware

import (
	"net/http"
	"slices"
	"strings"
	"time"

	"github.com/acepanel/panel/v3/internal/biz"
)

// nonOperations 页面自动发起、只读或批量上传的写请求
var nonOperations = []string{
	"/api/file/exist",
	"/api/file/upload",
	"/api/home/current",
	"/api/tamper/check_paths",
	"/api/task/query",
	"/api/toolbox_disk/partitions",
	"/api/toolbox_migration/precheck",
}

// operation 将用户在页面上的操作计入每日汇总
func operation(summary *biz.DailySummaryUsecase) func(next http.Handler) http.Handler {
	return func(next http.Handler) http.Handler {
		return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
			// 带 Authorization 的是 API 令牌请求
			if r.Method != http.MethodGet && r.Header.Get("Authorization") == "" && biz.OperatorID(r.Context()) != 0 &&
				!slices.Contains(nonOperations, r.URL.Path) && !strings.HasPrefix(r.URL.Path, "/api/file/chunk/") {
				summary.Count(biz.DailyMetricOperation, "", 1)
				summary.NightActive(time.Now())
			}

			next.ServeHTTP(w, r)
		})
	}
}
