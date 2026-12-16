package job

import (
	"context"
	"log/slog"
	"time"

	"github.com/leonelquinteros/gotext"

	"github.com/acepanel/panel/v3/internal/biz"
)

// FirewallFilter 下发过滤表并更新 IP 订阅
type FirewallFilter struct {
	log          *slog.Logger
	filter       *biz.FirewallFilterUsecase
	subscription *biz.FirewallSubscriptionUsecase
	t            *gotext.Locale
	syncedAt     time.Time
	syncErr      string // 上次下发失败的原因
}

func NewFirewallFilter(
	filterUsecase *biz.FirewallFilterUsecase,
	subscriptionUsecase *biz.FirewallSubscriptionUsecase,
	t *gotext.Locale,
	log *slog.Logger,
) Job {
	return Job{
		Spec: "* * * * *",
		// 过滤表不持久化，启动时需立即下发
		Immediate: true,
		Task: &FirewallFilter{
			log:          log,
			filter:       filterUsecase,
			subscription: subscriptionUsecase,
			t:            t,
		},
	}
}

func (r *FirewallFilter) Run(ctx context.Context) error {
	// syncInterval 定期下发以同步面板外的变更
	const syncInterval = 5 * time.Minute

	// 先按缓存下发，规则恢复不等待列表源响应
	if time.Since(r.syncedAt) >= syncInterval {
		r.sync(ctx)
	}
	if r.subscription.RefreshDue(ctx) {
		r.sync(ctx)
	}

	return nil
}

// sync 下发过滤表，相同错误只记一次日志
func (r *FirewallFilter) sync(ctx context.Context) {
	r.syncedAt = time.Now()

	var syncErr string
	err := r.filter.Sync(ctx)
	if err != nil {
		syncErr = err.Error()
	}
	if err != nil && syncErr != r.syncErr {
		r.log.Warn(r.t.Get("failed to apply firewall filter rules"), slog.String("type", biz.OperationTypeFirewall), slog.Uint64("operator_id", 0), slog.Any("err", err))
	}
	r.syncErr = syncErr
}
