package db

import (
	"context"
	"encoding/json"
	"fmt"
	"strings"

	"resty.dev/v3"
)

// ClickHouse 通过 HTTP API 操作 ClickHouse
type ClickHouse struct {
	client   *resty.Client
	username string
	password string
}

// NewClickHouse 创建 ClickHouse 连接（HTTP API）
func NewClickHouse(ctx context.Context, username, password, address string) (*ClickHouse, error) {
	client := resty.New()
	client.SetBaseURL("http://" + address)
	client.SetTimeout(10 * 1000 * 1000 * 1000) // 10s

	ch := &ClickHouse{
		client:   client,
		username: username,
		password: password,
	}

	// 测试连接
	if _, err := ch.exec(ctx, "SELECT 1"); err != nil {
		_ = client.Close()
		return nil, fmt.Errorf("connect to clickhouse failed: %w", err)
	}

	return ch, nil
}

func (r *ClickHouse) Close() {
	_ = r.client.Close()
}

func (r *ClickHouse) DatabaseCreate(ctx context.Context, name string) error {
	name = strings.ReplaceAll(name, "`", "``")
	_, err := r.exec(ctx, fmt.Sprintf("CREATE DATABASE `%s`", name))
	return err
}

func (r *ClickHouse) DatabaseDrop(ctx context.Context, name string) error {
	name = strings.ReplaceAll(name, "`", "``")
	_, err := r.exec(ctx, fmt.Sprintf("DROP DATABASE IF EXISTS `%s`", name))
	return err
}

func (r *ClickHouse) UserCreate(ctx context.Context, user User, password string) error {
	name := strings.ReplaceAll(user.Name, "`", "``")
	_, err := r.exec(ctx, fmt.Sprintf("CREATE USER `%s` IDENTIFIED BY %s", name, r.literal(password)))
	return err
}

func (r *ClickHouse) UserDrop(ctx context.Context, user User) error {
	name := strings.ReplaceAll(user.Name, "`", "``")
	_, err := r.exec(ctx, fmt.Sprintf("DROP USER IF EXISTS `%s`", name))
	return err
}

func (r *ClickHouse) UserPassword(ctx context.Context, user User, password string) error {
	name := strings.ReplaceAll(user.Name, "`", "``")
	_, err := r.exec(ctx, fmt.Sprintf("ALTER USER `%s` IDENTIFIED BY %s", name, r.literal(password)))
	return err
}

// UserStates 读回各账号的现状，返回值与 users 等长同序
func (r *ClickHouse) UserStates(ctx context.Context, users []User) ([]UserState, error) {
	states := make([]UserState, 0, len(users))
	for _, user := range users {
		granted, err := r.granted(ctx, user)
		if err != nil {
			return nil, err
		}
		states = append(states, UserState{Exists: true, Granted: granted})
	}
	return states, nil
}

// granted SHOW GRANTS 里出现在 ON 子句中的库
func (r *ClickHouse) granted(ctx context.Context, user User) ([]string, error) {
	name := strings.ReplaceAll(user.Name, "`", "``")
	result, err := r.exec(ctx, fmt.Sprintf("SHOW GRANTS FOR `%s`", name))
	if err != nil {
		return nil, err
	}

	var databases []string
	for line := range strings.SplitSeq(result, "\n") {
		line = strings.TrimSpace(line)
		if line == "" {
			continue
		}
		// 解析 GRANT ALL ON database.* TO user 格式
		if idx := strings.Index(line, " ON "); idx != -1 {
			rest := line[idx+4:]
			if before, _, ok := strings.Cut(rest, "."); ok {
				dbName := strings.Trim(before, "`")
				if dbName != "" && dbName != "*" {
					databases = append(databases, dbName)
				}
			}
		}
	}

	return databases, nil
}

func (r *ClickHouse) Grant(ctx context.Context, user User, database string) error {
	name := strings.ReplaceAll(user.Name, "`", "``")
	database = strings.ReplaceAll(database, "`", "``")
	_, err := r.exec(ctx, fmt.Sprintf("GRANT ALL ON `%s`.* TO `%s`", database, name))
	return err
}

func (r *ClickHouse) Revoke(ctx context.Context, user User, database string) error {
	name := strings.ReplaceAll(user.Name, "`", "``")
	database = strings.ReplaceAll(database, "`", "``")
	_, err := r.exec(ctx, fmt.Sprintf("REVOKE ALL ON `%s`.* FROM `%s`", database, name))
	return err
}

// Users 面板可管理的账号，不含只读存储（配置文件、LDAP）里改不了也删不掉的账号
func (r *ClickHouse) Users(ctx context.Context) ([]User, error) {
	var rows []struct {
		Name string `json:"name"`
	}
	if err := r.query(ctx, "SELECT name FROM system.users WHERE storage NOT IN ('users_xml', 'users.xml', 'ldap')", &rows); err != nil {
		return nil, err
	}

	users := make([]User, 0, len(rows))
	for _, row := range rows {
		users = append(users, User{Name: row.Name})
	}
	return users, nil
}

func (r *ClickHouse) Databases(ctx context.Context) ([]Database, error) {
	var rows []struct {
		Name string `json:"name"`
	}
	if err := r.query(ctx, "SELECT name FROM system.databases WHERE name NOT IN ('system', 'INFORMATION_SCHEMA', 'information_schema')", &rows); err != nil {
		return nil, err
	}

	databases := make([]Database, 0, len(rows))
	for _, row := range rows {
		databases = append(databases, Database{Name: row.Name})
	}
	return databases, nil
}

// query 执行只读语句，结果按 JSON 解码进 rows 指向的切片
func (r *ClickHouse) query(ctx context.Context, query string, rows any) error {
	// 不用 SETTINGS 把 JSONEachRow 改成数组：readonly=1 的账号不能改任何设置
	result, err := r.exec(ctx, query+" FORMAT JSON")
	if err != nil {
		return err
	}
	return json.Unmarshal([]byte(result), &struct {
		Data any `json:"data"`
	}{rows})
}

// literal 写成字符串字面量，引擎按反斜杠转义解析
func (r *ClickHouse) literal(value string) string {
	return "'" + strings.NewReplacer(`\`, `\\`, `'`, `\'`).Replace(value) + "'"
}

// exec 通过 HTTP API 执行 SQL
func (r *ClickHouse) exec(ctx context.Context, query string) (string, error) {
	// 凭据放请求头：放查询参数时连接失败的报错会带出整个 URL
	resp, err := r.client.R().
		SetContext(ctx).
		SetHeader("X-ClickHouse-User", r.username).
		SetHeader("X-ClickHouse-Key", r.password).
		SetBody(query).
		Post("/")
	if err != nil {
		return "", fmt.Errorf("clickhouse query failed: %w", err)
	}
	if resp.StatusCode() != 200 {
		return "", fmt.Errorf("clickhouse query error: %s", strings.TrimSpace(resp.String()))
	}
	return resp.String(), nil
}
