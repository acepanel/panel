package common

import (
	"context"
	"database/sql"
	"path/filepath"
	"testing"

	"github.com/libtnb/assert/check"
	"github.com/libtnb/assert/must"
	_ "modernc.org/sqlite"

	"github.com/acepanel/panel/v3/pkg/db"
)

// sqliteOperator 只实现 QueryRows 用到的 Query，其余方法被调用会因内嵌的 nil 接口 panic
type sqliteOperator struct {
	db.Operator
	conn *sql.DB
}

func (o sqliteOperator) Query(ctx context.Context, query string, args ...any) (*sql.Rows, error) {
	return o.conn.QueryContext(ctx, query, args...)
}

func TestQueryRows(t *testing.T) {
	conn, err := sql.Open("sqlite", filepath.Join(t.TempDir(), "test.db"))
	must.NoError(t, err)
	t.Cleanup(func() { _ = conn.Close() })
	_, err = conn.Exec(`CREATE TABLE item (id INTEGER, name TEXT); INSERT INTO item VALUES (1, 'a'), (2, 'b')`)
	must.NoError(t, err)
	op := sqliteOperator{conn: conn}

	type item struct {
		ID   int
		Name string
	}
	dest := func(i *item) []any { return []any{&i.ID, &i.Name} }

	items, err := QueryRows(t.Context(), op, dest, `SELECT id, name FROM item WHERE id >= ? ORDER BY id`, 1)
	must.NoError(t, err)
	check.DeepEqual(t, items, []item{{1, "a"}, {2, "b"}})

	// 无结果时是空切片而不是 nil，序列化成 [] 而不是 null
	items, err = QueryRows(t.Context(), op, dest, `SELECT id, name FROM item WHERE id > 9`)
	must.NoError(t, err)
	check.NotNil(t, items)
	check.Len(t, items, 0)

	_, err = QueryRows(t.Context(), op, dest, `SELECT id, name FROM missing`)
	check.Error(t, err)

	// 扫描失败时整体报错，不返回不完整的结果
	items, err = QueryRows(t.Context(), op, func(i *item) []any { return []any{&i.ID} }, `SELECT id, name FROM item`)
	check.Error(t, err)
	check.Nil(t, items)
}
