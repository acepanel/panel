package db

import (
	"encoding/json"
	"io"
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"

	"github.com/libtnb/assert/check"
	"github.com/libtnb/assert/must"
)

// 密码里的反斜杠和单引号要原样到达引擎
func TestClickHouseLiteral(t *testing.T) {
	cases := []struct{ value, want string }{
		{`plain`, `'plain'`},
		{`it's`, `'it\'s'`},
		{`a\b`, `'a\\b'`},
		{`\'`, `'\\\''`},
		{`"`, `'"'`},
	}
	ch := &ClickHouse{}
	for _, c := range cases {
		check.Equal(t, ch.literal(c.value), c.want)
	}
}

// 以下是 ClickHouse 对 system.grants、system.role_grants 查询的原样结果行

// clickhouseGrantsAll238 23.8 上 GRANT ALL ON shop.* 之后，这个版本没有 access_object、is_wildcard 列
const clickhouseGrantsAll238 = `[
{"user_name":"app","role_name":null,"access_type":"SHOW","database":"shop","table":null,"column":null,"is_partial_revoke":0,"grant_option":0},
{"user_name":"app","role_name":null,"access_type":"SELECT","database":"shop","table":null,"column":null,"is_partial_revoke":0,"grant_option":0},
{"user_name":"app","role_name":null,"access_type":"INSERT","database":"shop","table":null,"column":null,"is_partial_revoke":0,"grant_option":0},
{"user_name":"app","role_name":null,"access_type":"ALTER","database":"shop","table":null,"column":null,"is_partial_revoke":0,"grant_option":0},
{"user_name":"app","role_name":null,"access_type":"CREATE DATABASE","database":"shop","table":null,"column":null,"is_partial_revoke":0,"grant_option":0},
{"user_name":"app","role_name":null,"access_type":"CREATE TABLE","database":"shop","table":null,"column":null,"is_partial_revoke":0,"grant_option":0},
{"user_name":"app","role_name":null,"access_type":"CREATE VIEW","database":"shop","table":null,"column":null,"is_partial_revoke":0,"grant_option":0},
{"user_name":"app","role_name":null,"access_type":"CREATE DICTIONARY","database":"shop","table":null,"column":null,"is_partial_revoke":0,"grant_option":0},
{"user_name":"app","role_name":null,"access_type":"DROP DATABASE","database":"shop","table":null,"column":null,"is_partial_revoke":0,"grant_option":0},
{"user_name":"app","role_name":null,"access_type":"DROP TABLE","database":"shop","table":null,"column":null,"is_partial_revoke":0,"grant_option":0},
{"user_name":"app","role_name":null,"access_type":"DROP VIEW","database":"shop","table":null,"column":null,"is_partial_revoke":0,"grant_option":0},
{"user_name":"app","role_name":null,"access_type":"DROP DICTIONARY","database":"shop","table":null,"column":null,"is_partial_revoke":0,"grant_option":0},
{"user_name":"app","role_name":null,"access_type":"UNDROP TABLE","database":"shop","table":null,"column":null,"is_partial_revoke":0,"grant_option":0},
{"user_name":"app","role_name":null,"access_type":"TRUNCATE","database":"shop","table":null,"column":null,"is_partial_revoke":0,"grant_option":0},
{"user_name":"app","role_name":null,"access_type":"OPTIMIZE","database":"shop","table":null,"column":null,"is_partial_revoke":0,"grant_option":0},
{"user_name":"app","role_name":null,"access_type":"BACKUP","database":"shop","table":null,"column":null,"is_partial_revoke":0,"grant_option":0},
{"user_name":"app","role_name":null,"access_type":"CREATE ROW POLICY","database":"shop","table":null,"column":null,"is_partial_revoke":0,"grant_option":0},
{"user_name":"app","role_name":null,"access_type":"ALTER ROW POLICY","database":"shop","table":null,"column":null,"is_partial_revoke":0,"grant_option":0},
{"user_name":"app","role_name":null,"access_type":"DROP ROW POLICY","database":"shop","table":null,"column":null,"is_partial_revoke":0,"grant_option":0},
{"user_name":"app","role_name":null,"access_type":"SHOW ROW POLICIES","database":"shop","table":null,"column":null,"is_partial_revoke":0,"grant_option":0},
{"user_name":"app","role_name":null,"access_type":"SYSTEM MERGES","database":"shop","table":null,"column":null,"is_partial_revoke":0,"grant_option":0},
{"user_name":"app","role_name":null,"access_type":"SYSTEM TTL MERGES","database":"shop","table":null,"column":null,"is_partial_revoke":0,"grant_option":0},
{"user_name":"app","role_name":null,"access_type":"SYSTEM FETCHES","database":"shop","table":null,"column":null,"is_partial_revoke":0,"grant_option":0},
{"user_name":"app","role_name":null,"access_type":"SYSTEM MOVES","database":"shop","table":null,"column":null,"is_partial_revoke":0,"grant_option":0},
{"user_name":"app","role_name":null,"access_type":"SYSTEM PULLING REPLICATION LOG","database":"shop","table":null,"column":null,"is_partial_revoke":0,"grant_option":0},
{"user_name":"app","role_name":null,"access_type":"SYSTEM SENDS","database":"shop","table":null,"column":null,"is_partial_revoke":0,"grant_option":0},
{"user_name":"app","role_name":null,"access_type":"SYSTEM REPLICATION QUEUES","database":"shop","table":null,"column":null,"is_partial_revoke":0,"grant_option":0},
{"user_name":"app","role_name":null,"access_type":"SYSTEM DROP REPLICA","database":"shop","table":null,"column":null,"is_partial_revoke":0,"grant_option":0},
{"user_name":"app","role_name":null,"access_type":"SYSTEM SYNC REPLICA","database":"shop","table":null,"column":null,"is_partial_revoke":0,"grant_option":0},
{"user_name":"app","role_name":null,"access_type":"SYSTEM RESTART REPLICA","database":"shop","table":null,"column":null,"is_partial_revoke":0,"grant_option":0},
{"user_name":"app","role_name":null,"access_type":"SYSTEM RESTORE REPLICA","database":"shop","table":null,"column":null,"is_partial_revoke":0,"grant_option":0},
{"user_name":"app","role_name":null,"access_type":"SYSTEM WAIT LOADING PARTS","database":"shop","table":null,"column":null,"is_partial_revoke":0,"grant_option":0},
{"user_name":"app","role_name":null,"access_type":"SYSTEM SYNC DATABASE REPLICA","database":"shop","table":null,"column":null,"is_partial_revoke":0,"grant_option":0},
{"user_name":"app","role_name":null,"access_type":"SYSTEM FLUSH DISTRIBUTED","database":"shop","table":null,"column":null,"is_partial_revoke":0,"grant_option":0},
{"user_name":"app","role_name":null,"access_type":"dictGet","database":"shop","table":null,"column":null,"is_partial_revoke":0,"grant_option":0}
]`

// clickhouseGrantsPartialRevoke238 23.8 上接着 REVOKE SELECT ON shop.t 之后，读回是上面各行再加这一行
const clickhouseGrantsPartialRevoke238 = `[
{"user_name":"app","role_name":null,"access_type":"SELECT","database":"shop","table":"t","column":null,"is_partial_revoke":1,"grant_option":0}
]`

// clickhouseGrantsGlobal238 23.8 上 GRANT SELECT, INSERT, CREATE, DROP ON *.* 再 GRANT ALL ON shop.* 之后
const clickhouseGrantsGlobal238 = `[
{"user_name":"g2","role_name":null,"access_type":"SELECT","database":null,"table":null,"column":null,"is_partial_revoke":0,"grant_option":0},
{"user_name":"g2","role_name":null,"access_type":"INSERT","database":null,"table":null,"column":null,"is_partial_revoke":0,"grant_option":0},
{"user_name":"g2","role_name":null,"access_type":"CREATE","database":null,"table":null,"column":null,"is_partial_revoke":0,"grant_option":0},
{"user_name":"g2","role_name":null,"access_type":"DROP","database":null,"table":null,"column":null,"is_partial_revoke":0,"grant_option":0},
{"user_name":"g2","role_name":null,"access_type":"SHOW","database":"shop","table":null,"column":null,"is_partial_revoke":0,"grant_option":0},
{"user_name":"g2","role_name":null,"access_type":"ALTER","database":"shop","table":null,"column":null,"is_partial_revoke":0,"grant_option":0},
{"user_name":"g2","role_name":null,"access_type":"UNDROP TABLE","database":"shop","table":null,"column":null,"is_partial_revoke":0,"grant_option":0},
{"user_name":"g2","role_name":null,"access_type":"TRUNCATE","database":"shop","table":null,"column":null,"is_partial_revoke":0,"grant_option":0},
{"user_name":"g2","role_name":null,"access_type":"OPTIMIZE","database":"shop","table":null,"column":null,"is_partial_revoke":0,"grant_option":0},
{"user_name":"g2","role_name":null,"access_type":"BACKUP","database":"shop","table":null,"column":null,"is_partial_revoke":0,"grant_option":0},
{"user_name":"g2","role_name":null,"access_type":"CREATE ROW POLICY","database":"shop","table":null,"column":null,"is_partial_revoke":0,"grant_option":0},
{"user_name":"g2","role_name":null,"access_type":"ALTER ROW POLICY","database":"shop","table":null,"column":null,"is_partial_revoke":0,"grant_option":0},
{"user_name":"g2","role_name":null,"access_type":"DROP ROW POLICY","database":"shop","table":null,"column":null,"is_partial_revoke":0,"grant_option":0},
{"user_name":"g2","role_name":null,"access_type":"SHOW ROW POLICIES","database":"shop","table":null,"column":null,"is_partial_revoke":0,"grant_option":0},
{"user_name":"g2","role_name":null,"access_type":"SYSTEM MERGES","database":"shop","table":null,"column":null,"is_partial_revoke":0,"grant_option":0},
{"user_name":"g2","role_name":null,"access_type":"SYSTEM TTL MERGES","database":"shop","table":null,"column":null,"is_partial_revoke":0,"grant_option":0},
{"user_name":"g2","role_name":null,"access_type":"SYSTEM FETCHES","database":"shop","table":null,"column":null,"is_partial_revoke":0,"grant_option":0},
{"user_name":"g2","role_name":null,"access_type":"SYSTEM MOVES","database":"shop","table":null,"column":null,"is_partial_revoke":0,"grant_option":0},
{"user_name":"g2","role_name":null,"access_type":"SYSTEM PULLING REPLICATION LOG","database":"shop","table":null,"column":null,"is_partial_revoke":0,"grant_option":0},
{"user_name":"g2","role_name":null,"access_type":"SYSTEM SENDS","database":"shop","table":null,"column":null,"is_partial_revoke":0,"grant_option":0},
{"user_name":"g2","role_name":null,"access_type":"SYSTEM REPLICATION QUEUES","database":"shop","table":null,"column":null,"is_partial_revoke":0,"grant_option":0},
{"user_name":"g2","role_name":null,"access_type":"SYSTEM DROP REPLICA","database":"shop","table":null,"column":null,"is_partial_revoke":0,"grant_option":0},
{"user_name":"g2","role_name":null,"access_type":"SYSTEM SYNC REPLICA","database":"shop","table":null,"column":null,"is_partial_revoke":0,"grant_option":0},
{"user_name":"g2","role_name":null,"access_type":"SYSTEM RESTART REPLICA","database":"shop","table":null,"column":null,"is_partial_revoke":0,"grant_option":0},
{"user_name":"g2","role_name":null,"access_type":"SYSTEM RESTORE REPLICA","database":"shop","table":null,"column":null,"is_partial_revoke":0,"grant_option":0},
{"user_name":"g2","role_name":null,"access_type":"SYSTEM WAIT LOADING PARTS","database":"shop","table":null,"column":null,"is_partial_revoke":0,"grant_option":0},
{"user_name":"g2","role_name":null,"access_type":"SYSTEM SYNC DATABASE REPLICA","database":"shop","table":null,"column":null,"is_partial_revoke":0,"grant_option":0},
{"user_name":"g2","role_name":null,"access_type":"SYSTEM FLUSH DISTRIBUTED","database":"shop","table":null,"column":null,"is_partial_revoke":0,"grant_option":0},
{"user_name":"g2","role_name":null,"access_type":"dictGet","database":"shop","table":null,"column":null,"is_partial_revoke":0,"grant_option":0}
]`

// clickhouseGrantsGlobalTruncate2611 26.11 上 GRANT SELECT, INSERT, CREATE, DROP ON *.* 再 GRANT TRUNCATE ON shop.* 之后
const clickhouseGrantsGlobalTruncate2611 = `[
{"user_name":"gfour","role_name":null,"access_type":"SELECT","access_object":"","database":null,"table":null,"column":null,"is_partial_revoke":0,"grant_option":0,"is_wildcard":0},
{"user_name":"gfour","role_name":null,"access_type":"INSERT","access_object":"","database":null,"table":null,"column":null,"is_partial_revoke":0,"grant_option":0,"is_wildcard":0},
{"user_name":"gfour","role_name":null,"access_type":"CREATE","access_object":"","database":null,"table":null,"column":null,"is_partial_revoke":0,"grant_option":0,"is_wildcard":0},
{"user_name":"gfour","role_name":null,"access_type":"DROP","access_object":"","database":null,"table":null,"column":null,"is_partial_revoke":0,"grant_option":0,"is_wildcard":0},
{"user_name":"gfour","role_name":null,"access_type":"TRUNCATE","access_object":"","database":"shop","table":null,"column":null,"is_partial_revoke":0,"grant_option":0,"is_wildcard":0}
]`

// clickhouseGrantsAll2611 26.11 上 GRANT ALL ON shop.* 之后
const clickhouseGrantsAll2611 = `[
{"user_name":"app","role_name":null,"access_type":"CHECK","access_object":"","database":"shop","table":null,"column":null,"is_partial_revoke":0,"grant_option":0,"is_wildcard":0},
{"user_name":"app","role_name":null,"access_type":"SHOW","access_object":"","database":"shop","table":null,"column":null,"is_partial_revoke":0,"grant_option":0,"is_wildcard":0},
{"user_name":"app","role_name":null,"access_type":"SELECT","access_object":"","database":"shop","table":null,"column":null,"is_partial_revoke":0,"grant_option":0,"is_wildcard":0},
{"user_name":"app","role_name":null,"access_type":"INSERT","access_object":"","database":"shop","table":null,"column":null,"is_partial_revoke":0,"grant_option":0,"is_wildcard":0},
{"user_name":"app","role_name":null,"access_type":"ALTER","access_object":"","database":"shop","table":null,"column":null,"is_partial_revoke":0,"grant_option":0,"is_wildcard":0},
{"user_name":"app","role_name":null,"access_type":"CREATE DATABASE","access_object":"","database":"shop","table":null,"column":null,"is_partial_revoke":0,"grant_option":0,"is_wildcard":0},
{"user_name":"app","role_name":null,"access_type":"CREATE TABLE","access_object":"","database":"shop","table":null,"column":null,"is_partial_revoke":0,"grant_option":0,"is_wildcard":0},
{"user_name":"app","role_name":null,"access_type":"CREATE VIEW","access_object":"","database":"shop","table":null,"column":null,"is_partial_revoke":0,"grant_option":0,"is_wildcard":0},
{"user_name":"app","role_name":null,"access_type":"CREATE DICTIONARY","access_object":"","database":"shop","table":null,"column":null,"is_partial_revoke":0,"grant_option":0,"is_wildcard":0},
{"user_name":"app","role_name":null,"access_type":"DROP DATABASE","access_object":"","database":"shop","table":null,"column":null,"is_partial_revoke":0,"grant_option":0,"is_wildcard":0},
{"user_name":"app","role_name":null,"access_type":"DROP TABLE","access_object":"","database":"shop","table":null,"column":null,"is_partial_revoke":0,"grant_option":0,"is_wildcard":0},
{"user_name":"app","role_name":null,"access_type":"DROP VIEW","access_object":"","database":"shop","table":null,"column":null,"is_partial_revoke":0,"grant_option":0,"is_wildcard":0},
{"user_name":"app","role_name":null,"access_type":"DROP DICTIONARY","access_object":"","database":"shop","table":null,"column":null,"is_partial_revoke":0,"grant_option":0,"is_wildcard":0},
{"user_name":"app","role_name":null,"access_type":"UNDROP TABLE","access_object":"","database":"shop","table":null,"column":null,"is_partial_revoke":0,"grant_option":0,"is_wildcard":0},
{"user_name":"app","role_name":null,"access_type":"TRUNCATE","access_object":"","database":"shop","table":null,"column":null,"is_partial_revoke":0,"grant_option":0,"is_wildcard":0},
{"user_name":"app","role_name":null,"access_type":"OPTIMIZE","access_object":"","database":"shop","table":null,"column":null,"is_partial_revoke":0,"grant_option":0,"is_wildcard":0},
{"user_name":"app","role_name":null,"access_type":"BACKUP","access_object":"","database":"shop","table":null,"column":null,"is_partial_revoke":0,"grant_option":0,"is_wildcard":0},
{"user_name":"app","role_name":null,"access_type":"CREATE ROW POLICY","access_object":"","database":"shop","table":null,"column":null,"is_partial_revoke":0,"grant_option":0,"is_wildcard":0},
{"user_name":"app","role_name":null,"access_type":"ALTER ROW POLICY","access_object":"","database":"shop","table":null,"column":null,"is_partial_revoke":0,"grant_option":0,"is_wildcard":0},
{"user_name":"app","role_name":null,"access_type":"DROP ROW POLICY","access_object":"","database":"shop","table":null,"column":null,"is_partial_revoke":0,"grant_option":0,"is_wildcard":0},
{"user_name":"app","role_name":null,"access_type":"SHOW ROW POLICIES","access_object":"","database":"shop","table":null,"column":null,"is_partial_revoke":0,"grant_option":0,"is_wildcard":0},
{"user_name":"app","role_name":null,"access_type":"SYSTEM DROP VECTOR SIMILARITY INDEX CACHE","access_object":"","database":"shop","table":null,"column":null,"is_partial_revoke":0,"grant_option":0,"is_wildcard":0},
{"user_name":"app","role_name":null,"access_type":"SYSTEM DROP TIME SERIES CACHES","access_object":"","database":"shop","table":null,"column":null,"is_partial_revoke":0,"grant_option":0,"is_wildcard":0},
{"user_name":"app","role_name":null,"access_type":"SYSTEM MERGES","access_object":"","database":"shop","table":null,"column":null,"is_partial_revoke":0,"grant_option":0,"is_wildcard":0},
{"user_name":"app","role_name":null,"access_type":"SYSTEM TTL MERGES","access_object":"","database":"shop","table":null,"column":null,"is_partial_revoke":0,"grant_option":0,"is_wildcard":0},
{"user_name":"app","role_name":null,"access_type":"SYSTEM FETCHES","access_object":"","database":"shop","table":null,"column":null,"is_partial_revoke":0,"grant_option":0,"is_wildcard":0},
{"user_name":"app","role_name":null,"access_type":"SYSTEM MOVES","access_object":"","database":"shop","table":null,"column":null,"is_partial_revoke":0,"grant_option":0,"is_wildcard":0},
{"user_name":"app","role_name":null,"access_type":"SYSTEM PULLING REPLICATION LOG","access_object":"","database":"shop","table":null,"column":null,"is_partial_revoke":0,"grant_option":0,"is_wildcard":0},
{"user_name":"app","role_name":null,"access_type":"SYSTEM CLEANUP","access_object":"","database":"shop","table":null,"column":null,"is_partial_revoke":0,"grant_option":0,"is_wildcard":0},
{"user_name":"app","role_name":null,"access_type":"SYSTEM BACKGROUND","access_object":"","database":"shop","table":null,"column":null,"is_partial_revoke":0,"grant_option":0,"is_wildcard":0},
{"user_name":"app","role_name":null,"access_type":"SYSTEM SENDS","access_object":"","database":"shop","table":null,"column":null,"is_partial_revoke":0,"grant_option":0,"is_wildcard":0},
{"user_name":"app","role_name":null,"access_type":"SYSTEM REPLICATION QUEUES","access_object":"","database":"shop","table":null,"column":null,"is_partial_revoke":0,"grant_option":0,"is_wildcard":0},
{"user_name":"app","role_name":null,"access_type":"SYSTEM VIRTUAL PARTS UPDATE","access_object":"","database":"shop","table":null,"column":null,"is_partial_revoke":0,"grant_option":0,"is_wildcard":0},
{"user_name":"app","role_name":null,"access_type":"SYSTEM REDUCE BLOCKING PARTS","access_object":"","database":"shop","table":null,"column":null,"is_partial_revoke":0,"grant_option":0,"is_wildcard":0},
{"user_name":"app","role_name":null,"access_type":"SYSTEM DROP REPLICA","access_object":"","database":"shop","table":null,"column":null,"is_partial_revoke":0,"grant_option":0,"is_wildcard":0},
{"user_name":"app","role_name":null,"access_type":"SYSTEM SYNC REPLICA","access_object":"","database":"shop","table":null,"column":null,"is_partial_revoke":0,"grant_option":0,"is_wildcard":0},
{"user_name":"app","role_name":null,"access_type":"SYSTEM RESTART REPLICA","access_object":"","database":"shop","table":null,"column":null,"is_partial_revoke":0,"grant_option":0,"is_wildcard":0},
{"user_name":"app","role_name":null,"access_type":"SYSTEM RESTORE REPLICA","access_object":"","database":"shop","table":null,"column":null,"is_partial_revoke":0,"grant_option":0,"is_wildcard":0},
{"user_name":"app","role_name":null,"access_type":"SYSTEM RESTORE DATABASE REPLICA","access_object":"","database":"shop","table":null,"column":null,"is_partial_revoke":0,"grant_option":0,"is_wildcard":0},
{"user_name":"app","role_name":null,"access_type":"SYSTEM WAIT LOADING PARTS","access_object":"","database":"shop","table":null,"column":null,"is_partial_revoke":0,"grant_option":0,"is_wildcard":0},
{"user_name":"app","role_name":null,"access_type":"SYSTEM WAIT QUERY RUNNER","access_object":"","database":"shop","table":null,"column":null,"is_partial_revoke":0,"grant_option":0,"is_wildcard":0},
{"user_name":"app","role_name":null,"access_type":"SYSTEM SYNC DATABASE REPLICA","access_object":"","database":"shop","table":null,"column":null,"is_partial_revoke":0,"grant_option":0,"is_wildcard":0},
{"user_name":"app","role_name":null,"access_type":"SYSTEM FLUSH DISTRIBUTED","access_object":"","database":"shop","table":null,"column":null,"is_partial_revoke":0,"grant_option":0,"is_wildcard":0},
{"user_name":"app","role_name":null,"access_type":"SYSTEM FLUSH OBJECT STORAGE QUEUE","access_object":"","database":"shop","table":null,"column":null,"is_partial_revoke":0,"grant_option":0,"is_wildcard":0},
{"user_name":"app","role_name":null,"access_type":"SYSTEM LOAD PRIMARY KEY","access_object":"","database":"shop","table":null,"column":null,"is_partial_revoke":0,"grant_option":0,"is_wildcard":0},
{"user_name":"app","role_name":null,"access_type":"SYSTEM UNLOAD PRIMARY KEY","access_object":"","database":"shop","table":null,"column":null,"is_partial_revoke":0,"grant_option":0,"is_wildcard":0},
{"user_name":"app","role_name":null,"access_type":"SYSTEM RESET FILELOG","access_object":"","database":"shop","table":null,"column":null,"is_partial_revoke":0,"grant_option":0,"is_wildcard":0},
{"user_name":"app","role_name":null,"access_type":"dictGet","access_object":"","database":"shop","table":null,"column":null,"is_partial_revoke":0,"grant_option":0,"is_wildcard":0}
]`

// clickhouseGrantsReadOnly2611 26.11 上 GRANT SELECT ON shop.* 之后
const clickhouseGrantsReadOnly2611 = `[
{"user_name":"ro","role_name":null,"access_type":"SELECT","access_object":"","database":"shop","table":null,"column":null,"is_partial_revoke":0,"grant_option":0,"is_wildcard":0}
]`

// clickhouseGrantsTable2611 26.11 上 GRANT SELECT ON shop.t、GRANT SELECT(a, b) ON shop.u 之后
const clickhouseGrantsTable2611 = `[
{"user_name":"tbl2","role_name":null,"access_type":"SELECT","access_object":"","database":"shop","table":"t","column":null,"is_partial_revoke":0,"grant_option":0,"is_wildcard":0},
{"user_name":"tbl2","role_name":null,"access_type":"SELECT","access_object":"","database":"shop","table":"u","column":"a","is_partial_revoke":0,"grant_option":0,"is_wildcard":0},
{"user_name":"tbl2","role_name":null,"access_type":"SELECT","access_object":"","database":"shop","table":"u","column":"b","is_partial_revoke":0,"grant_option":0,"is_wildcard":0}
]`

// clickhouseGrantsWildcard2611 26.11 上 GRANT SELECT, INSERT, CREATE TABLE, DROP TABLE, TRUNCATE, OPTIMIZE ON sh*.* 之后
const clickhouseGrantsWildcard2611 = `[
{"user_name":"wild2","role_name":null,"access_type":"SELECT","access_object":"","database":"sh","table":null,"column":null,"is_partial_revoke":0,"grant_option":0,"is_wildcard":1},
{"user_name":"wild2","role_name":null,"access_type":"INSERT","access_object":"","database":"sh","table":null,"column":null,"is_partial_revoke":0,"grant_option":0,"is_wildcard":1},
{"user_name":"wild2","role_name":null,"access_type":"CREATE TABLE","access_object":"","database":"sh","table":null,"column":null,"is_partial_revoke":0,"grant_option":0,"is_wildcard":1},
{"user_name":"wild2","role_name":null,"access_type":"DROP TABLE","access_object":"","database":"sh","table":null,"column":null,"is_partial_revoke":0,"grant_option":0,"is_wildcard":1},
{"user_name":"wild2","role_name":null,"access_type":"TRUNCATE","access_object":"","database":"sh","table":null,"column":null,"is_partial_revoke":0,"grant_option":0,"is_wildcard":1},
{"user_name":"wild2","role_name":null,"access_type":"OPTIMIZE","access_object":"","database":"sh","table":null,"column":null,"is_partial_revoke":0,"grant_option":0,"is_wildcard":1}
]`

// clickhouseGrantsObject2611 26.11 上授了带对象的权限和带 GRANT OPTION 的库级权限
const clickhouseGrantsObject2611 = `[
{"user_name":"src","role_name":null,"access_type":"TABLE ENGINE","access_object":"MergeTree","database":null,"table":null,"column":null,"is_partial_revoke":0,"grant_option":0,"is_wildcard":0},
{"user_name":"src","role_name":null,"access_type":"READ","access_object":"S3","database":null,"table":null,"column":null,"is_partial_revoke":0,"grant_option":0,"is_wildcard":0},
{"user_name":"src","role_name":null,"access_type":"SET DEFINER","access_object":"ro","database":null,"table":null,"column":null,"is_partial_revoke":0,"grant_option":0,"is_wildcard":0},
{"user_name":"src","role_name":null,"access_type":"CREATE DATABASE","access_object":"","database":"shop","table":null,"column":null,"is_partial_revoke":0,"grant_option":0,"is_wildcard":0},
{"user_name":"src","role_name":null,"access_type":"CREATE TABLE","access_object":"","database":"shop","table":null,"column":null,"is_partial_revoke":0,"grant_option":0,"is_wildcard":0},
{"user_name":"src","role_name":null,"access_type":"CREATE VIEW","access_object":"","database":"shop","table":null,"column":null,"is_partial_revoke":0,"grant_option":0,"is_wildcard":0},
{"user_name":"src","role_name":null,"access_type":"CREATE DICTIONARY","access_object":"","database":"shop","table":null,"column":null,"is_partial_revoke":0,"grant_option":0,"is_wildcard":0},
{"user_name":"src","role_name":null,"access_type":"SELECT","access_object":"","database":"shop","table":null,"column":null,"is_partial_revoke":0,"grant_option":1,"is_wildcard":0}
]`

// clickhouseGrantsOption2611 26.11 上 GRANT SELECT, INSERT ON shop.* WITH GRANT OPTION 后部分撤销
const clickhouseGrantsOption2611 = `[
{"user_name":"go","role_name":null,"access_type":"SELECT","access_object":"","database":"shop","table":null,"column":null,"is_partial_revoke":0,"grant_option":1,"is_wildcard":0},
{"user_name":"go","role_name":null,"access_type":"INSERT","access_object":"","database":"shop","table":null,"column":null,"is_partial_revoke":0,"grant_option":1,"is_wildcard":0},
{"user_name":"go","role_name":null,"access_type":"SELECT","access_object":"","database":"shop","table":"t","column":null,"is_partial_revoke":1,"grant_option":1,"is_wildcard":0},
{"user_name":"go","role_name":null,"access_type":"INSERT","access_object":"","database":"shop","table":"u","column":null,"is_partial_revoke":1,"grant_option":0,"is_wildcard":0}
]`

// clickhouseRoleGrants2611 26.11 上 GRANT reader TO app 之后的 system.role_grants
const clickhouseRoleGrants2611 = `[
{"user_name":"app","granted_role_name":"reader"}
]`

func clickhouseGrants(t *testing.T, fixtures ...string) []clickhouseGrant {
	t.Helper()
	var grants []clickhouseGrant
	for _, fixture := range fixtures {
		var rows []clickhouseGrant
		must.NoError(t, json.Unmarshal([]byte(fixture), &rows))
		grants = append(grants, rows...)
	}
	return grants
}

// 只有面板授出的那种库级全权授权算面板授权，其余按 SHOW GRANTS 的说法放进 Others
func TestClickHouseUserState(t *testing.T) {
	cases := []struct {
		name    string
		grants  []clickhouseGrant
		roles   []string
		granted []string
		others  []string
	}{
		{"all on 23.8", clickhouseGrants(t, clickhouseGrantsAll238), nil, []string{"shop"}, nil},
		{"all on 26.11", clickhouseGrants(t, clickhouseGrantsAll2611), nil, []string{"shop"}, nil},
		{"read only", clickhouseGrants(t, clickhouseGrantsReadOnly2611), nil, nil, []string{"SELECT ON shop.*"}},
		{"table", clickhouseGrants(t, clickhouseGrantsTable2611), nil, nil, []string{"SELECT ON shop.t", "SELECT(a, b) ON shop.u"}},
		{"partial revoke", clickhouseGrants(t, clickhouseGrantsAll238, clickhouseGrantsPartialRevoke238), nil, nil, []string{
			"SHOW, SELECT, INSERT, ALTER, CREATE DATABASE, CREATE TABLE, CREATE VIEW, CREATE DICTIONARY, DROP DATABASE, DROP TABLE, DROP VIEW, DROP DICTIONARY, UNDROP TABLE, TRUNCATE, OPTIMIZE, BACKUP, CREATE ROW POLICY, ALTER ROW POLICY, DROP ROW POLICY, SHOW ROW POLICIES, SYSTEM MERGES, SYSTEM TTL MERGES, SYSTEM FETCHES, SYSTEM MOVES, SYSTEM PULLING REPLICATION LOG, SYSTEM SENDS, SYSTEM REPLICATION QUEUES, SYSTEM DROP REPLICA, SYSTEM SYNC REPLICA, SYSTEM RESTART REPLICA, SYSTEM RESTORE REPLICA, SYSTEM WAIT LOADING PARTS, SYSTEM SYNC DATABASE REPLICA, SYSTEM FLUSH DISTRIBUTED, dictGet ON shop.*",
			"REVOKE SELECT ON shop.t",
		}},
		{"global", clickhouseGrants(t, clickhouseGrantsGlobal238), nil, []string{"shop"}, []string{"SELECT, INSERT, CREATE, DROP ON *.*"}},
		{"global with one database grant", clickhouseGrants(t, clickhouseGrantsGlobalTruncate2611), nil, nil, []string{"SELECT, INSERT, CREATE, DROP ON *.*", "TRUNCATE ON shop.*"}},
		{"role", clickhouseGrants(t, clickhouseGrantsAll2611), []string{"reader"}, []string{"shop"}, []string{"ROLE reader"}},
		{"wildcard", clickhouseGrants(t, clickhouseGrantsWildcard2611), nil, nil, []string{"SELECT, INSERT, CREATE TABLE, DROP TABLE, TRUNCATE, OPTIMIZE ON sh*.*"}},
		{"object", clickhouseGrants(t, clickhouseGrantsObject2611), nil, nil, []string{
			"TABLE ENGINE ON MergeTree",
			"READ ON S3",
			"SET DEFINER ON ro",
			"CREATE DATABASE, CREATE TABLE, CREATE VIEW, CREATE DICTIONARY ON shop.*",
			"SELECT ON shop.* WITH GRANT OPTION",
		}},
		{"grant option", clickhouseGrants(t, clickhouseGrantsOption2611), nil, nil, []string{
			"SELECT, INSERT ON shop.* WITH GRANT OPTION",
			"REVOKE GRANT OPTION FOR SELECT ON shop.t",
			"REVOKE INSERT ON shop.u",
		}},
	}
	for _, c := range cases {
		t.Run(c.name, func(t *testing.T) {
			granted, others := clickhouseUserState(c.grants, c.roles)
			check.DeepEqual(t, granted, c.granted)
			check.DeepEqual(t, others, c.others)
		})
	}
}

// newFakeClickHouse 按语句开头回放结果的 HTTP 接口，结果行按 FORMAT JSON 放进 data，其余语句报错
func newFakeClickHouse(t *testing.T, results map[string]string) *ClickHouse {
	t.Helper()
	server := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		body, _ := io.ReadAll(r.Body)
		query := string(body)
		if query == "SELECT 1" {
			_, _ = io.WriteString(w, "1\n")
			return
		}
		for prefix, result := range results {
			if strings.HasPrefix(query, prefix) && strings.HasSuffix(query, " FORMAT JSON") {
				_, _ = io.WriteString(w, `{"meta":[],"data":`+result+`}`)
				return
			}
		}
		w.WriteHeader(http.StatusInternalServerError)
		_, _ = io.WriteString(w, "unexpected query: "+query)
	}))
	t.Cleanup(server.Close)

	ch, err := NewClickHouse(t.Context(), "default", "", strings.TrimPrefix(server.URL, "http://"))
	must.NoError(t, err)
	t.Cleanup(ch.Close)
	return ch
}

// 一批账号三条查询读完，引擎里已没有的账号 Exists 为 false，不影响其余账号
func TestClickHouseUserStates(t *testing.T) {
	in := `IN ('app', 'gone', 'o\'k')`
	ch := newFakeClickHouse(t, map[string]string{
		"SELECT name FROM system.users WHERE name " + in:                                    `[{"name":"app"},{"name":"o'k"}]`,
		"SELECT * FROM system.grants WHERE user_name " + in:                                 clickhouseGrantsAll2611,
		"SELECT user_name, granted_role_name FROM system.role_grants WHERE user_name " + in: clickhouseRoleGrants2611,
	})
	states, err := ch.UserStates(t.Context(), []User{{Name: "app"}, {Name: "gone"}, {Name: "o'k"}, {Name: "app"}})
	must.NoError(t, err)
	check.DeepEqual(t, states, []UserState{
		{Exists: true, Granted: []string{"shop"}, Others: []string{"ROLE reader"}},
		{},
		{Exists: true},
		{Exists: true, Granted: []string{"shop"}, Others: []string{"ROLE reader"}},
	})

	// 没有账号时不发查询
	states, err = newFakeClickHouse(t, nil).UserStates(t.Context(), nil)
	must.NoError(t, err)
	check.Equal(t, len(states), 0)
}
