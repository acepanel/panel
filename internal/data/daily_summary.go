package data

import (
	"gorm.io/gorm"
	"gorm.io/gorm/clause"

	"github.com/acepanel/panel/v3/internal/biz"
)

type dailySummaryRepo struct {
	db *gorm.DB
}

func NewDailySummaryRepo(db *gorm.DB) biz.DailySummaryRepo {
	return &dailySummaryRepo{db: db}
}

func (r *dailySummaryRepo) Set(items []*biz.DailySummary) error {
	return r.upsert(items, clause.AssignmentColumns([]string{"value"}))
}

func (r *dailySummaryRepo) Add(items []*biz.DailySummary) error {
	return r.upsert(items, clause.Assignments(map[string]any{
		"value": gorm.Expr("daily_summaries.value + excluded.value"),
	}))
}

func (r *dailySummaryRepo) upsert(items []*biz.DailySummary, updates clause.Set) error {
	return batchUpsert(r.db, items, clause.OnConflict{
		Columns:   []clause.Column{{Name: "metric"}, {Name: "date"}, {Name: "key"}},
		DoUpdates: updates,
	})
}
