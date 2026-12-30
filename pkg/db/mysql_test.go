package db

import (
	"os"
	"path/filepath"
	"strings"
	"testing"

	"github.com/libtnb/assert/check"
	"github.com/libtnb/assert/must"
)

func TestMySQLTLS(t *testing.T) {
	cfg := mysqlConfig("root", "secret", "db.example.com:3306", TLSVerify)
	check.Equal(t, cfg.Net, "tcp")
	check.Equal(t, cfg.TLSConfig, "true")
	check.False(t, cfg.AllowFallbackToPlaintext)
	check.Equal(t, mysqlConfig("root", "secret", "db.example.com:3306", TLSSkipVerify).TLSConfig, "skip-verify")
	check.Empty(t, mysqlConfig("root", "secret", "127.0.0.1:3306", TLSDisabled).TLSConfig)

	socket := mysqlConfig("root", "secret", "/tmp/mysql.sock", TLSVerify, "unix")
	check.Equal(t, socket.Net, "unix")
	check.Empty(t, socket.TLSConfig)
}

func TestMySQLGrantPattern(t *testing.T) {
	cases := []struct {
		name    string
		line    string
		pattern string
		ok      bool
	}{
		{"mysql 8", "GRANT ALL PRIVILEGES ON `wp\\_blog`.* TO `u1`@`%`", `wp\_blog`, true},
		{"grant option", "GRANT ALL PRIVILEGES ON `gopt\\_db`.* TO `u1`@`%` WITH GRANT OPTION", `gopt\_db`, true},
		{"mysql 5.7", "GRANT ALL PRIVILEGES ON `wp\\_blog`.* TO 'u1'@'%' WITH GRANT OPTION", `wp\_blog`, true},
		{"unescaped", "GRANT ALL PRIVILEGES ON `wp_blog`.* TO `u1`@`%`", "wp_blog", true},
		{"wildcard", "GRANT ALL PRIVILEGES ON `app\\_%`.* TO `u1`@`%`", `app\_%`, true},
		{"ansi quotes", `GRANT ALL PRIVILEGES ON "wp\_blog".* TO "u1"@"%"`, `wp\_blog`, true},
		{"doubled backtick", "GRANT ALL PRIVILEGES ON `a``b`.* TO `u1`@`%`", "a`b", true},
		{"space and dot", "GRANT ALL PRIVILEGES ON `my db.x`.* TO `u1`@`%`", "my db.x", true},
		{"global", "GRANT ALL PRIVILEGES ON *.* TO `root`@`localhost` IDENTIFIED BY PASSWORD '*79D0CF9A6A052105DA1E1181406C34FC87AAC89D' WITH GRANT OPTION", "", false},
		{"table", "GRANT ALL PRIVILEGES ON `shop`.`t` TO `u1`@`%`", "", false},
		{"select", "GRANT SELECT ON `shop`.* TO `u1`@`%`", "", false},
		{"usage", "GRANT USAGE ON *.* TO `u1`@`%`", "", false},
		{"role", "GRANT `r1`@`%` TO `u1`@`%`", "", false},
	}
	for _, c := range cases {
		t.Run(c.name, func(t *testing.T) {
			pattern, ok := mysqlGrantPattern(c.line)
			check.Equal(t, ok, c.ok)
			check.Equal(t, pattern, c.pattern)
		})
	}
}

func TestMySQLPatternDatabase(t *testing.T) {
	cases := []struct {
		pattern  string
		literal  bool
		database string
		ok       bool
	}{
		{`wp\_blog`, false, "wp_blog", true},
		{`wp_blog`, false, "wp_blog", true},
		{`app\_%`, false, "", false},
		{`100\%`, false, "100%", true},
		{`a\\b`, false, `a\b`, true},
		{`tail\`, false, `tail\`, true},
		{`wp\_blog`, true, `wp\_blog`, true},
		{`app%`, true, "app%", true},
	}
	for _, c := range cases {
		database, ok := mysqlPatternDatabase(c.pattern, c.literal)
		check.Equal(t, ok, c.ok, c.pattern)
		check.Equal(t, database, c.database, c.pattern)
	}
}

func TestMySQLDatabasePattern(t *testing.T) {
	x59, x60, x62 := strings.Repeat("x", 59), strings.Repeat("x", 60), strings.Repeat("x", 62)
	cjk62, cjk63 := strings.Repeat("库", 62), strings.Repeat("库", 63)
	cases := []struct {
		database string
		literal  bool
		pattern  string
	}{
		{"wp_blog", false, `wp\_blog`},
		{`a\b%`, false, `a\\b\%`},
		{"wp_blog", true, "wp_blog"},
		{x62 + "_", false, x62 + `\_`},
		{cjk62 + "_", false, cjk62 + `\_`},
		{x60 + "_abc", false, x60 + "_abc"},
		{cjk63 + "_", false, cjk63 + "_"},
		{x59 + "%a_b", false, x59 + `\%a_b`},
		{x60 + "%abc", true, x60 + "%abc"},
	}
	for _, c := range cases {
		pattern, err := mysqlDatabasePattern(c.database, c.literal)
		must.NoError(t, err, c.database)
		check.Equal(t, pattern, c.pattern, c.database)
		database, ok := mysqlPatternDatabase(pattern, c.literal)
		check.True(t, ok, c.database)
		check.Equal(t, database, c.database, c.database)
	}

	for _, name := range []string{"plain", "wp_blog", "100%", `a\b`, "a`b", `\_%`, "库_名"} {
		for _, literal := range []bool{false, true} {
			pattern, err := mysqlDatabasePattern(name, literal)
			must.NoError(t, err, name)
			database, ok := mysqlPatternDatabase(pattern, literal)
			check.True(t, ok, name)
			check.Equal(t, database, name, name)
		}
	}

	for _, name := range []string{x60 + "%abc", x62 + `a\`} {
		_, err := mysqlDatabasePattern(name, false)
		check.Error(t, err, name)
	}
}

func TestMySQLUserState(t *testing.T) {
	cases := []struct {
		name    string
		lines   []string
		literal bool
		granted []string
		others  []string
	}{
		{
			name: "mysql 8",
			lines: []string{
				"GRANT USAGE ON *.* TO `u1`@`%`",
				"GRANT ALL PRIVILEGES ON `app\\_%`.* TO `u1`@`%`",
				"GRANT ALL PRIVILEGES ON `wp\\_blog`.* TO `u1`@`%`",
				"GRANT ALL PRIVILEGES ON `wp_blog`.* TO `u1`@`%`",
				"GRANT ALL PRIVILEGES ON `gopt\\_db`.* TO `u1`@`%` WITH GRANT OPTION",
				"GRANT SELECT ON `wpxblog`.`t` TO `u1`@`%`",
				"GRANT `r1`@`%` TO `u1`@`%`",
			},
			granted: []string{"gopt_db", "wp_blog"},
			others: []string{
				"GRANT ALL PRIVILEGES ON `app\\_%`.*",
				"GRANT SELECT ON `wpxblog`.`t`",
				"GRANT `r1`@`%`",
			},
		},
		{
			name: "mysql 5.7",
			lines: []string{
				"GRANT USAGE ON *.* TO 'u1'@'%'",
				"GRANT ALL PRIVILEGES ON `wp\\_blog`.* TO 'u1'@'%' WITH GRANT OPTION",
				"GRANT USAGE ON `gopt\\_db`.* TO 'u1'@'%' WITH GRANT OPTION",
				"GRANT SELECT ON `shop`.* TO 'u1'@'%'",
			},
			granted: []string{"wp_blog"},
			others: []string{
				"GRANT USAGE ON `gopt\\_db`.* WITH GRANT OPTION",
				"GRANT SELECT ON `shop`.*",
			},
		},
		{
			name: "mariadb",
			lines: []string{
				"GRANT USAGE ON *.* TO 'u1'@'%' IDENTIFIED BY PASSWORD '*7B9EBEED26AA52ED10C0F549FA863F13C39E0209'",
				"GRANT ALL PRIVILEGES ON `wp\\_blog`.* TO 'u1'@'%'",
			},
			granted: []string{"wp_blog"},
		},
		{
			name: "mariadb admin",
			lines: []string{
				"GRANT ALL PRIVILEGES ON *.* TO `admin`@`%` IDENTIFIED BY PASSWORD '*79D0CF9A6A052105DA1E1181406C34FC87AAC89D' WITH GRANT OPTION",
				"GRANT PROXY ON ``@`%` TO `admin`@`%` WITH GRANT OPTION",
			},
			others: []string{
				"GRANT ALL PRIVILEGES ON *.* WITH GRANT OPTION",
				"GRANT PROXY ON ``@`%` WITH GRANT OPTION",
			},
		},
		{
			name: "partial revokes",
			lines: []string{
				"GRANT USAGE ON *.* TO `u1`@`%`",
				"GRANT ALL PRIVILEGES ON `wp_blog`.* TO `u1`@`%`",
				"GRANT ALL PRIVILEGES ON `old\\_db`.* TO `u1`@`%`",
				"GRANT ALL PRIVILEGES ON `app%`.* TO `u1`@`%`",
			},
			literal: true,
			granted: []string{"app%", `old\_db`, "wp_blog"},
		},
		{
			name:  "usage only",
			lines: []string{"GRANT USAGE ON *.* TO `u1`@`%`"},
		},
	}
	for _, c := range cases {
		t.Run(c.name, func(t *testing.T) {
			granted, others := mysqlUserState(c.lines, c.literal)
			check.DeepEqual(t, granted, c.granted)
			check.DeepEqual(t, others, c.others)
		})
	}
}

func TestMySQLSocket(t *testing.T) {
	if _, err := os.Stat("/tmp/mysql.sock"); err == nil {
		t.Skip("本机存在 /tmp/mysql.sock，探测会直接返回它")
	}
	root := t.TempDir()
	must.NoError(t, os.MkdirAll(filepath.Join(root, "server/mysql/conf"), 0o755))
	conf := "[client]\n# socket = /tmp/commented.sock\nmysqlx_socket = /run/mysqld/mysqlx.sock\n\n[mysqld]\n  socket = '/run/mysqld/mysqld.sock'\n"
	must.NoError(t, os.WriteFile(filepath.Join(root, "server/mysql/conf/my.cnf"), []byte(conf), 0o644))
	check.Equal(t, MySQLSocket(root), "/run/mysqld/mysqld.sock")
}
