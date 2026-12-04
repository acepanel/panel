package job

import (
	"context"
	"log/slog"

	"github.com/leonelquinteros/gotext"

	"github.com/acepanel/panel/v3/internal/biz"
	"github.com/acepanel/panel/v3/pkg/apploader"
	"github.com/acepanel/panel/v3/pkg/types"
)

// certSyncer 由带网页入口的应用实现，让入口的证书跟上设置并返回是否有改动
type certSyncer interface {
	SyncCert(ctx context.Context) (bool, error)
}

// AppCert 让应用入口的证书跟上设置：新装的应用、面板证书续签、换 Web 服务器之后都靠它对齐
type AppCert struct {
	log    *slog.Logger
	loader *apploader.Loader
	t      *gotext.Locale
	failed map[string]string
}

// NewAppCert 构造应用证书对齐任务
func NewAppCert(loader *apploader.Loader, t *gotext.Locale, log *slog.Logger) Job {
	return Job{
		Spec:      "* * * * *",
		Immediate: true,
		Task: &AppCert{
			log:    log,
			loader: loader,
			t:      t,
			failed: make(map[string]string),
		},
	}
}

func (r *AppCert) Run(ctx context.Context) error {
	r.loader.Each(func(slug string, app types.App) {
		syncer, ok := app.(certSyncer)
		if !ok {
			return
		}

		changed, err := syncer.SyncCert(ctx)
		if changed {
			r.log.Info(r.t.Get("app cert synced"), slog.String("type", biz.OperationTypeApp), slog.Uint64("operator_id", 0), slog.String("app", slug))
		}
		// 对不齐的原因没解决前每分钟都会再失败一次，同一个错误只记一条
		reason := ""
		if err != nil {
			reason = err.Error()
		}
		if reason != "" && reason != r.failed[slug] {
			r.log.Warn(r.t.Get("failed to sync app cert"), slog.String("type", biz.OperationTypeApp), slog.Uint64("operator_id", 0), slog.String("app", slug), slog.Any("err", err))
		}
		r.failed[slug] = reason
	})

	return nil
}
