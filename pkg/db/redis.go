package db

import (
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"strings"
	"time"

	"github.com/gomodule/redigo/redis"
	"github.com/samber/lo"
)

type Redis struct {
	conn redis.Conn
}

func NewRedis(ctx context.Context, username, password, address string, mode TLSMode) (*Redis, error) {
	conn, err := redis.DialContext(ctx, "tcp", address,
		redis.DialUseTLS(mode != TLSDisabled),
		redis.DialTLSSkipVerify(mode == TLSSkipVerify),
		redis.DialUsername(username),
		redis.DialPassword(password),
		redis.DialConnectTimeout(5*time.Second),
		redis.DialReadTimeout(10*time.Second),
		redis.DialWriteTimeout(10*time.Second),
	)
	if err != nil {
		return nil, err
	}

	return &Redis{conn: conn}, nil
}

func (r *Redis) Close() {
	_ = r.conn.Close()
}

func (r *Redis) Exec(command string, args ...any) (any, error) {
	return r.conn.Do(command, args...)
}

// DatabaseCount 返回数据库数量
func (r *Redis) DatabaseCount() (int, error) {
	values, err := redis.Strings(r.conn.Do("CONFIG", "GET", "databases"))
	if err != nil {
		return 0, err
	}
	if len(values) < 2 {
		return 16, nil // 默认 16 个数据库
	}
	var count int
	if _, err = fmt.Sscanf(values[1], "%d", &count); err != nil {
		return 16, nil //nolint:nilerr
	}
	return count, nil
}

func (r *Redis) Select(db int) error {
	_, err := r.conn.Do("SELECT", db)
	return err
}

// Search 分页搜索匹配的 key
func (r *Redis) Search(pattern string, page, pageSize int) ([]RedisKV, int, error) {
	start := (page - 1) * pageSize
	end := start + pageSize

	// 不过滤时总数取 DBSIZE，只扫到当前页末尾
	matchAll := pattern == "" || pattern == "*"
	keys, err := r.scanKeys(pattern, lo.Ternary(matchAll, end, 0))
	if err != nil {
		return nil, 0, err
	}
	total := len(keys)
	if matchAll {
		if total, err = redis.Int(r.conn.Do("DBSIZE")); err != nil {
			return nil, 0, err
		}
	}

	if start >= len(keys) {
		return []RedisKV{}, total, nil
	}
	end = min(end, len(keys))

	// 只取元信息，跳过扫描后已删除的 key
	result := make([]RedisKV, 0, end-start)
	for _, key := range keys[start:end] {
		kv := RedisKV{Key: key}
		r.fillKeyMeta(&kv)
		if kv.Type == "" || kv.Type == "none" {
			continue
		}
		result = append(result, kv)
	}

	return result, total, nil
}

// Get 返回单个 key 的元信息和值
func (r *Redis) Get(key string) (*RedisKV, error) {
	keyType, err := redis.String(r.conn.Do("TYPE", key))
	if err != nil {
		return nil, fmt.Errorf("key not found: %w", err)
	}
	if keyType == "none" {
		return nil, errors.New("key not found")
	}

	kv := &RedisKV{Key: key, Type: keyType}
	r.fillKeyMeta(kv)
	if err = r.fillKeyValue(kv); err != nil {
		return nil, err
	}
	return kv, nil
}

func (r *Redis) Del(keys ...string) error {
	args := lo.Map(keys, func(key string, _ int) any { return key })
	_, err := r.conn.Do("DEL", args...)
	return err
}

// Expire 设置 key 的 TTL，ttl <= 0 时移除过期时间
func (r *Redis) Expire(key string, ttl int64) error {
	// EXPIRE 的超时不是正数时 Redis 会直接删除 key
	if ttl <= 0 {
		_, err := r.conn.Do("PERSIST", key)
		return err
	}
	_, err := r.conn.Do("EXPIRE", key, ttl)
	return err
}

func (r *Redis) Rename(oldKey, newKey string) error {
	_, err := r.conn.Do("RENAME", oldKey, newKey)
	return err
}

// SetKey 按类型创建或覆盖 key
func (r *Redis) SetKey(key, value, keyType string, ttl int64) error {
	// 先写临时键再改名，写入失败时原值不变；用哈希标签与原键保持同槽
	tag := lo.Ternary(strings.Contains(key, "{"), key, "{"+key+"}")
	temp := fmt.Sprintf("%s:%d", tag, time.Now().UnixNano())
	args := []any{temp}
	var command string
	switch keyType {
	case "string":
		command, args = "SET", append(args, value)
	case "list", "set":
		command = lo.Ternary(keyType == "list", "RPUSH", "SADD")
		var items []string
		if err := json.Unmarshal([]byte(value), &items); err != nil {
			return fmt.Errorf("%s value must be JSON array: %w", keyType, err)
		}
		args = append(args, lo.ToAnySlice(items)...)
	case "zset":
		command = "ZADD"
		var members map[string]string
		if err := json.Unmarshal([]byte(value), &members); err != nil {
			return fmt.Errorf("zset value must be JSON object {member: score}: %w", err)
		}
		for member, score := range members {
			args = append(args, score, member)
		}
	case "hash":
		command = "HSET"
		var fields map[string]string
		if err := json.Unmarshal([]byte(value), &fields); err != nil {
			return fmt.Errorf("hash value must be JSON object: %w", err)
		}
		for field, val := range fields {
			args = append(args, field, val)
		}
	default:
		return fmt.Errorf("unsupported type: %s", keyType)
	}

	// 集合类型为空时键不存在
	if len(args) == 1 {
		_, err := r.conn.Do("DEL", key)
		return err
	}

	if _, err := r.conn.Do(command, args...); err != nil {
		return err
	}
	if ttl > 0 {
		if _, err := r.conn.Do("EXPIRE", temp, ttl); err != nil {
			_, _ = r.conn.Do("DEL", temp)
			return err
		}
	}
	if _, err := r.conn.Do("RENAME", temp, key); err != nil {
		_, _ = r.conn.Do("DEL", temp)
		return err
	}
	return nil
}

func (r *Redis) Clear() error {
	_, err := r.conn.Do("FLUSHDB")
	return err
}

// scanKeys 用 SCAN 遍历 key，limit > 0 时扫够即停
func (r *Redis) scanKeys(pattern string, limit int) ([]string, error) {
	var keys []string
	cursor := 0
	args := []any{cursor, "COUNT", 1000}
	if pattern != "" && pattern != "*" {
		args = []any{cursor, "MATCH", pattern, "COUNT", 1000}
	}
	for {
		args[0] = cursor
		values, err := redis.Values(r.conn.Do("SCAN", args...))
		if err != nil {
			return nil, fmt.Errorf("failed to SCAN: %w", err)
		}
		var batch []string
		if _, err = redis.Scan(values, &cursor, &batch); err != nil {
			return nil, fmt.Errorf("failed to parse SCAN result: %w", err)
		}
		keys = append(keys, batch...)
		if cursor == 0 || (limit > 0 && len(keys) >= limit) {
			break
		}
	}
	return keys, nil
}

// fillKeyMeta 填充 key 的类型、TTL 和大小
func (r *Redis) fillKeyMeta(kv *RedisKV) {
	if kv.Type == "" {
		kv.Type, _ = redis.String(r.conn.Do("TYPE", kv.Key))
	}
	ttl, err := redis.Int64(r.conn.Do("TTL", kv.Key))
	if err == nil {
		kv.TTL = ttl
	}
	memory, err := redis.Int64(r.conn.Do("MEMORY", "USAGE", kv.Key))
	if err == nil {
		kv.Size = memory
	}
}

// fillKeyValue 填充 key 的长度和值，超长的值不取回
func (r *Redis) fillKeyValue(kv *RedisKV) error {
	redisLengthCommands := map[string]string{
		"string": "STRLEN",
		"list":   "LLEN",
		"set":    "SCARD",
		"zset":   "ZCARD",
		"hash":   "HLEN",
	}

	lengthCommand, ok := redisLengthCommands[kv.Type]
	if !ok {
		return fmt.Errorf("unsupported type: %s", kv.Type)
	}

	var err error
	if kv.Length, err = redis.Int64(r.conn.Do(lengthCommand, kv.Key)); err != nil {
		return err
	}
	if kv.Length > 5000 {
		kv.Truncated = true
		return nil
	}

	var value any
	switch kv.Type {
	case "string":
		kv.Value, err = redis.String(r.conn.Do("GET", kv.Key))
		return err
	case "list":
		value, err = redis.Strings(r.conn.Do("LRANGE", kv.Key, 0, -1))
	case "set":
		value, err = redis.Strings(r.conn.Do("SMEMBERS", kv.Key))
	case "zset":
		value, err = redis.StringMap(r.conn.Do("ZRANGE", kv.Key, 0, -1, "WITHSCORES"))
	case "hash":
		value, err = redis.StringMap(r.conn.Do("HGETALL", kv.Key))
	}
	if err != nil {
		return err
	}
	encoded, err := json.Marshal(value)
	if err != nil {
		return err
	}
	kv.Value = string(encoded)
	return nil
}

type RedisKV struct {
	Key       string `json:"key"`
	Value     string `json:"value"` // 仅 Get 填充
	Type      string `json:"type"`
	Size      int64  `json:"size"`
	Length    int64  `json:"length"` // 仅 Get 填充
	TTL       int64  `json:"ttl"`
	Truncated bool   `json:"truncated"` // 值过长未取回，Value 为空
}
