package job

import (
	"context"
	"log/slog"
	"time"

	"github.com/leonelquinteros/gotext"

	"github.com/acepanel/panel/v3/internal/biz"
)

// DailySummary 每日汇总任务
type DailySummary struct {
	log         *slog.Logger
	summaryRepo *biz.DailySummaryUsecase
	t           *gotext.Locale
}

func NewDailySummary(dailySummaryUsecase *biz.DailySummaryUsecase, t *gotext.Locale, log *slog.Logger) Job {
	return Job{
		Spec: "30 1 * * *",
		// 启动后立即补齐停机期间的汇总
		Immediate: true,
		Task: &DailySummary{
			log:         log,
			summaryRepo: dailySummaryUsecase,
			t:           t,
		},
	}
}

func (r *DailySummary) Run(_ context.Context) error {
	if err := r.summaryRepo.Collect(time.Now()); err != nil {
		r.log.Warn(r.t.Get("failed to collect daily summary"), slog.String("type", biz.OperationTypePanel), slog.Uint64("operator_id", 0), slog.Any("err", err))
	}
	return nil
}
