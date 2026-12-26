package data

import (
	"encoding/json"
	"slices"
	"time"

	"github.com/go-gormigrate/gormigrate/v2"
	"github.com/samber/lo"
	"github.com/valyala/fastjson"
	"golang.org/x/sync/errgroup"
	"gorm.io/gorm"

	"github.com/acepanel/panel/v3/internal/biz"
	"github.com/acepanel/panel/v3/internal/migration"
	"github.com/acepanel/panel/v3/pkg/types"
)

type monitorRepo struct {
	db *gorm.DB
}

func NewMonitorRepo() (biz.MonitorRepo, error) {
	monitorDB, err := openSharedDB("monitor")
	if err != nil {
		return nil, err
	}
	if err = gormigrate.New(monitorDB, nil, migration.MonitorMigrations).Migrate(); err != nil {
		return nil, err
	}

	return &monitorRepo{db: monitorDB}, nil
}

func (r *monitorRepo) Create(monitor *biz.Monitor) error {
	return r.db.Create(monitor).Error
}

func (r *monitorRepo) ClearBefore(t time.Time) error {
	return r.db.Where("created_at < ?", t).Delete(&biz.Monitor{}).Error
}

func (r *monitorRepo) Clear() error {
	return r.db.Where("1 = 1").Delete(&biz.Monitor{}).Error
}

func (r *monitorRepo) List(start, end time.Time) ([]*biz.MonitorSample, error) {
	var ids []uint
	if err := r.db.Model(&biz.Monitor{}).Where("created_at BETWEEN ? AND ?", start, end).Order("created_at").Pluck("id", &ids).Error; err != nil {
		return nil, err
	}

	var parsers fastjson.ParserPool
	return decodeMonitors(r.db, ids, func(row *monitorRow) (*biz.MonitorSample, error) {
		parser := parsers.Get()
		defer parsers.Put(parser)
		info, err := parser.ParseBytes(row.Info)
		if err != nil {
			return nil, err
		}

		return &biz.MonitorSample{
			ID:          row.ID,
			CreatedAt:   row.CreatedAt,
			CPU:         info.GetFloat64("percent"),
			Load1:       info.GetFloat64("load", "load1"),
			Load5:       info.GetFloat64("load", "load5"),
			Load15:      info.GetFloat64("load", "load15"),
			MemoryTotal: info.GetUint64("mem", "total"),
			MemoryUsed:  info.GetUint64("mem", "used"),
			SwapUsed:    info.GetUint64("swap", "used"),
			Net:         r.counters(info.GetArray("net"), "bytesRecv", "bytesSent"),
			DiskIO:      r.counters(info.GetArray("disk_io"), "readBytes", "writeBytes"),
		}, nil
	})
}

func (r *monitorRepo) TopProcesses(ids []uint) (map[uint]types.TopProcesses, error) {
	type record struct {
		id   uint
		Info struct {
			TopProcesses types.TopProcesses `json:"top_processes"`
		}
	}
	records, err := decodeMonitors(r.db, ids, func(row *monitorRow) (record, error) {
		item := record{id: row.ID}
		err := json.Unmarshal(row.Info, &item.Info)
		return item, err
	})
	if err != nil {
		return nil, err
	}

	return lo.SliceToMap(records, func(item record) (uint, types.TopProcesses) { return item.id, item.Info.TopProcesses }), nil
}

func (r *monitorRepo) counters(items []*fastjson.Value, in, out string) []biz.MonitorCounter {
	return lo.Map(items, func(item *fastjson.Value, _ int) biz.MonitorCounter {
		return biz.MonitorCounter{Name: string(item.GetStringBytes("name")), In: item.GetUint64(in), Out: item.GetUint64(out)}
	})
}

func (r *monitorRepo) VacuumDB() error {
	return vacuumDB(r.db)
}

// monitorRow Info 为解压后的 JSON
type monitorRow struct {
	ID        uint
	Info      []byte
	CreatedAt time.Time
}

// decodeMonitors 按 ids 的顺序分块读取，解码不占用唯一的数据库连接，可并行
func decodeMonitors[T any](db *gorm.DB, ids []uint, decode func(row *monitorRow) (T, error)) ([]T, error) {
	chunks := lo.Chunk(ids, 1000)
	results := make([][]T, len(chunks))
	var group errgroup.Group
	group.SetLimit(4)
	for i, chunk := range chunks {
		group.Go(func() error {
			var rows []*monitorRow
			if err := db.Model(&biz.Monitor{}).Where("id IN ?", chunk).Order("created_at").Find(&rows).Error; err != nil {
				return err
			}
			for _, row := range rows {
				info, err := zstdDecode(row.Info)
				if err != nil {
					return err
				}
				row.Info = info
				item, err := decode(row)
				if err != nil {
					return err
				}
				results[i] = append(results[i], item)
			}
			return nil
		})
	}
	if err := group.Wait(); err != nil {
		return nil, err
	}

	return slices.Concat(results...), nil
}
