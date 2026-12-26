package biz

import (
	"fmt"
	"log/slog"
	"time"

	"github.com/leonelquinteros/gotext"
	"github.com/samber/lo"
)

type DailyMetric string

const (
	DailyMetricWebsitePV        DailyMetric = "website_pv"        // Key 为网站名
	DailyMetricWebsiteRequests  DailyMetric = "website_requests"  // Key 为网站名
	DailyMetricWebsiteBandwidth DailyMetric = "website_bandwidth" // Key 为网站名
	DailyMetricSpiderRequests   DailyMetric = "spider_requests"   // Key 为蜘蛛名
	DailyMetricScan             DailyMetric = "scan"
	DailyMetricScanPort         DailyMetric = "scan_port"    // Key 为端口/协议
	DailyMetricScanCountry      DailyMetric = "scan_country" // Key 为国家代码
	DailyMetricScanBlock        DailyMetric = "scan_block"
	DailyMetricBackup           DailyMetric = "backup" // Key 为备份类型
	DailyMetricCertRenew        DailyMetric = "cert_renew"
	DailyMetricPanelUpdate      DailyMetric = "panel_update"
	DailyMetricLogin            DailyMetric = "login"
	DailyMetricOperation        DailyMetric = "operation"
	DailyMetricNightActive      DailyMetric = "night_active" // Value 为凌晨最后一次操作的分钟数
)

// DailySummary 每日汇总，长期保留
type DailySummary struct {
	Metric DailyMetric `gorm:"primaryKey" json:"metric"`
	Date   string      `gorm:"primaryKey" json:"date"` // YYYY-MM-DD
	Key    string      `gorm:"primaryKey" json:"key"`
	Value  uint64      `gorm:"not null;default:0" json:"value"`
}

type DailySummaryRepo interface {
	// Set 批量写入，已存在的覆盖
	Set(items []*DailySummary) error
	// Add 批量写入，已存在的累加
	Add(items []*DailySummary) error
}

type DailySummaryUsecase struct {
	t       *gotext.Locale
	log     *slog.Logger
	repo    DailySummaryRepo
	scan    ScanEventRepo
	setting SettingRepo
	stat    WebsiteStatRepo
}

func NewDailySummaryUsecase(
	t *gotext.Locale,
	log *slog.Logger,
	repo DailySummaryRepo,
	scan ScanEventRepo,
	setting SettingRepo,
	stat WebsiteStatRepo,
) *DailySummaryUsecase {
	return &DailySummaryUsecase{t: t, log: log, repo: repo, scan: scan, setting: setting, stat: stat}
}

// Count 累加当天的计数，失败只记日志
func (uc *DailySummaryUsecase) Count(metric DailyMetric, key string, value int) {
	item := &DailySummary{Metric: metric, Date: time.Now().Format(time.DateOnly), Key: key, Value: uint64(value)} //nolint:gosec
	if err := uc.repo.Add([]*DailySummary{item}); err != nil {
		uc.log.Warn(uc.t.Get("failed to save daily summary"), slog.String("metric", string(metric)), slog.Any("err", err))
	}
}

// NightActive 记录凌晨 5 点前的操作时间，后一次覆盖前一次
func (uc *DailySummaryUsecase) NightActive(now time.Time) {
	if now.Hour() >= 5 {
		return
	}
	item := &DailySummary{Metric: DailyMetricNightActive, Date: now.Format(time.DateOnly), Value: uint64(now.Hour()*60 + now.Minute())} //nolint:gosec
	if err := uc.repo.Set([]*DailySummary{item}); err != nil {
		uc.log.Warn(uc.t.Get("failed to save daily summary"), slog.String("metric", string(item.Metric)), slog.Any("err", err))
	}
}

// Collect 汇总上次之后到昨天的数据，首次回填一年
func (uc *DailySummaryUsecase) Collect(now time.Time) error {
	// 零点前的数据可能还未落库
	yesterday := now.Add(-time.Hour).AddDate(0, 0, -1)
	end := yesterday.Format(time.DateOnly)

	last, err := uc.setting.Get(SettingKeyDailySummaryDate, yesterday.AddDate(-1, 0, 0).Format(time.DateOnly))
	if err != nil {
		return err
	}
	day, err := time.Parse(time.DateOnly, last)
	if err != nil {
		return err
	}

	for day = day.AddDate(0, 0, 1); day.Format(time.DateOnly) <= end; day = day.AddDate(0, 0, 1) {
		items, err := uc.collectDay(day.Format(time.DateOnly))
		if err != nil {
			return err
		}
		if err = uc.repo.Set(items); err != nil {
			return err
		}
	}

	return uc.setting.Set(SettingKeyDailySummaryDate, end)
}

// collectDay 汇总一天的网站和扫描数据
func (uc *DailySummaryUsecase) collectDay(date string) ([]*DailySummary, error) {
	// rankLimit 每天保留的端口和国家数
	const rankLimit = 20

	sites, err := uc.stat.ListSiteStats(date, date, nil)
	if err != nil {
		return nil, err
	}
	spiders, err := uc.stat.TopSpiders(date, date, nil)
	if err != nil {
		return nil, err
	}
	scan, err := uc.scan.Summary(date, date)
	if err != nil {
		return nil, err
	}
	ports, err := uc.scan.TopPorts(date, date, rankLimit)
	if err != nil {
		return nil, err
	}
	countries, err := uc.scan.TopCountries(date, date, rankLimit)
	if err != nil {
		return nil, err
	}

	var items []*DailySummary
	add := func(metric DailyMetric, key string, value uint64) {
		items = append(items, &DailySummary{Metric: metric, Date: date, Key: key, Value: value})
	}
	for _, site := range sites {
		add(DailyMetricWebsitePV, site.Site, site.PV)
		add(DailyMetricWebsiteRequests, site.Site, site.Requests)
		add(DailyMetricWebsiteBandwidth, site.Site, site.Bandwidth)
	}
	for _, spider := range spiders {
		add(DailyMetricSpiderRequests, spider.Spider, spider.Requests)
	}
	add(DailyMetricScan, "", uint64(scan.TotalCount))
	for _, port := range ports {
		add(DailyMetricScanPort, fmt.Sprintf("%d/%s", port.Port, port.Protocol), uint64(port.TotalCount))
	}
	for _, country := range countries {
		add(DailyMetricScanCountry, country.Country, uint64(country.TotalCount))
	}

	return lo.Filter(items, func(item *DailySummary, _ int) bool { return item.Value > 0 }), nil
}
