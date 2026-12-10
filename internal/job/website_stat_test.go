package job

import (
	"log/slog"
	"testing"

	"github.com/leonelquinteros/gotext"
	"github.com/libtnb/assert/must"

	"github.com/acepanel/panel/v3/internal/biz"
	mocks "github.com/acepanel/panel/v3/internal/mocks/biz"
	"github.com/acepanel/panel/v3/pkg/websitestat"
)

// 命令行删站清不到面板进程的聚合器，落库前要按现有网站丢掉已删站点的数据
func TestWebsiteStatPruneDeleted(t *testing.T) {
	aggregator := websitestat.NewAggregator()
	aggregator.Record(&websitestat.LogEntry{Site: "kept", URI: "/", Status: 200})
	aggregator.Record(&websitestat.LogEntry{Site: "deleted", URI: "/", Status: 200})
	websiteRepo := &mocks.WebsiteRepo{
		AllFunc: func() ([]*biz.Website, error) { return []*biz.Website{{Name: "kept"}}, nil },
	}
	locale := gotext.NewLocale("", "en")
	log := slog.New(slog.DiscardHandler)
	task := &WebsiteStat{
		website:    biz.NewWebsiteUsecase(nil, nil, nil, nil, nil, nil, locale, log, nil, websiteRepo),
		aggregator: aggregator,
	}

	task.pruneDeleted()

	stats := aggregator.SiteStats()
	must.MapContainsKey(t, stats, "kept")
	must.MapNotContainsKey(t, stats, "deleted")
}
