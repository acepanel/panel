package db

import (
	"bytes"
	"cmp"
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"net/url"
	"os/exec"
	"slices"
	"strings"

	"github.com/samber/lo"

	"github.com/acepanel/panel/v3/pkg/shell"
)

// mongoSystemDatabases MongoDB 自带的库：不列出、不新建，其上的 dbOwner 不算面板授权
var mongoSystemDatabases = []string{"admin", "config", "local"}

// MongoDB 通过 mongosh CLI 操作 MongoDB，面板管理的账号一律建在 admin 库
type MongoDB struct {
	username string
	password string
	address  string // host:port
}

// mongoUser getUsers 返回的一个账号，只取用到的字段
type mongoUser struct {
	User  string      `json:"user"`
	Roles []mongoRole `json:"roles"`
}

type mongoRole struct {
	Role string `json:"role"`
	DB   string `json:"db"`
}

// NewMongoDB 只记下连接参数，不建连也不探测；username 为空时不带凭据连接
func NewMongoDB(username, password, address string) *MongoDB {
	return &MongoDB{
		username: username,
		password: password,
		address:  address,
	}
}

func (r *MongoDB) Close() {}

func (r *MongoDB) Ping(ctx context.Context) error {
	_, err := r.Eval(ctx, `db.runCommand({ping: 1})`)
	return err
}

// Databases 获取数据库列表，不含系统库
func (r *MongoDB) Databases(ctx context.Context) ([]Database, error) {
	raw, err := r.Eval(ctx, `db.adminCommand({listDatabases: 1, nameOnly: true}).databases.map(d => d.name)`)
	if err != nil {
		return nil, err
	}

	var names []string
	if err = json.Unmarshal(raw, &names); err != nil {
		return nil, fmt.Errorf("failed to parse databases: %w", err)
	}

	names = lo.Without(names, mongoSystemDatabases...)
	return lo.Map(names, func(name string, _ int) Database { return Database{Name: name} }), nil
}

// DatabaseCreate 通过建集合显式建库；createCollection 对已有的集合不报错，所以先查库是否已存在
func (r *MongoDB) DatabaseCreate(ctx context.Context, name string) error {
	_, err := r.Eval(ctx, `((name, system) => {
		if (system.includes(name) || db.adminCommand({listDatabases: 1, nameOnly: true, filter: {name: name}}).databases.length > 0) throw new Error('database ' + name + ' already exists');
		return db.getSiblingDB(name).createCollection('_init');
	})(%s, %s)`, name, mongoSystemDatabases)
	return err
}

// DatabaseDrop 删除数据库，库不存在时什么都不做
func (r *MongoDB) DatabaseDrop(ctx context.Context, name string) error {
	_, err := r.Eval(ctx, `db.getSiblingDB(%s).dropDatabase()`, name)
	return err
}

// Users 获取 admin 库里的账号
func (r *MongoDB) Users(ctx context.Context) ([]User, error) {
	users, err := r.users(ctx)
	if err != nil {
		return nil, err
	}

	return lo.Map(users, func(user mongoUser, _ int) User { return User{Name: user.User} }), nil
}

// UserCreate 在 admin 库建一个不带角色的账号，已存在时报错
func (r *MongoDB) UserCreate(ctx context.Context, user User, password string) error {
	_, err := r.Eval(ctx, `db.createUser({user: %s, pwd: %s, roles: []})`, user.Name, password)
	return err
}

func (r *MongoDB) UserPassword(ctx context.Context, user User, password string) error {
	_, err := r.Eval(ctx, `db.changeUserPassword(%s, %s)`, user.Name, password)
	return err
}

// UserDrop 删除账号，账号不存在时什么都不做
func (r *MongoDB) UserDrop(ctx context.Context, user User) error {
	_, err := r.Eval(ctx, `(name => db.getUser(name) && db.dropUser(name))(%s)`, user.Name)
	return err
}

// UserStates 读回各账号的现状，返回值与 users 等长同序
func (r *MongoDB) UserStates(ctx context.Context, users []User) ([]UserState, error) {
	all, err := r.users(ctx)
	if err != nil {
		return nil, err
	}

	states := make([]UserState, len(users))
	for i, user := range users {
		if found, ok := lo.Find(all, func(item mongoUser) bool { return item.User == user.Name }); ok {
			states[i] = found.state()
		}
	}

	return states, nil
}

// Grant 授予该库的 dbOwner 角色，重复授予不报错
func (r *MongoDB) Grant(ctx context.Context, user User, database string) error {
	_, err := r.Eval(ctx, `db.grantRolesToUser(%s, [{role: 'dbOwner', db: %s}])`, user.Name, database)
	return err
}

// Revoke 只收回该库的 dbOwner 角色，没有时什么都不做，其它角色不动
func (r *MongoDB) Revoke(ctx context.Context, user User, database string) error {
	_, err := r.Eval(ctx, `db.revokeRolesFromUser(%s, [{role: 'dbOwner', db: %s}])`, user.Name, database)
	return err
}

// users 读 admin 库里的全部账号与角色
func (r *MongoDB) users(ctx context.Context) ([]mongoUser, error) {
	raw, err := r.Eval(ctx, `db.getUsers().users.map(u => ({user: u.user, roles: u.roles}))`)
	if err != nil {
		return nil, err
	}

	var users []mongoUser
	if err = json.Unmarshal(raw, &users); err != nil {
		return nil, fmt.Errorf("failed to parse users: %w", err)
	}

	return users, nil
}

// state 非系统库上的 dbOwner 是面板授权，其余角色写成“角色@库”原样列出
func (u mongoUser) state() UserState {
	state := UserState{Exists: true}
	for _, role := range u.Roles {
		if role.Role == "dbOwner" && !slices.Contains(mongoSystemDatabases, role.DB) {
			state.Granted = append(state.Granted, role.DB)
		} else {
			state.Others = append(state.Others, role.Role+"@"+role.DB)
		}
	}

	return state
}

// Eval 在 admin 库上对一个表达式求值，返回结果的 relaxed EJSON；args 按 JSON 字面量填进 format，ctx 取消时终止进程
func (r *MongoDB) Eval(ctx context.Context, format string, args ...any) (json.RawMessage, error) {
	expr, err := r.script(format, args...)
	if err != nil {
		return nil, err
	}
	// 脚本自己接住异常，结果或错误都打印成最后一行信封，凭据只在连接串里，不会进错误
	eval := `try { print(EJSON.stringify({ok: 1, result: (` + expr + `)}, {relaxed: true})) } catch (e) { print(EJSON.stringify({ok: 0, error: String(e && e.message || e)})) }`

	var stdout, stderr bytes.Buffer
	cmd := shell.Command(ctx, "mongosh", "--quiet", "--norc", "--eval", eval, r.uri())
	cmd.Stdout = &stdout
	cmd.Stderr = &stderr
	if err = cmd.Run(); errors.Is(err, exec.ErrNotFound) {
		return nil, errors.New("mongosh is not installed")
	}

	return r.result(stdout.String(), stderr.String(), err)
}

// result 解析 mongosh 输出最后一行的信封；没有信封时多半是连接或认证在脚本运行前就失败了，取输出的最后一个非空行作原因
func (r *MongoDB) result(stdout, stderr string, err error) (json.RawMessage, error) {
	var envelope struct {
		OK     *int            `json:"ok"`
		Result json.RawMessage `json:"result"`
		Error  string          `json:"error"`
	}
	if json.Unmarshal([]byte(r.lastLine(stdout)), &envelope) == nil && envelope.OK != nil {
		if *envelope.OK == 0 {
			return nil, errors.New("mongosh: " + envelope.Error)
		}
		return envelope.Result, nil
	}

	if reason := cmp.Or(r.lastLine(stderr), r.lastLine(stdout)); reason != "" {
		return nil, errors.New("mongosh: " + reason)
	}
	if err != nil {
		return nil, fmt.Errorf("mongosh: %w", err)
	}

	return nil, errors.New("mongosh: no result")
}

func (r *MongoDB) lastLine(output string) string {
	lines := strings.Split(strings.TrimSpace(output), "\n")
	return strings.TrimSpace(lines[len(lines)-1])
}

// uri 连接串指向 admin 库，脚本里的 db 就是账号所在的库；serverSelectionTimeoutMS 限制建连耗时，避免不可达地址长时间挂起
func (r *MongoDB) uri() string {
	uri := url.URL{
		Scheme:   "mongodb",
		Host:     r.address,
		Path:     "/admin",
		RawQuery: "serverSelectionTimeoutMS=10000",
	}
	if r.username != "" {
		uri.User = url.UserPassword(r.username, r.password)
	}

	return uri.String()
}

// script 把 args 按 JSON 字面量填进 format，名字与密码里的引号、反斜杠不会把脚本截断
func (r *MongoDB) script(format string, args ...any) (string, error) {
	literals := make([]any, 0, len(args))
	for _, arg := range args {
		literal, err := json.Marshal(arg)
		if err != nil {
			return "", err
		}
		literals = append(literals, string(literal))
	}

	return fmt.Sprintf(format, literals...), nil
}
