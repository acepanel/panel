package job

import (
	"context"
	"log/slog"

	"github.com/leonelquinteros/gotext"

	"github.com/acepanel/panel/v3/internal/biz"
)

// Tamper 防篡改后台任务
type Tamper struct {
	log        *slog.Logger
	tamperRepo *biz.TamperUsecase
	t          *gotext.Locale
	reconciled bool
}

func NewTamper(tamperUsecase *biz.TamperUsecase, t *gotext.Locale, log *slog.Logger) Job {
	return Job{
		Spec: "* * * * *",
		// 启动后立即恢复保护
		Immediate: true,
		Task: &Tamper{
			log:        log,
			tamperRepo: tamperUsecase,
			t:          t,
		},
	}
}

func (r *Tamper) Run(_ context.Context) error {
	// 面板重启后需重新挂载 eBPF 程序，失败时下次重试
	if !r.reconciled {
		if err := r.tamperRepo.Reconcile(); err != nil {
			r.log.Warn(r.t.Get("failed to reconcile tamper protection"), slog.Any("err", err))
		} else {
			r.reconciled = true
		}
	}

	r.tamperRepo.FlushLogs()
	r.tamperRepo.CleanupLogs()
	return nil
}
