package biz_test

import (
	"errors"
	"log/slog"
	"testing"
	"time"

	"github.com/leonelquinteros/gotext"
	"github.com/libtnb/assert/check"
	"github.com/libtnb/assert/must"

	"github.com/acepanel/panel/v3/internal/biz"
	mocks "github.com/acepanel/panel/v3/internal/mocks/biz"
	"github.com/acepanel/panel/v3/pkg/websitestat"
)

type dailySummaryFixture struct {
	usecase *biz.DailySummaryUsecase
	repo    *mocks.DailySummaryRepo
	stat    *mocks.WebsiteStatRepo
	last    string
	scanErr error
}

func newDailySummaryFixture(last string) *dailySummaryFixture {
	f := &dailySummaryFixture{last: last}
	f.repo = &mocks.DailySummaryRepo{
		SetFunc: func([]*biz.DailySummary) error { return nil },
		AddFunc: func([]*biz.DailySummary) error { return nil },
	}
	f.stat = &mocks.WebsiteStatRepo{
		ListSiteStatsFunc: func(string, string, []string) ([]*biz.WebsiteStatSiteItem, error) {
			return []*biz.WebsiteStatSiteItem{
				{Site: "blog", Counters: websitestat.Counters{PV: 3, Requests: 10, Bandwidth: 2048}},
				{Site: "idle"},
			}, nil
		},
		TopSpidersFunc: func(string, string, []string) ([]*biz.WebsiteStatSpiderRank, error) {
			return []*biz.WebsiteStatSpiderRank{{Spider: "Googlebot", Requests: 4}}, nil
		},
	}
	scan := &mocks.ScanEventRepo{
		SummaryFunc: func(string, string) (*biz.ScanSummary, error) { return &biz.ScanSummary{TotalCount: 7}, f.scanErr },
		TopPortsFunc: func(string, string, uint) ([]*biz.ScanPortRank, error) {
			return []*biz.ScanPortRank{{Port: 22, Protocol: "tcp", TotalCount: 6}}, nil
		},
		TopCountriesFunc: func(string, string, uint) ([]*biz.ScanCountryRank, error) {
			return []*biz.ScanCountryRank{{Country: "US", TotalCount: 5}}, nil
		},
	}
	setting := &mocks.SettingRepo{
		GetFunc: func(_ biz.SettingKey, defaults ...string) (string, error) {
			if f.last == "" {
				return defaults[0], nil
			}
			return f.last, nil
		},
		SetFunc: func(_ biz.SettingKey, value string) error {
			f.last = value
			return nil
		},
	}
	f.usecase = biz.NewDailySummaryUsecase(gotext.NewLocale("", "en"), slog.New(slog.DiscardHandler), f.repo, scan, setting, f.stat)
	return f
}

func (f *dailySummaryFixture) dates() []string {
	var dates []string
	for _, call := range f.stat.ListSiteStatsCalls() {
		dates = append(dates, call.Start)
	}
	return dates
}

func TestDailySummaryCollect(t *testing.T) {
	f := newDailySummaryFixture("2026-12-23")
	now := time.Date(2026, 12, 26, 1, 30, 0, 0, time.Local)

	must.NoError(t, f.usecase.Collect(now))
	check.DeepEqual(t, f.dates(), []string{"2026-12-24", "2026-12-25"})
	check.Equal(t, f.last, "2026-12-25")

	const date = "2026-12-24"
	check.DeepEqual(t, f.repo.SetCalls()[0].Items, []*biz.DailySummary{
		{Metric: biz.DailyMetricWebsitePV, Date: date, Key: "blog", Value: 3},
		{Metric: biz.DailyMetricWebsiteRequests, Date: date, Key: "blog", Value: 10},
		{Metric: biz.DailyMetricWebsiteBandwidth, Date: date, Key: "blog", Value: 2048},
		{Metric: biz.DailyMetricSpiderRequests, Date: date, Key: "Googlebot", Value: 4},
		{Metric: biz.DailyMetricScan, Date: date, Value: 7},
		{Metric: biz.DailyMetricScanPort, Date: date, Key: "22/tcp", Value: 6},
		{Metric: biz.DailyMetricScanCountry, Date: date, Key: "US", Value: 5},
	})

	must.NoError(t, f.usecase.Collect(now))
	check.Len(t, f.dates(), 2, check.Msgf("已汇总的日期不再重复"))
}

func TestDailySummaryCollectRange(t *testing.T) {
	first := newDailySummaryFixture("")
	must.NoError(t, first.usecase.Collect(time.Date(2026, 12, 26, 1, 30, 0, 0, time.Local)))
	check.Len(t, first.dates(), 365)
	check.Equal(t, first.dates()[0], "2025-12-26")
	check.Equal(t, first.last, "2026-12-25")

	midnight := newDailySummaryFixture("2026-12-24")
	must.NoError(t, midnight.usecase.Collect(time.Date(2026, 12, 26, 0, 10, 0, 0, time.Local)))
	check.Len(t, midnight.dates(), 0, check.Msgf("刚过零点时昨天的数据可能还未落库"))
	check.Equal(t, midnight.last, "2026-12-24")

	failed := newDailySummaryFixture("2026-12-23")
	failed.scanErr = errors.New("database is locked")
	must.Error(t, failed.usecase.Collect(time.Date(2026, 12, 26, 1, 30, 0, 0, time.Local)))
	check.Equal(t, failed.last, "2026-12-23", check.Msgf("失败后下次重试"))
}

func TestDailySummaryNightActive(t *testing.T) {
	f := newDailySummaryFixture("")
	f.usecase.NightActive(time.Date(2026, 12, 26, 3, 42, 0, 0, time.Local))
	f.usecase.NightActive(time.Date(2026, 12, 26, 5, 0, 0, 0, time.Local))

	must.Len(t, f.repo.SetCalls(), 1)
	check.DeepEqual(t, f.repo.SetCalls()[0].Items, []*biz.DailySummary{
		{Metric: biz.DailyMetricNightActive, Date: "2026-12-26", Value: 3*60 + 42},
	})
}
