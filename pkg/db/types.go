package db

// User 引擎里的一个账号
type User struct {
	Name string
	Host string // 只有 MySQL 的账号带 host，其余引擎恒为空
}

// Database 引擎里的一个库
type Database struct {
	Name    string
	Owner   string // 属主，仅 PostgreSQL
	CharSet string // MySQL 的字符集、PostgreSQL 的编码
	Comment string // 注释，仅 PostgreSQL
}

// UserState 一个账号在引擎里的现状
type UserState struct {
	Exists  bool     // 账号是否存在
	Granted []string // 与 Grant 同形的授权所在的库，仅能授权的引擎
	Owned   []string // 它是属主的库，仅 PostgreSQL
	Others  []string // 面板不建模的其余授权，引擎原文，只读
}
