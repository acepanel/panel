package db

type User struct {
	User string // 用户名，PG 里面对应 Role
	Host string // 主机，PG 这个字段为空
}

type Database struct {
	Name    string // 数据库名
	Owner   string // 所有者，MySQL 这个字段为空
	CharSet string // 字符集，PG 里面对应 Encoding
	Comment string
}
