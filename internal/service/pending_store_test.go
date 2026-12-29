package service

import (
	"sync"
	"sync/atomic"
	"testing"
	"testing/synctest"
	"time"

	"github.com/libtnb/assert/check"
	"github.com/libtnb/assert/must"
)

func TestPendingStoreTakesOnce(t *testing.T) {
	store := newPendingStore[string](nil)
	id, ok := store.Put("value")
	must.True(t, ok)

	value, ok := store.Take(id)
	check.True(t, ok)
	check.Equal(t, value, "value")

	_, ok = store.Take(id)
	check.False(t, ok)
	_, ok = store.Take("")
	check.False(t, ok)
}

func TestPendingStoreConcurrentTake(t *testing.T) {
	store := newPendingStore[string](nil)
	id, ok := store.Put("value")
	must.True(t, ok)
	var taken atomic.Int32
	var wg sync.WaitGroup
	for range 16 {
		wg.Go(func() {
			if _, ok := store.Take(id); ok {
				taken.Add(1)
			}
		})
	}
	wg.Wait()
	check.Equal(t, taken.Load(), int32(1))
	store.mu.Lock()
	check.Zero(t, store.order.Len())
	store.mu.Unlock()
}

func TestPendingStoreExpires(t *testing.T) {
	synctest.Test(t, func(t *testing.T) {
		store := newPendingStore(func(value []byte) { clear(value) })
		head, ok := store.Put([]byte{3})
		must.True(t, ok)
		first, second := []byte{1}, []byte{2}
		id, ok := store.Put(first)
		must.True(t, ok)
		time.Sleep(time.Minute)
		middle, ok := store.Put([]byte{4})
		must.True(t, ok)
		_, ok = store.Put(second)
		must.True(t, ok)
		for _, key := range []string{head, middle} {
			_, ok = store.Take(key)
			check.True(t, ok)
		}
		store.mu.Lock()
		check.Equal(t, store.order.Len(), 2)
		store.mu.Unlock()

		time.Sleep(pendingTTL - time.Minute)
		synctest.Wait()
		check.Zero(t, first[0])
		check.Equal(t, second[0], byte(2))
		_, ok = store.Take(id)
		check.False(t, ok)

		time.Sleep(time.Minute)
		synctest.Wait()
		check.Zero(t, second[0])
		check.Empty(t, store.entries)
		check.Nil(t, store.timer)
	})
}

func TestPendingStoreLimit(t *testing.T) {
	synctest.Test(t, func(t *testing.T) {
		store := newPendingStore(func(value []byte) { clear(value) })
		for range pendingLimit {
			_, ok := store.Put([]byte{1})
			must.True(t, ok)
		}
		rejected := []byte{2}
		_, ok := store.Put(rejected)
		check.False(t, ok)
		check.Zero(t, rejected[0])

		time.Sleep(pendingTTL)
		synctest.Wait()
		_, ok = store.Put([]byte{3})
		check.True(t, ok)
		store.mu.Lock()
		check.Equal(t, len(store.entries), 1)
		store.mu.Unlock()
	})
}
