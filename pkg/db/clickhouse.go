package db

import (
	"cmp"
	"context"
	"encoding/base64"
	"encoding/json"
	"fmt"
	"slices"
	"strings"

	"github.com/samber/lo"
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

// clickhouseGrant system.grants 的一行；老版本没有 access_object、is_wildcard 列，解码后为零值
type clickhouseGrant struct {
	UserName        string  `json:"user_name"`
	AccessType      string  `json:"access_type"`
	AccessObject    string  `json:"access_object"`
	Database        *string `json:"database"`
	Table           *string `json:"table"`
	Column          *string `json:"column"`
	IsPartialRevoke uint8   `json:"is_partial_revoke"`
	GrantOption     uint8   `json:"grant_option"`
	IsWildcard      uint8   `json:"is_wildcard"` // 没有这一列的版本上，通配授权 db*.* 与对库 db 的授权分不开
}

// level 库级直授的行返回它的库，全局、表级、列级、撤销和通配的行返回 false
func (g clickhouseGrant) level() (string, bool) {
	if g.Database == nil || g.Table != nil || g.IsPartialRevoke == 1 || g.IsWildcard == 1 {
		return "", false
	}
	return *g.Database, true
}

// target 授权对象，写成 GRANT 语句里 ON 之后的样子
func (g clickhouseGrant) target() string {
	if g.AccessObject != "" {
		return g.AccessObject
	}
	database, table := lo.FromPtrOr(g.Database, "*"), lo.FromPtrOr(g.Table, "*")
	if g.IsWildcard == 1 {
		if g.Table != nil {
			table += "*"
		} else {
			database += "*"
		}
	}
	return database + "." + table
}

// clickhouseUserState 从一个账号直授的 system.grants 行和它的角色里分出面板授权的库与其余授权
func clickhouseUserState(grants []clickhouseGrant, roles []string) (granted, others []string) {
	global := make(map[string]bool)
	levels := make(map[string]map[string]bool)
	revoked := make(map[string]bool)
	var databases []string
	for _, grant := range grants {
		if grant.IsPartialRevoke == 1 {
			revoked[lo.FromPtr(grant.Database)] = true
			continue
		}
		// 全局已有的权限不会在库级再出现一遍，判定时要算上
		if grant.Database == nil {
			global[grant.AccessType] = true
			continue
		}
		if database, ok := grant.level(); ok {
			if levels[database] == nil {
				levels[database] = make(map[string]bool)
				databases = append(databases, database)
			}
			levels[database][grant.AccessType] = true
		}
	}
	// 引擎不保存 ALL，库级 ALL 读回的是随版本增减的清单，只认各版本都有的几项；全局授的 CREATE、DROP 读回是上级节点
	for _, database := range databases {
		has := func(types ...string) bool {
			return lo.SomeBy(types, func(typ string) bool { return levels[database][typ] || global[typ] })
		}
		// TRUNCATE、OPTIMIZE 让全局已有前四项时库上零星的直授不算面板授权，六项全在全局时仍会误判
		if !revoked[database] && has("SELECT") && has("INSERT") && has("CREATE TABLE", "CREATE") && has("DROP TABLE", "DROP") && has("TRUNCATE") && has("OPTIMIZE") {
			granted = append(granted, database)
		}
	}

	// 其余各行按对象和授撤合并，写成 SHOW GRANTS 的说法
	type group struct {
		revoke, grantOption bool
		target              string
	}
	type privilege struct {
		access  string
		columns []string
	}
	var order []group
	privileges := make(map[group][]privilege)
	for _, grant := range grants {
		if database, ok := grant.level(); ok && slices.Contains(granted, database) {
			continue
		}
		key := group{revoke: grant.IsPartialRevoke == 1, grantOption: grant.GrantOption == 1, target: grant.target()}
		list, ok := privileges[key]
		if !ok {
			order = append(order, key)
		}
		// 同一权限的各列是相邻的几行，并成一项
		if last := len(list) - 1; grant.Column != nil && last >= 0 && list[last].access == grant.AccessType && list[last].columns != nil {
			list[last].columns = append(list[last].columns, *grant.Column)
			continue
		}
		item := privilege{access: grant.AccessType}
		if grant.Column != nil {
			item.columns = []string{*grant.Column}
		}
		privileges[key] = append(list, item)
	}
	for _, key := range order {
		text := strings.Join(lo.Map(privileges[key], func(item privilege, _ int) string {
			if item.columns == nil {
				return item.access
			}
			return item.access + "(" + strings.Join(item.columns, ", ") + ")"
		}), ", ") + " ON " + key.target
		switch {
		case key.revoke && key.grantOption:
			text = "REVOKE GRANT OPTION FOR " + text
		case key.revoke:
			text = "REVOKE " + text
		case key.grantOption:
			text += " WITH GRANT OPTION"
		}
		others = append(others, text)
	}
	for _, role := range roles {
		others = append(others, "ROLE "+role)
	}

	return granted, others
}

// UserStates 读回各账号的现状，返回值与 users 等长同序；引擎里已没有的账号 Exists 为 false
func (r *ClickHouse) UserStates(ctx context.Context, users []User) ([]UserState, error) {
	states := make([]UserState, len(users))
	if len(users) == 0 {
		return states, nil
	}
	names := strings.Join(lo.Uniq(lo.Map(users, func(user User, _ int) string { return r.literal(user.Name) })), ", ")

	var accounts []struct {
		Name string `json:"name"`
	}
	if err := r.query(ctx, "SELECT name FROM system.users WHERE name IN ("+names+")", &accounts); err != nil {
		return nil, err
	}
	// 不同版本的列不一样，取全部列按名字解码
	var grants []clickhouseGrant
	if err := r.query(ctx, "SELECT * FROM system.grants WHERE user_name IN ("+names+")", &grants); err != nil {
		return nil, err
	}
	var roles []struct {
		UserName string `json:"user_name"`
		Role     string `json:"granted_role_name"`
	}
	if err := r.query(ctx, "SELECT user_name, granted_role_name FROM system.role_grants WHERE user_name IN ("+names+")", &roles); err != nil {
		return nil, err
	}

	existing := make(map[string]bool, len(accounts))
	for _, account := range accounts {
		existing[account.Name] = true
	}
	rolesOf := make(map[string][]string)
	for _, role := range roles {
		rolesOf[role.UserName] = append(rolesOf[role.UserName], role.Role)
	}
	grantsOf := lo.GroupBy(grants, func(grant clickhouseGrant) string { return grant.UserName })
	for i, user := range users {
		granted, others := clickhouseUserState(grantsOf[user.Name], rolesOf[user.Name])
		states[i] = UserState{Exists: existing[user.Name], Granted: granted, Others: others}
	}
	return states, nil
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
	// 凭据走 Basic 认证：放查询参数时连接失败的报错会带出整个 URL，放自定义请求头时密码首尾的空白会丢
	resp, err := r.client.R().
		SetContext(ctx).
		SetHeader("Authorization", "Basic "+base64.StdEncoding.EncodeToString([]byte(cmp.Or(r.username, "default")+":"+r.password))).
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
