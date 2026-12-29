package service

import (
	"container/list"
	"crypto/rand"
	"sync"
	"time"
)

const (
	// pendingTTL 暂存项的有效期
	pendingTTL = 5 * time.Minute
	// pendingLimit 暂存项的数量上限
	pendingLimit = 10000
)

type pendingEntry[T any] struct {
	value   T
	expires time.Time
	node    *list.Element
}

// pendingStore 登录过程中一次性使用的内存暂存区
type pendingStore[T any] struct {
	mu      sync.Mutex
	entries map[string]pendingEntry[T]
	order   list.List // 有效期固定，插入顺序即过期顺序
	discard func(T)
	timer   *time.Timer
}

func newPendingStore[T any](discard func(T)) *pendingStore[T] {
	if discard == nil {
		discard = func(T) {}
	}
	return &pendingStore[T]{entries: make(map[string]pendingEntry[T]), discard: discard}
}

// Put 存入一项并返回取回它的句柄，存满时返回 false
func (s *pendingStore[T]) Put(value T) (string, bool) {
	id := rand.Text()
	s.mu.Lock()
	defer s.mu.Unlock()

	now := time.Now()
	s.sweep(now)
	if len(s.entries) >= pendingLimit {
		s.discard(value)
		return "", false
	}

	s.entries[id] = pendingEntry[T]{value: value, expires: now.Add(pendingTTL), node: s.order.PushBack(id)}
	if s.timer == nil {
		s.timer = time.AfterFunc(pendingTTL, s.expire)
	}
	return id, true
}

// Take 取出并删除一项，成功时由调用方清理
func (s *pendingStore[T]) Take(id string) (T, bool) {
	s.mu.Lock()
	defer s.mu.Unlock()

	s.sweep(time.Now())
	entry, ok := s.entries[id]
	if ok {
		delete(s.entries, id)
		s.order.Remove(entry.node)
	}
	return entry.value, ok
}

// 即使没有后续请求，也要在到期时清理未使用的密钥
func (s *pendingStore[T]) expire() {
	s.mu.Lock()
	defer s.mu.Unlock()

	next := s.sweep(time.Now())
	if next.IsZero() {
		s.timer = nil
		return
	}
	s.timer.Reset(time.Until(next))
}

// sweep 删除过期项并返回下一次到期时间，调用方持有锁
func (s *pendingStore[T]) sweep(now time.Time) time.Time {
	for s.order.Len() > 0 {
		id := s.order.Front().Value.(string) //nolint:forcetypeassert
		entry := s.entries[id]
		if now.Before(entry.expires) {
			return entry.expires
		}
		delete(s.entries, id)
		s.order.Remove(entry.node)
		s.discard(entry.value)
	}
	return time.Time{}
}
