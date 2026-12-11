package db

import (
	"context"
	"database/sql"
	"errors"
	"fmt"
	"regexp"
	"slices"
	"strings"
	"time"
	"unicode/utf8"

	"github.com/go-sql-driver/mysql"
)

type MySQL struct {
	db             *sql.DB
	partialRevokes *bool // 首次用到时查询，见 literal
}

func NewMySQL(ctx context.Context, username, password, address string, typ ...string) (*MySQL, error) {
	cfg := mysql.NewConfig()
	cfg.User = username
	cfg.Passwd = password
	cfg.Net = "tcp"
	if len(typ) > 0 && typ[0] == "unix" {
		cfg.Net = "unix"
	}
	cfg.Addr = address
	// 只限制建连：读写超时会让删大库这类长语句在面板侧报 invalid connection，语句的期限交给 ctx
	cfg.Timeout = 5 * time.Second
	// 账号、密码经 ? 占位由驱动按连接的 NO_BACKSLASH_ESCAPES 转义，CREATE USER 这类语句也不走服务端预处理
	cfg.InterpolateParams = true
	connector, err := mysql.NewConnector(cfg)
	if err != nil {
		return nil, fmt.Errorf("init mysql connection failed: %w", err)
	}

	db := sql.OpenDB(connector)
	pingCtx, cancel := context.WithTimeout(ctx, 5*time.Second)
	defer cancel()
	if err = db.PingContext(pingCtx); err != nil {
		_ = db.Close()
		return nil, fmt.Errorf("connect to mysql failed: %w", err)
	}
	return &MySQL{db: db}, nil
}

func (r *MySQL) Close() {
	_ = r.db.Close()
}

func (r *MySQL) Query(ctx context.Context, query string, args ...any) (*sql.Rows, error) {
	return r.db.QueryContext(ctx, query, args...)
}

func (r *MySQL) QueryRow(ctx context.Context, query string, args ...any) *sql.Row {
	return r.db.QueryRowContext(ctx, query, args...)
}

func (r *MySQL) Exec(ctx context.Context, query string, args ...any) (sql.Result, error) {
	return r.db.ExecContext(ctx, query, args...)
}

func (r *MySQL) DatabaseCreate(ctx context.Context, name string) error {
	name = strings.ReplaceAll(name, "`", "``")
	_, err := r.Exec(ctx, fmt.Sprintf("CREATE DATABASE `%s`", name))
	return err
}

func (r *MySQL) DatabaseDrop(ctx context.Context, name string) error {
	name = strings.ReplaceAll(name, "`", "``")
	_, err := r.Exec(ctx, fmt.Sprintf("DROP DATABASE IF EXISTS `%s`", name))
	return err
}

func (r *MySQL) DatabaseExists(ctx context.Context, name string) (bool, error) {
	var count int
	if err := r.QueryRow(ctx, "SELECT COUNT(*) FROM INFORMATION_SCHEMA.SCHEMATA WHERE SCHEMA_NAME = ?", name).Scan(&count); err != nil {
		return false, err
	}
	return count > 0, nil
}

func (r *MySQL) UserCreate(ctx context.Context, user User, password string) error {
	_, err := r.Exec(ctx, "CREATE USER ?@? IDENTIFIED BY ?", user.Name, user.Host, password)
	// 1396 是 ER_CANNOT_USER，引擎原文只说操作失败，不说是因为账号已存在
	if mysqlErr, ok := errors.AsType[*mysql.MySQLError](err); ok && mysqlErr.Number == 1396 {
		return fmt.Errorf("user %s@%s already exists", user.Name, user.Host)
	}
	return err
}

func (r *MySQL) UserDrop(ctx context.Context, user User) error {
	_, err := r.Exec(ctx, "DROP USER IF EXISTS ?@?", user.Name, user.Host)
	return err
}

func (r *MySQL) UserPassword(ctx context.Context, user User, password string) error {
	_, err := r.Exec(ctx, "ALTER USER ?@? IDENTIFIED BY ?", user.Name, user.Host, password)
	return err
}

// UserStates 读回各账号的现状，返回值与 users 等长同序
func (r *MySQL) UserStates(ctx context.Context, users []User) ([]UserState, error) {
	states := make([]UserState, 0, len(users))
	for _, user := range users {
		lines, exists, err := r.grants(ctx, user)
		if err != nil {
			return nil, err
		}
		state := UserState{Exists: exists}
		state.Granted, state.Others = mysqlUserState(lines, r.literal(ctx))
		states = append(states, state)
	}
	return states, nil
}

// grants 账号的 SHOW GRANTS 各行，账号不存在时 exists 为 false
func (r *MySQL) grants(ctx context.Context, user User) (lines []string, exists bool, err error) {
	rows, err := r.Query(ctx, "SHOW GRANTS FOR ?@?", user.Name, user.Host)
	if err == nil {
		defer func(rows *sql.Rows) { _ = rows.Close() }(rows)
		for rows.Next() {
			var line string
			if err = rows.Scan(&line); err != nil {
				return nil, false, err
			}
			lines = append(lines, line)
		}
		err = rows.Err()
	}
	// 账号不存在时报 1141（ER_NONEXISTING_GRANT）：MySQL 在执行时报，MariaDB 先发列定义、读行时才报
	if mysqlErr, ok := errors.AsType[*mysql.MySQLError](err); ok && mysqlErr.Number == 1141 {
		return nil, false, nil
	}
	if err != nil {
		return nil, false, err
	}
	return lines, true, nil
}

// literal 授权里的库名是否按字面处理：partial_revokes 开启后 _、% 不再是通配符，\ 也不再是转义
func (r *MySQL) literal(ctx context.Context) bool {
	if r.partialRevokes == nil {
		// MariaDB 和 8.0.16 之前的 MySQL 没有这个变量，查询出错按关闭处理
		var on bool
		_ = r.QueryRow(ctx, "SELECT @@partial_revokes").Scan(&on)
		r.partialRevokes = &on
	}
	return *r.partialRevokes
}

// mysqlGrantRegexp 库级 ALL PRIVILEGES 授权行；模式由反引号或 ANSI_QUOTES 下的双引号括起、内部引号双写，不加引号的 * 是全局授权
var mysqlGrantRegexp = regexp.MustCompile(`^GRANT\s+ALL PRIVILEGES\s+ON\s+(?:\x60((?:[^\x60]|\x60\x60)+)\x60|"((?:[^"]|"")+)"|([^\s\x60".*]+))\.\*\s+TO\s`)

// mysqlGrantPattern 一行 SHOW GRANTS 是不是库级 ALL PRIVILEGES，返回引擎里的原始模式
func mysqlGrantPattern(line string) (string, bool) {
	matches := mysqlGrantRegexp.FindStringSubmatch(line)
	switch {
	case matches == nil:
		return "", false
	case matches[1] != "":
		return strings.ReplaceAll(matches[1], "``", "`"), true
	case matches[2] != "":
		return strings.ReplaceAll(matches[2], `""`, `"`), true
	default:
		return matches[3], true
	}
}

// mysqlPatternDatabase 把模式还原成库名；含未转义 % 的是通配授权，不对应某一个库，未转义的 _ 按字面保留
func mysqlPatternDatabase(pattern string, literal bool) (string, bool) {
	if literal {
		return pattern, true
	}
	var database strings.Builder
	for i := 0; i < len(pattern); i++ {
		switch c := pattern[i]; {
		case c == '\\' && i+1 < len(pattern):
			// 引擎匹配时反斜杠转义其后的任意字符
			i++
			database.WriteByte(pattern[i])
		case c == '%':
			return "", false
		default:
			database.WriteByte(c)
		}
	}
	return database.String(), true
}

// mysqlDatabasePattern 把库名写成只匹配它自己的模式
func mysqlDatabasePattern(database string, literal bool) (string, error) {
	if literal {
		return database, nil
	}
	pattern := strings.NewReplacer(`\`, `\\`, `_`, `\_`, `%`, `\%`).Replace(database)
	if utf8.RuneCountInString(pattern) > 64 {
		// 模式和库名一样限 64 个字符（5.7 会静默截断），放不下时 _ 不转义，退回为单字符通配
		pattern = strings.NewReplacer(`\`, `\\`, `%`, `\%`).Replace(database)
	}
	if utf8.RuneCountInString(pattern) > 64 {
		return "", fmt.Errorf("cannot grant database %s: its name is longer than 64 characters once %% and \\ are escaped", database)
	}
	return pattern, nil
}

// mysqlUserState 从 SHOW GRANTS 的各行分出面板授权的库和其余授权
func mysqlUserState(lines []string, literal bool) (granted, others []string) {
	for _, line := range lines {
		if pattern, ok := mysqlGrantPattern(line); ok {
			if database, ok := mysqlPatternDatabase(pattern, literal); ok {
				granted = append(granted, database)
				continue
			}
		}
		// 截掉 TO 之后的账号部分（MariaDB 在那里回显密码哈希），只留下 WITH GRANT OPTION
		other := line
		if i := strings.LastIndex(line, " TO "); i >= 0 {
			other = line[:i]
			if strings.HasSuffix(line, " WITH GRANT OPTION") {
				other += " WITH GRANT OPTION"
			}
		}
		if other != "GRANT USAGE ON *.*" {
			others = append(others, other)
		}
	}
	slices.Sort(granted)
	return slices.Compact(granted), others
}

func (r *MySQL) Grant(ctx context.Context, user User, database string) error {
	pattern, err := mysqlDatabasePattern(database, r.literal(ctx))
	if err != nil {
		return err
	}
	pattern = strings.ReplaceAll(pattern, "`", "``")
	_, err = r.Exec(ctx, "GRANT ALL PRIVILEGES ON `"+pattern+"`.* TO ?@?", user.Name, user.Host)
	return err
}

// Revoke 按 SHOW GRANTS 里的原模式逐行收回，升级前未转义的授权和新的转义授权都能撤掉
func (r *MySQL) Revoke(ctx context.Context, user User, database string) error {
	lines, _, err := r.grants(ctx, user)
	if err != nil {
		return err
	}
	for _, line := range lines {
		pattern, ok := mysqlGrantPattern(line)
		if !ok {
			continue
		}
		if name, ok := mysqlPatternDatabase(pattern, r.literal(ctx)); !ok || name != database {
			continue
		}
		pattern = strings.ReplaceAll(pattern, "`", "``")
		if _, err = r.Exec(ctx, "REVOKE ALL PRIVILEGES ON `"+pattern+"`.* FROM ?@?", user.Name, user.Host); err != nil {
			return err
		}
	}
	return nil
}

// Users 面板可管理的账号，不含系统账号、匿名账号和 MariaDB 的角色（Host 为空）
func (r *MySQL) Users(ctx context.Context) ([]User, error) {
	rows, err := r.Query(ctx, "SELECT User, Host FROM mysql.user WHERE User NOT IN ('', 'root', 'mysql.sys', 'mysql.session', 'mysql.infoschema', 'mariadb.sys') AND Host <> ''")
	if err != nil {
		return nil, err
	}
	defer func(rows *sql.Rows) { _ = rows.Close() }(rows)

	var users []User
	for rows.Next() {
		var user User
		if err = rows.Scan(&user.Name, &user.Host); err != nil {
			return nil, err
		}
		users = append(users, user)
	}

	return users, rows.Err()
}

func (r *MySQL) Databases(ctx context.Context) ([]Database, error) {
	query := `
        SELECT
            SCHEMA_NAME,
            DEFAULT_CHARACTER_SET_NAME
        FROM INFORMATION_SCHEMA.SCHEMATA
        WHERE SCHEMA_NAME NOT IN ('information_schema', 'performance_schema', 'mysql', 'sys')
    `

	rows, err := r.Query(ctx, query)
	if err != nil {
		return nil, err
	}
	defer func(rows *sql.Rows) { _ = rows.Close() }(rows)

	var databases []Database
	for rows.Next() {
		var db Database
		if err = rows.Scan(&db.Name, &db.CharSet); err != nil {
			return nil, err
		}
		databases = append(databases, db)
	}

	if err = rows.Err(); err != nil {
		return nil, err
	}

	return databases, nil
}
