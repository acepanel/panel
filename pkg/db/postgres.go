package db

import (
	"context"
	"database/sql"
	"errors"
	"fmt"
	"slices"
	"strings"

	"github.com/lib/pq"
	"github.com/samber/lo"
)

type Postgres struct {
	db       *sql.DB
	username string
	password string
	address  string
	port     uint
	tls      TLSMode
}

func NewPostgres(
	ctx context.Context,
	username, password, address string,
	port uint,
	mode TLSMode,
	database ...string,
) (*Postgres, error) {
	dbname := "postgres"
	if len(database) > 0 && database[0] != "" {
		dbname = database[0]
	}
	if username == "" && password == "" {
		username = "postgres"
	}
	db, err := sql.Open("postgres", postgresDSN(username, password, address, port, dbname, mode))
	if err != nil {
		return nil, fmt.Errorf("init postgres connection failed: %w", err)
	}
	if err = db.PingContext(ctx); err != nil {
		_ = db.Close()
		return nil, fmt.Errorf("connect to postgres failed: %w", err)
	}
	return &Postgres{db: db, username: username, password: password, address: address, port: port, tls: mode}, nil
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
	_, err := r.Exec(ctx, "CREATE DATABASE "+pq.QuoteIdentifier(name))
	return err
}

func (r *Postgres) DatabaseDrop(ctx context.Context, name string) error {
	_, err := r.Exec(ctx, "DROP DATABASE IF EXISTS "+pq.QuoteIdentifier(name))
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
	_, err := r.Exec(ctx, "COMMENT ON DATABASE "+pq.QuoteIdentifier(name)+" IS "+pq.QuoteLiteral(comment))
	return err
}

// DatabaseOwner 修改库的属主，不改库内已有对象的属主
func (r *Postgres) DatabaseOwner(ctx context.Context, database, owner string) error {
	_, err := r.Exec(ctx, "ALTER DATABASE "+pq.QuoteIdentifier(database)+" OWNER TO "+pq.QuoteIdentifier(owner))
	return err
}

func (r *Postgres) UserCreate(ctx context.Context, user User, password string) error {
	_, err := r.Exec(ctx, "CREATE USER "+pq.QuoteIdentifier(user.Name)+" WITH PASSWORD "+pq.QuoteLiteral(password))
	return err
}

// UserDrop 逐库移交并清理账号的对象后删除角色
func (r *Postgres) UserDrop(ctx context.Context, user User) error {
	// 角色不存在时 REASSIGN OWNED 会报错
	var exists bool
	if err := r.QueryRow(ctx, "SELECT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = $1)", user.Name).Scan(&exists); err != nil || !exists {
		return err
	}

	// -2 表示 DROP DATABASE 中断留下的无效库
	rows, err := r.Query(ctx, "SELECT datname FROM pg_database WHERE datallowconn AND datconnlimit <> -2")
	if err != nil {
		return err
	}
	defer func(rows *sql.Rows) { _ = rows.Close() }(rows)
	var databases []string
	for rows.Next() {
		var name string
		if err = rows.Scan(&name); err != nil {
			return err
		}
		databases = append(databases, name)
	}
	if err = rows.Err(); err != nil {
		return err
	}

	// 连不上的库跳过，DROP ROLE 失败时一并返回连接错误
	var unreachable []error
	for _, database := range databases {
		conn, connErr := NewPostgres(ctx, r.username, r.password, r.address, r.port, r.tls, database)
		if connErr != nil {
			unreachable = append(unreachable, connErr)
			continue
		}
		err = conn.disown(ctx, user)
		conn.Close()
		if err != nil {
			return err
		}
	}

	if _, err = r.Exec(ctx, "DROP ROLE "+pq.QuoteIdentifier(user.Name)); err != nil {
		return errors.Join(append([]error{err}, unreachable...)...)
	}
	return nil
}

// disown 移交账号在当前库的对象并清除其权限
func (r *Postgres) disown(ctx context.Context, user User) error {
	// REASSIGN OWNED 与 DROP OWNED 只作用于当前库
	name := pq.QuoteIdentifier(user.Name)
	if _, err := r.Exec(ctx, "REASSIGN OWNED BY "+name+" TO CURRENT_USER"); err != nil {
		return err
	}
	_, err := r.Exec(ctx, "DROP OWNED BY "+name)
	return err
}

func (r *Postgres) UserPassword(ctx context.Context, user User, password string) error {
	_, err := r.Exec(ctx, "ALTER USER "+pq.QuoteIdentifier(user.Name)+" WITH PASSWORD "+pq.QuoteLiteral(password))
	return err
}

// UserStates 返回各账号的现状，与 users 等长同序
func (r *Postgres) UserStates(ctx context.Context, users []User) ([]UserState, error) {
	states := make([]UserState, len(users))
	if len(users) == 0 {
		return states, nil
	}
	names := pq.Array(lo.Uniq(lo.Map(users, func(user User, _ int) string { return user.Name })))

	// PostgreSQL 16 起同一成员关系可有多个授予者，需去重
	rows, err := r.Query(ctx, `
		SELECT r.rolname, r.rolsuper, r.rolcreatedb, r.rolcreaterole,
			ARRAY(SELECT DISTINCT g.rolname::text FROM pg_auth_members m JOIN pg_roles g ON g.oid = m.roleid WHERE m.member = r.oid ORDER BY 1)
		FROM pg_roles r
		WHERE r.rolname = ANY($1)`, names)
	if err != nil {
		return nil, err
	}
	defer func(rows *sql.Rows) { _ = rows.Close() }(rows)
	roles := make(map[string]postgresRole)
	for rows.Next() {
		var name string
		var role postgresRole
		if err = rows.Scan(&name, &role.super, &role.createDB, &role.createRole, (*pq.StringArray)(&role.memberOf)); err != nil {
			return nil, err
		}
		roles[name] = role
	}
	if err = rows.Err(); err != nil {
		return nil, err
	}

	rows, err = r.Query(ctx, `
		SELECT r.rolname, d.datname
		FROM pg_database d JOIN pg_roles r ON r.oid = d.datdba
		WHERE NOT d.datistemplate AND d.datname <> 'postgres' AND r.rolname = ANY($1)
		ORDER BY d.datname`, names)
	if err != nil {
		return nil, err
	}
	defer func(rows *sql.Rows) { _ = rows.Close() }(rows)
	owned := make(map[string][]string)
	for rows.Next() {
		var name, database string
		if err = rows.Scan(&name, &database); err != nil {
			return nil, err
		}
		owned[name] = append(owned[name], database)
	}
	if err = rows.Err(); err != nil {
		return nil, err
	}

	for i, user := range users {
		role, exists := roles[user.Name]
		states[i] = UserState{Exists: exists, Owned: owned[user.Name], Others: role.others()}
	}
	return states, nil
}

// Users 返回可管理的账号，不含引导超级用户
func (r *Postgres) Users(ctx context.Context) ([]User, error) {
	// 10 是引导超级用户的固定 OID，名称不一定是 postgres
	rows, err := r.Query(ctx, "SELECT rolname FROM pg_roles WHERE rolcanlogin AND oid <> 10")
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

// postgresRole pg_roles 中的角色属性
type postgresRole struct {
	super      bool
	createDB   bool
	createRole bool
	memberOf   []string
}

// others 返回面板不管理的角色属性和所属角色
func (r postgresRole) others() []string {
	var others []string
	if r.super {
		others = append(others, "SUPERUSER")
	}
	if r.createDB {
		others = append(others, "CREATEDB")
	}
	if r.createRole {
		others = append(others, "CREATEROLE")
	}
	for _, role := range r.memberOf {
		others = append(others, "MEMBER OF "+role)
	}
	return others
}

func postgresDSN(username, password, address string, port uint, dbname string, mode TLSMode) string {
	dsnEscaper := strings.NewReplacer(`\`, `\\`, `'`, `\'`)

	ssl := map[TLSMode]string{
		TLSDisabled:   "sslmode=disable",
		TLSVerify:     "sslmode=verify-full sslrootcert=system",
		TLSSkipVerify: "sslmode=require",
	}[mode]
	dsn := fmt.Sprintf(`host='%s' port=%d user='%s' dbname='%s' %s connect_timeout=5`, dsnEscaper.Replace(address), port, dsnEscaper.Replace(username), dsnEscaper.Replace(dbname), ssl)
	if password != "" {
		dsn += ` password='` + dsnEscaper.Replace(password) + `'`
	}
	return dsn
}
