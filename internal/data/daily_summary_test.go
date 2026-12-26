package data

import (
	"testing"
	"time"

	"github.com/libtnb/assert/check"
	"github.com/libtnb/assert/must"
	"github.com/libtnb/sqlite"
	"gorm.io/gorm"

	"github.com/acepanel/panel/v3/internal/biz"
)

func TestDailySummaryUpsert(t *testing.T) {
	db, err := gorm.Open(sqlite.Open("file::memory:"), &gorm.Config{SkipDefaultTransaction: true})
	must.NoError(t, err)
	// file::memory: 每连接独立库
	sqlDB, err := db.DB()
	must.NoError(t, err)
	sqlDB.SetMaxOpenConns(1)
	must.NoError(t, db.AutoMigrate(&biz.DailySummary{}))
	repo := NewDailySummaryRepo(db)

	item := func(date, key string, value uint64) *biz.DailySummary {
		return &biz.DailySummary{Metric: biz.DailyMetricBackup, Date: date, Key: key, Value: value}
	}
	must.NoError(t, repo.Set(nil))
	must.NoError(t, repo.Add([]*biz.DailySummary{item("2026-12-25", "mysql", 2), item("2026-12-25", "", 1)}))
	must.NoError(t, repo.Add([]*biz.DailySummary{item("2026-12-25", "mysql", 3), item("2026-12-26", "mysql", 1)}))
	must.NoError(t, repo.Set([]*biz.DailySummary{item("2026-12-26", "mysql", 9)}))

	var got []*biz.DailySummary
	must.NoError(t, db.Order("date, key").Find(&got).Error)
	check.DeepEqual(t, got, []*biz.DailySummary{
		item("2026-12-25", "", 1),
		item("2026-12-25", "mysql", 5),
		item("2026-12-26", "mysql", 9),
	})
}

func TestScanTopCountries(t *testing.T) {
	repo := newScanEventRepoForTest(t)
	event := func(ip, country, date string, port, count uint) *biz.ScanEvent {
		return &biz.ScanEvent{SourceIP: ip, Country: country, Date: date, Port: port, Protocol: "tcp", Count: count, FirstSeen: time.Now(), LastSeen: time.Now()}
	}
	must.NoError(t, repo.Upsert([]*biz.ScanEvent{
		event("198.51.100.1", "US", "2026-12-25", 22, 3),
		event("198.51.100.1", "US", "2026-12-25", 80, 4),
		event("198.51.100.2", "NL", "2026-12-25", 22, 5),
		event("198.51.100.3", "", "2026-12-25", 22, 50),
		event("198.51.100.2", "NL", "2026-12-26", 22, 90),
	}))

	ranks, err := repo.TopCountries("2026-12-25", "2026-12-25", 10)
	must.NoError(t, err)
	check.DeepEqual(t, ranks, []*biz.ScanCountryRank{{Country: "US", TotalCount: 7}, {Country: "NL", TotalCount: 5}})
}
