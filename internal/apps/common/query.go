package common

import (
	"context"
	"database/sql"
)

// Querier 能执行 SQL 查询的连接，*db.MySQL 与 *db.Postgres 都满足
type Querier interface {
	Query(ctx context.Context, query string, args ...any) (*sql.Rows, error)
}

// QueryRows 执行查询并把每行扫描成一个 T，dest 返回该行各列的扫描目标；没有结果时返回空切片
func QueryRows[T any](ctx context.Context, q Querier, dest func(*T) []any, query string, args ...any) ([]T, error) {
	rows, err := q.Query(ctx, query, args...)
	if err != nil {
		return nil, err
	}
	defer func() { _ = rows.Close() }()

	items := make([]T, 0)
	for rows.Next() {
		var item T
		if err = rows.Scan(dest(&item)...); err != nil {
			return nil, err
		}
		items = append(items, item)
	}
	if err = rows.Err(); err != nil {
		return nil, err
	}

	return items, nil
}
