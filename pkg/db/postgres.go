package db

import (
	"context"
	"database/sql"
	"fmt"
	"slices"
	"strings"

	_ "github.com/lib/pq"
)

type Postgres struct {
	db       *sql.DB
	username string
}

func NewPostgres(
	ctx context.Context,
	username, password, address string,
	port uint,
	database ...string,
) (*Postgres, error) {
	dbname := "postgres"
	if len(database) > 0 && database[0] != "" {
		dbname = database[0]
	}
	if username == "" && password == "" {
		username = "postgres"
	}
	db, err := sql.Open("postgres", postgresDSN(username, password, address, port, dbname))
	if err != nil {
		return nil, fmt.Errorf("init postgres connection failed: %w", err)
	}
	if err = db.PingContext(ctx); err != nil {
		_ = db.Close()
		return nil, fmt.Errorf("connect to postgres failed: %w", err)
	}
	return &Postgres{db: db, username: username}, nil
}

func (r *Postgres) Close() {
	_ = r.db.Close()
}

func (r *Postgres) Query(ctx context.Context, query string, args ...any) (*sql.Rows, error) {
	return r.db.QueryContext(ctx, query, args...)
}

func (r *Postgres) QueryRow(ctx context.Context, query string, args ...any) *sql.Row {
	return r.db.QueryRowContext(ctx, query, args...)
}

func (r *Postgres) Exec(ctx context.Context, query string, args ...any) (sql.Result, error) {
	return r.db.ExecContext(ctx, query, args...)
}

func (r *Postgres) DatabaseCreate(ctx context.Context, name string) error {
	name = strings.ReplaceAll(name, `"`, `""`)
	_, err := r.Exec(ctx, fmt.Sprintf(`CREATE DATABASE "%s"`, name))
	return err
}

func (r *Postgres) DatabaseDrop(ctx context.Context, name string) error {
	name = strings.ReplaceAll(name, `"`, `""`)
	_, err := r.Exec(ctx, fmt.Sprintf(`DROP DATABASE IF EXISTS "%s"`, name))
	return err
}

func (r *Postgres) DatabaseExists(ctx context.Context, name string) (bool, error) {
	var count int
	if err := r.QueryRow(ctx, "SELECT COUNT(*) FROM pg_database WHERE datname = $1", name).Scan(&count); err != nil {
		return false, err
	}
	return count > 0, nil
}

func (r *Postgres) DatabaseComment(ctx context.Context, name, comment string) error {
	name = strings.ReplaceAll(name, `"`, `""`)
	_, err := r.Exec(ctx, fmt.Sprintf(`COMMENT ON DATABASE "%s" IS '%s'`, name, comment))
	return err
}

func (r *Postgres) UserCreate(ctx context.Context, user User, password string) error {
	name := strings.ReplaceAll(user.Name, `"`, `""`)
	_, err := r.Exec(ctx, fmt.Sprintf(`CREATE USER "%s" WITH PASSWORD '%s'`, name, password))
	if err != nil {
		return err
	}

	return nil
}

func (r *Postgres) UserDrop(ctx context.Context, user User) error {
	// 角色不存在时 REASSIGN OWNED 会报错，而删除以不存在为目标态
	var exists bool
	if err := r.QueryRow(ctx, "SELECT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = $1)", user.Name).Scan(&exists); err != nil || !exists {
		return err
	}

	// PostgreSQL 中，如果用户拥有数据库对象或权限，直接 DROP USER 会失败
	// 必须先转移所有权并撤销权限
	name := strings.ReplaceAll(user.Name, `"`, `""`)
	username := strings.ReplaceAll(r.username, `"`, `""`)
	if _, err := r.Exec(ctx, fmt.Sprintf(`REASSIGN OWNED BY "%s" TO "%s"`, name, username)); err != nil {
		return err
	}
	if _, err := r.Exec(ctx, fmt.Sprintf(`DROP OWNED BY "%s"`, name)); err != nil {
		return err
	}
	_, err := r.Exec(ctx, fmt.Sprintf(`DROP USER IF EXISTS "%s"`, name))
	if err != nil {
		return err
	}

	return nil
}

func (r *Postgres) UserPassword(ctx context.Context, user User, password string) error {
	name := strings.ReplaceAll(user.Name, `"`, `""`)
	_, err := r.Exec(ctx, fmt.Sprintf(`ALTER USER "%s" WITH PASSWORD '%s'`, name, password))
	return err
}

// UserStates 读回各账号的现状，返回值与 users 等长同序；它是属主的库暂时也放在 Granted
func (r *Postgres) UserStates(ctx context.Context, users []User) ([]UserState, error) {
	states := make([]UserState, 0, len(users))
	for _, user := range users {
		owned, err := r.owned(ctx, user)
		if err != nil {
			return nil, err
		}
		states = append(states, UserState{Exists: true, Granted: owned})
	}
	return states, nil
}

// owned 账号是属主的库
func (r *Postgres) owned(ctx context.Context, user User) ([]string, error) {
	query := `
        SELECT d.datname
        FROM pg_catalog.pg_database d
        JOIN pg_catalog.pg_roles r ON d.datdba = r.oid
        WHERE r.rolname = $1
        AND d.datistemplate = false
        AND d.datname NOT IN ('template0', 'template1', 'postgres')
        ORDER BY d.datname;
    `

	rows, err := r.Query(ctx, query, user.Name)
	if err != nil {
		return nil, err
	}
	defer func(rows *sql.Rows) { _ = rows.Close() }(rows)

	var databases []string

	for rows.Next() {
		var dbName string
		if err = rows.Scan(&dbName); err != nil {
			return nil, err
		}
		databases = append(databases, dbName)
	}

	if err = rows.Err(); err != nil {
		return nil, err
	}

	return databases, nil
}

func (r *Postgres) Grant(ctx context.Context, user User, database string) error {
	name := strings.ReplaceAll(user.Name, `"`, `""`)
	database = strings.ReplaceAll(database, `"`, `""`)
	if _, err := r.Exec(ctx, fmt.Sprintf(`ALTER DATABASE "%s" OWNER TO "%s"`, database, name)); err != nil {
		return err
	}
	if _, err := r.Exec(ctx, fmt.Sprintf(`GRANT ALL PRIVILEGES ON DATABASE "%s" TO "%s"`, database, name)); err != nil {
		return err
	}

	return nil
}

func (r *Postgres) Revoke(ctx context.Context, user User, database string) error {
	name := strings.ReplaceAll(user.Name, `"`, `""`)
	database = strings.ReplaceAll(database, `"`, `""`)
	_, err := r.Exec(ctx, fmt.Sprintf(`REVOKE ALL PRIVILEGES ON DATABASE "%s" FROM "%s"`, database, name))
	return err
}

// Users 面板可管理的账号，不含系统账号
func (r *Postgres) Users(ctx context.Context) ([]User, error) {
	rows, err := r.Query(ctx, "SELECT rolname FROM pg_roles WHERE rolcanlogin AND rolname <> 'postgres'")
	if err != nil {
		return nil, err
	}
	defer func(rows *sql.Rows) { _ = rows.Close() }(rows)

	var users []User
	for rows.Next() {
		var user User
		if err = rows.Scan(&user.Name); err != nil {
			return nil, err
		}
		users = append(users, user)
	}

	return users, rows.Err()
}

func (r *Postgres) Databases(ctx context.Context) ([]Database, error) {
	query := `
        SELECT 
            d.datname, 
            pg_catalog.pg_get_userbyid(d.datdba), 
            pg_catalog.pg_encoding_to_char(d.encoding),
            COALESCE(pg_catalog.shobj_description(d.oid, 'pg_database'), '')
        FROM pg_catalog.pg_database d
        WHERE datistemplate = false;
    `
	rows, err := r.Query(ctx, query)
	if err != nil {
		return nil, err
	}
	defer func(rows *sql.Rows) { _ = rows.Close() }(rows)

	var databases []Database
	for rows.Next() {
		var db Database
		if err := rows.Scan(&db.Name, &db.Owner, &db.CharSet, &db.Comment); err != nil {
			return nil, err
		}
		if slices.Contains([]string{"template0", "template1", "postgres"}, db.Name) {
			continue
		}
		databases = append(databases, db)
	}

	return databases, rows.Err()
}

func postgresDSN(username, password, address string, port uint, dbname string) string {
	// dsnEscaper 转义 DSN 引号值里的反斜杠和单引号
	dsnEscaper := strings.NewReplacer(`\`, `\\`, `'`, `\'`)

	// connect_timeout 限制建连耗时，避免不可达地址阻塞调用方
	dsn := fmt.Sprintf(`host=%s port=%d user='%s' dbname='%s' sslmode=disable connect_timeout=5`, address, port, dsnEscaper.Replace(username), dsnEscaper.Replace(dbname))
	if password != "" {
		dsn += ` password='` + dsnEscaper.Replace(password) + `'`
	}
	return dsn
}
