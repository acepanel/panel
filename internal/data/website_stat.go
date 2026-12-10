package data

import (
	"errors"
	"strings"
	"time"

	"github.com/go-gormigrate/gormigrate/v2"
	"github.com/samber/lo"
	"gorm.io/gorm"
	"gorm.io/gorm/clause"

	"github.com/acepanel/panel/v3/internal/biz"
	"github.com/acepanel/panel/v3/internal/migration"
)

// statColumns website_stats 的计数列
var statColumns = []string{"pv", "uv", "ip", "bandwidth", "bandwidth_in", "requests", "errors", "spiders", "request_time_sum", "request_time_count", "status2xx", "status3xx", "status4xx", "status5xx"}

// uriColumns website_stat_uris 的计数列
var uriColumns = []string{"requests", "bandwidth", "errors", "request_time_sum", "request_time_count"}

type websiteStatRepo struct {
	db *gorm.DB
}

// NewWebsiteStatRepo 创建网站统计数据访问实例
func NewWebsiteStatRepo() (biz.WebsiteStatRepo, error) {
	statDB, err := openSharedDB("stat")
	if err != nil {
		return nil, err
	}

	if err = gormigrate.New(statDB, nil, migration.WebsiteStatMigrations).Migrate(); err != nil {
		return nil, err
	}

	return &websiteStatRepo{db: statDB}, nil
}

func (r *websiteStatRepo) Upsert(stats []*biz.WebsiteStat) error {
	if len(stats) == 0 {
		return nil
	}

	return batchUpsert(r.db, stats, clause.OnConflict{
		Columns:   []clause.Column{{Name: "site"}, {Name: "date"}, {Name: "hour"}},
		DoUpdates: clause.Assignments(r.accumulate("website_stats", statColumns...)),
	})
}

func (r *websiteStatRepo) DailySeries(start, end string, sites []string) ([]*biz.WebsiteStatSeries, error) {
	var series []*biz.WebsiteStatSeries
	err := r.inRange(&biz.WebsiteStat{}, start, end, sites).
		Where("hour = -1").
		Select("date as key, " + r.sums(statColumns)).
		Group("date").Order("date ASC").Scan(&series).Error
	return series, err
}

func (r *websiteStatRepo) HourlySeries(date string, sites []string) ([]*biz.WebsiteStatSeries, error) {
	var series []*biz.WebsiteStatSeries
	err := r.inRange(&biz.WebsiteStat{}, date, date, sites).
		Where("hour >= 0").
		Select("CAST(hour AS TEXT) as key, " + r.sums(statColumns)).
		Group("hour").Order("hour ASC").Scan(&series).Error
	return series, err
}

// ClearBefore 错误日志按记录时间、其余按日期清理，单表失败不影响其余
func (r *websiteStatRepo) ClearBefore(t time.Time) error {
	date := t.Format(time.DateOnly)
	return errors.Join(
		r.db.Where("date < ?", date).Delete(&biz.WebsiteStat{}).Error,
		r.db.Where("created_at < ?", t).Delete(&biz.WebsiteErrorLog{}).Error,
		r.db.Where("date < ?", date).Delete(&biz.WebsiteStatSpider{}).Error,
		r.db.Where("date < ?", date).Delete(&biz.WebsiteStatClient{}).Error,
		r.db.Where("date < ?", date).Delete(&biz.WebsiteStatIP{}).Error,
		r.db.Where("date < ?", date).Delete(&biz.WebsiteStatURI{}).Error,
	)
}

func (r *websiteStatRepo) InsertErrors(errors []*biz.WebsiteErrorLog) error {
	return r.db.CreateInBatches(errors, upsertBatchSize).Error
}

func (r *websiteStatRepo) Clear() error {
	return r.deleteAll("1 = 1")
}

func (r *websiteStatRepo) DeleteBySite(site string) error {
	return r.deleteAll("site = ?", site)
}

// deleteAll 在六张统计表中删除符合条件的行
func (r *websiteStatRepo) deleteAll(query string, args ...any) error {
	models := []any{
		&biz.WebsiteStat{}, &biz.WebsiteErrorLog{},
		&biz.WebsiteStatSpider{}, &biz.WebsiteStatClient{},
		&biz.WebsiteStatIP{}, &biz.WebsiteStatURI{},
	}
	for _, model := range models {
		if err := r.db.Where(query, args...).Delete(model).Error; err != nil {
			return err
		}
	}

	return nil
}

func (r *websiteStatRepo) VacuumDB() error {
	return vacuumDB(r.db)
}

// inRange 按日期区间和站点过滤；返回的查询链会被后续子句原地修改，计数与取数要各调一次
func (r *websiteStatRepo) inRange(model any, start, end string, sites []string) *gorm.DB {
	q := r.db.Model(model).Where("date BETWEEN ? AND ?", start, end)
	if len(sites) > 0 {
		q = q.Where("site IN ?", sites)
	}
	return q
}

// sums 各列求和并沿用原列名
func (r *websiteStatRepo) sums(columns []string) string {
	return strings.Join(lo.Map(columns, func(column string, _ int) string {
		return "SUM(" + column + ") as " + column
	}), ", ")
}

// accumulate 唯一键冲突时各计数列累加，updated_at 取新值
func (r *websiteStatRepo) accumulate(table string, columns ...string) map[string]any {
	updates := map[string]any{"updated_at": gorm.Expr("excluded.updated_at")}
	for _, column := range columns {
		updates[column] = gorm.Expr(table + "." + column + " + excluded." + column)
	}
	return updates
}

// ========== 蜘蛛统计 ==========

func (r *websiteStatRepo) UpsertSpiders(stats []*biz.WebsiteStatSpider) error {
	if len(stats) == 0 {
		return nil
	}
	return batchUpsert(r.db, stats, clause.OnConflict{
		Columns:   []clause.Column{{Name: "site"}, {Name: "date"}, {Name: "spider"}},
		DoUpdates: clause.Assignments(r.accumulate("website_stat_spiders", "requests")),
	})
}

func (r *websiteStatRepo) TopSpiders(start, end string, sites []string) ([]*biz.WebsiteStatSpiderRank, error) {
	var items []*biz.WebsiteStatSpiderRank
	err := r.inRange(&biz.WebsiteStatSpider{}, start, end, sites).
		Select("spider, SUM(requests) as requests").
		Group("spider").Order("requests DESC").Scan(&items).Error
	return items, err
}

// ========== 客户端统计 ==========

func (r *websiteStatRepo) UpsertClients(stats []*biz.WebsiteStatClient) error {
	if len(stats) == 0 {
		return nil
	}
	return batchUpsert(r.db, stats, clause.OnConflict{
		Columns:   []clause.Column{{Name: "site"}, {Name: "date"}, {Name: "browser"}, {Name: "os"}},
		DoUpdates: clause.Assignments(r.accumulate("website_stat_clients", "requests")),
	})
}

func (r *websiteStatRepo) TopClients(start, end string, sites []string) ([]*biz.WebsiteStatClientRank, error) {
	var items []*biz.WebsiteStatClientRank
	err := r.inRange(&biz.WebsiteStatClient{}, start, end, sites).
		Select("browser, os, SUM(requests) as requests").
		Group("browser, os").Order("requests DESC").Scan(&items).Error
	return items, err
}

// ========== IP 统计 ==========

func (r *websiteStatRepo) UpsertIPs(stats []*biz.WebsiteStatIP) error {
	if len(stats) == 0 {
		return nil
	}
	updates := r.accumulate("website_stat_ips", "requests", "bandwidth")
	// 归属地以最近一次解析为准
	for _, column := range []string{"country", "region", "city", "isp"} {
		updates[column] = gorm.Expr("excluded." + column)
	}
	return batchUpsert(r.db, stats, clause.OnConflict{
		Columns:   []clause.Column{{Name: "site"}, {Name: "date"}, {Name: "ip"}},
		DoUpdates: clause.Assignments(updates),
	})
}

func (r *websiteStatRepo) TopIPs(
	start, end string,
	sites []string,
	page, limit uint,
) ([]*biz.WebsiteStatIPRank, uint, error) {
	// 计算唯一 IP 总数
	var total int64
	countQ := r.db.Table("(?) as sub",
		r.inRange(&biz.WebsiteStatIP{}, start, end, sites).Select("ip").Group("ip"),
	)
	if err := countQ.Count(&total).Error; err != nil {
		return nil, 0, err
	}

	var items []*biz.WebsiteStatIPRank
	offset := (page - 1) * limit
	err := r.inRange(&biz.WebsiteStatIP{}, start, end, sites).
		Select("ip, MAX(country) as country, MAX(region) as region, MAX(city) as city, MAX(isp) as isp, SUM(requests) as requests, SUM(bandwidth) as bandwidth").
		Group("ip").Order("requests DESC").Offset(int(offset)).Limit(int(limit)).Scan(&items).Error
	return items, uint(total), err //nolint:gosec
}

func (r *websiteStatRepo) TopGeos(
	start, end string,
	sites []string,
	groupBy string,
	country string,
	limit uint,
) ([]*biz.WebsiteStatGeoRank, error) {
	var items []*biz.WebsiteStatGeoRank
	q := r.inRange(&biz.WebsiteStatIP{}, start, end, sites)
	switch groupBy {
	case "region":
		q = q.Select("'' as country, region, '' as city, SUM(requests) as requests, SUM(bandwidth) as bandwidth")
		if country != "" {
			q = q.Where("country = ?", country)
		}
		q = q.Group("region")
	case "isp":
		q = q.Select("isp as country, '' as region, '' as city, SUM(requests) as requests, SUM(bandwidth) as bandwidth")
		q = q.Group("isp")
	default: // country
		q = q.Select("country, '' as region, '' as city, SUM(requests) as requests, SUM(bandwidth) as bandwidth")
		q = q.Group("country")
	}

	q = q.Order("requests DESC")
	// limit 为 0 时返回全部
	if limit > 0 {
		q = q.Limit(int(limit))
	}
	err := q.Scan(&items).Error
	return items, err
}

// ========== URI 统计 ==========

func (r *websiteStatRepo) UpsertURIs(stats []*biz.WebsiteStatURI) error {
	if len(stats) == 0 {
		return nil
	}
	return batchUpsert(r.db, stats, clause.OnConflict{
		Columns:   []clause.Column{{Name: "site"}, {Name: "date"}, {Name: "uri"}},
		DoUpdates: clause.Assignments(r.accumulate("website_stat_uris", uriColumns...)),
	})
}

func (r *websiteStatRepo) TopURIs(
	start, end string,
	sites []string,
	page, limit uint,
) ([]*biz.WebsiteStatURIRank, uint, error) {
	// 计算唯一 URI 总数
	var total int64
	countQ := r.db.Table("(?) as sub",
		r.inRange(&biz.WebsiteStatURI{}, start, end, sites).Select("uri").Group("uri"),
	)
	if err := countQ.Count(&total).Error; err != nil {
		return nil, 0, err
	}

	var items []*biz.WebsiteStatURIRank
	offset := (page - 1) * limit
	err := r.inRange(&biz.WebsiteStatURI{}, start, end, sites).
		Select("uri, " + r.sums(uriColumns)).
		Group("uri").Order("requests DESC").Offset(int(offset)).Limit(int(limit)).Scan(&items).Error
	return items, uint(total), err //nolint:gosec
}

func (r *websiteStatRepo) TopSlowURIs(
	start, end string,
	sites []string,
	threshold, page, limit uint,
) ([]*biz.WebsiteStatURIRank, uint, error) {
	// HAVING 条件：平均响应时间 >= threshold（ms）
	having := "SUM(request_time_count) > 0"
	var havingArgs []any
	if threshold > 0 {
		having = "SUM(request_time_count) > 0 AND CAST(SUM(request_time_sum) AS REAL) / SUM(request_time_count) >= ?"
		havingArgs = append(havingArgs, threshold)
	}

	// 计算符合条件的唯一 URI 总数
	var total int64
	countQ := r.db.Table("(?) as sub",
		r.inRange(&biz.WebsiteStatURI{}, start, end, sites).Where("request_time_count > 0").
			Select("uri").Group("uri").Having(having, havingArgs...),
	)
	if err := countQ.Count(&total).Error; err != nil {
		return nil, 0, err
	}

	var items []*biz.WebsiteStatURIRank
	offset := (page - 1) * limit
	err := r.inRange(&biz.WebsiteStatURI{}, start, end, sites).Where("request_time_count > 0").
		Select("uri, "+r.sums(uriColumns)).
		Group("uri").Having(having, havingArgs...).
		Order("CAST(SUM(request_time_sum) AS REAL) / SUM(request_time_count) DESC").
		Offset(int(offset)).Limit(int(limit)).Scan(&items).Error
	return items, uint(total), err //nolint:gosec
}

// ========== 错误日志查询 ==========

func (r *websiteStatRepo) ListErrors(
	start, end string,
	sites []string,
	status int,
	page, limit uint,
) ([]*biz.WebsiteErrorLog, uint, error) {
	var total int64
	q := r.db.Model(&biz.WebsiteErrorLog{}).
		Where("created_at >= ? AND created_at < DATE(?, '+1 day')", start, end)
	if len(sites) > 0 {
		q = q.Where("site IN ?", sites)
	}
	if status > 0 {
		q = q.Where("status = ?", status)
	}
	if err := q.Count(&total).Error; err != nil {
		return nil, 0, err
	}

	var items []*biz.WebsiteErrorLog
	offset := (page - 1) * limit
	err := q.Order("created_at DESC").Offset(int(offset)).Limit(int(limit)).Find(&items).Error
	return items, uint(total), err //nolint:gosec
}

// ========== 网站维度汇总 ==========

func (r *websiteStatRepo) ListSiteStats(start, end string, sites []string) ([]*biz.WebsiteStatSiteItem, error) {
	var items []*biz.WebsiteStatSiteItem
	err := r.inRange(&biz.WebsiteStat{}, start, end, sites).
		Where("hour = -1").
		Select("site, " + r.sums(statColumns)).
		Group("site").Order("requests DESC").Scan(&items).Error
	return items, err
}
