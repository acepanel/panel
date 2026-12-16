package db

type User struct {
	Name string
	Host string // 仅 MySQL
}

type Database struct {
	Name    string
	Owner   string // 仅 PostgreSQL
	CharSet string // MySQL 的字符集、PostgreSQL 的编码
	Comment string // 仅 PostgreSQL
}

type UserState struct {
	Exists  bool
	Granted []string // 与 Grant 同形的授权所在的库
	Owned   []string // 仅 PostgreSQL
	Others  []string // 其余授权的引擎原文
}
