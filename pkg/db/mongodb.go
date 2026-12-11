package db

import (
	"bytes"
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"net/url"
	"strings"

	"github.com/acepanel/panel/v3/pkg/shell"
)

// MongoDB 通过 mongosh CLI 操作 MongoDB
type MongoDB struct {
	username string
	password string
	address  string // host:port
}

// NewMongoDB 创建 MongoDB 连接
func NewMongoDB(ctx context.Context, username, password, address string) (*MongoDB, error) {
	m := &MongoDB{
		username: username,
		password: password,
		address:  address,
	}

	if err := m.Ping(ctx); err != nil {
		return nil, fmt.Errorf("connect to mongodb failed: %w", err)
	}

	return m, nil
}

func (r *MongoDB) Close() {}

func (r *MongoDB) Ping(ctx context.Context) error {
	_, err := r.mongosh(ctx, `db.runCommand({ping:1})`)
	return err
}

// DatabaseCreate 创建数据库（MongoDB 通过创建集合来显式创建数据库）
func (r *MongoDB) DatabaseCreate(ctx context.Context, name string) error {
	_, err := r.mongosh(ctx, `db.getSiblingDB(%s).createCollection('_init')`, name)
	return err
}

// DatabaseDrop 删除数据库
func (r *MongoDB) DatabaseDrop(ctx context.Context, name string) error {
	_, err := r.mongosh(ctx, `db.getSiblingDB(%s).dropDatabase()`, name)
	return err
}

// Databases 获取数据库列表
func (r *MongoDB) Databases(ctx context.Context) ([]Database, error) {
	raw, err := r.mongosh(ctx, `JSON.stringify(db.adminCommand({listDatabases:1,nameOnly:true}))`)
	if err != nil {
		return nil, err
	}

	var result struct {
		Databases []struct {
			Name string `json:"name"`
		} `json:"databases"`
	}
	if err = json.Unmarshal([]byte(raw), &result); err != nil {
		return nil, fmt.Errorf("failed to parse databases: %w", err)
	}

	var databases []Database
	for _, db := range result.Databases {
		if db.Name == "admin" || db.Name == "config" || db.Name == "local" {
			continue
		}
		databases = append(databases, Database{Name: db.Name})
	}

	return databases, nil
}

// mongosh 执行 mongosh 命令，ctx 取消时终止进程；args 填进 format 的 %s
func (r *MongoDB) mongosh(ctx context.Context, format string, args ...string) (string, error) {
	eval, err := r.script(format, args...)
	if err != nil {
		return "", err
	}

	// serverSelectionTimeoutMS 限制建连耗时，避免不可达地址长时间挂起
	uri := url.URL{
		Scheme:   "mongodb",
		User:     url.UserPassword(r.username, r.password),
		Host:     r.address,
		Path:     "/admin",
		RawQuery: "serverSelectionTimeoutMS=10000",
	}
	var stdout, stderr bytes.Buffer
	cmd := shell.Command(ctx, "mongosh", "--quiet", "--eval", eval, uri.String())
	cmd.Stdout = &stdout
	cmd.Stderr = &stderr
	if err = cmd.Run(); err != nil {
		// 命令行里带着密码，报错只取 mongosh 写到 stderr 的原因
		reason := strings.TrimSpace(stderr.String())
		if reason == "" {
			reason = err.Error()
		}
		return "", errors.New("mongosh error: " + reason)
	}

	return strings.TrimSpace(stdout.String()), nil
}

// script 把 args 按 JS 字符串字面量填进 format，名字与密码里的引号、反斜杠不会把脚本截断
func (r *MongoDB) script(format string, args ...string) (string, error) {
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
