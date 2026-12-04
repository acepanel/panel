package bootstrap

import (
	"log/slog"

	"github.com/leonelquinteros/gotext"
	"gorm.io/gorm"

	"github.com/acepanel/panel/v3/internal/biz"
	"github.com/acepanel/panel/v3/internal/taskqueue"
	"github.com/acepanel/panel/v3/pkg/apploader"
	"github.com/acepanel/panel/v3/pkg/types"
)

// NewRunner 创建任务运行器，装应用、换 Web 服务器都是后台任务，跑完后让应用的入口证书对齐一次
func NewRunner(notifyUsecase *biz.NotifyUsecase, db *gorm.DB, t *gotext.Locale, log *slog.Logger) types.TaskRunner {
	return taskqueue.NewRunner(db, log, notifyUsecase, t, apploader.SyncCerts)
}
