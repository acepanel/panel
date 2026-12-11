package db

import (
	"testing"

	"github.com/lib/pq"
	"github.com/libtnb/assert/check"
	"github.com/libtnb/assert/must"
)

// 用户名、密码、库名里的反斜杠和单引号要原样到达驱动
func TestPostgresDSNEscape(t *testing.T) {
	cases := []struct{ username, password, dbname string }{
		{`postgres`, `plain`, `postgres`},
		{`o'brien`, `it's`, `my'db`},
		{`dom\user`, `tail\`, `a\b`},
		{`a\'b`, `\\'\'`, `'\`},
	}
	for _, c := range cases {
		cfg, err := pq.NewConfig(postgresDSN(c.username, c.password, "127.0.0.1", 5432, c.dbname))
		must.NoError(t, err)
		check.Equal(t, cfg.User, c.username)
		check.Equal(t, cfg.Password, c.password)
		check.Equal(t, cfg.Database, c.dbname)
		check.Equal(t, cfg.Host, "127.0.0.1")
	}
}

// 角色属性和所属角色按固定顺序写成 Others，什么都没有时为空
func TestPostgresRoleOthers(t *testing.T) {
	cases := []struct {
		name string
		role postgresRole
		want []string
	}{
		{"plain", postgresRole{}, nil},
		{"superuser", postgresRole{super: true}, []string{"SUPERUSER"}},
		{"attributes", postgresRole{createDB: true, createRole: true}, []string{"CREATEDB", "CREATEROLE"}},
		{"member", postgresRole{memberOf: []string{"pg_read_all_data", "app,team"}}, []string{"MEMBER OF pg_read_all_data", "MEMBER OF app,team"}},
		{"all", postgresRole{super: true, createDB: true, createRole: true, memberOf: []string{"admins"}}, []string{"SUPERUSER", "CREATEDB", "CREATEROLE", "MEMBER OF admins"}},
	}
	for _, c := range cases {
		t.Run(c.name, func(t *testing.T) {
			check.DeepEqual(t, c.role.others(), c.want)
		})
	}
}
