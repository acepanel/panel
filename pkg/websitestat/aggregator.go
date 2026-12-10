package websitestat

import (
	"hash/maphash"
	"maps"
	"runtime"
	"slices"
	"sync"
	"sync/atomic"
	"time"

	"github.com/samber/lo"
)

// Aggregator 内存聚合器，将日志条目聚合为站点统计快照
type Aggregator struct {
	mu   sync.Mutex
	days map[string]map[string]*siteDay // date -> site -> stats
	seed maphash.Seed

	// 错误日志缓冲
	errBuf []*ErrorEntry

	// 可配置上限
	ErrBufMaxSize int  // 错误缓冲最大条目数，默认 10000
	UVMaxKeys     int  // 每站每天 UV 去重 set 上限，默认 1000000
	IPMaxKeys     int  // 每站每天 IP 去重 set 上限，默认 500000
	DetailMaxKeys int  // 详细统计（蜘蛛/客户端/IP/URI）每站每天最大条目数，默认 50000
	BodyEnabled   bool // 是否记录错误请求体，默认 false

	// 实时统计（滑动窗口 60 秒）
	rtSlots [60]rtSlot
}

type siteDay struct {
	total *bucket
	hours [24]*bucket

	// 详细统计（增量计数器，DrainDetailStats 后清空）
	spiderCounts map[string]uint64       // spider_name → requests
	clientCounts map[string]*ClientCount // "browser|os" → count
	ipCounts     map[string]*IPCount     // ip → count
	uriCounts    map[string]*URICount    // uri → count
}

// bucket 全天或某一小时尚未落库的计数，Counters 的 UV、IP 恒为 0，快照时由去重集合算出
type bucket struct {
	Counters
	ips map[uint64]struct{}
	uvs map[uint64]struct{}

	// commit 后记录 set 大小，用于计算增量
	lastUVCount, lastIPCount uint64
}

type rtSlot struct {
	sec         atomic.Int64
	bandwidth   atomic.Uint64
	bandwidthIn atomic.Uint64
	requests    atomic.Uint64
}

// NewAggregator 创建聚合器实例
func NewAggregator() *Aggregator {
	return &Aggregator{
		days:          make(map[string]map[string]*siteDay),
		seed:          maphash.MakeSeed(),
		ErrBufMaxSize: 10000,
		UVMaxKeys:     1000000,
		IPMaxKeys:     500000,
		DetailMaxKeys: 50000,
		BodyEnabled:   false,
	}
}

func newSiteDay() *siteDay {
	return &siteDay{
		total:        newBucket(),
		spiderCounts: make(map[string]uint64),
		clientCounts: make(map[string]*ClientCount),
		ipCounts:     make(map[string]*IPCount),
		uriCounts:    make(map[string]*URICount),
	}
}

func newBucket() *bucket {
	return &bucket{
		ips: make(map[uint64]struct{}),
		uvs: make(map[uint64]struct{}),
	}
}

// Record 记录一条访问日志
func (a *Aggregator) Record(entry *LogEntry) {
	now := time.Now()
	today := now.Format(time.DateOnly)
	hour := now.Hour()

	// 锁外预计算 CPU 密集操作
	spiderName, browser, os := classifyUA(entry.UA)
	// 去重集合只存 64 位哈希，存原文时大流量站点一天要多占几十 MB
	uvKey := maphash.Comparable(a.seed, [2]string{entry.IP, entry.UA})
	ipKey := maphash.String(a.seed, entry.IP)
	delta := entry.counters(spiderName != "")
	isStatic := isStaticResource(entry.URI)
	clientKey := browser + "|" + os

	a.mu.Lock()

	sites, ok := a.days[today]
	if !ok {
		sites = make(map[string]*siteDay)
		a.days[today] = sites
	}

	sd, ok := sites[entry.Site]
	if !ok {
		sd = newSiteDay()
		sites[entry.Site] = sd
	}

	// 确保小时桶已初始化
	hb := sd.hours[hour]
	if hb == nil {
		hb = newBucket()
		sd.hours[hour] = hb
	}

	sd.total.record(delta, uvKey, ipKey, a.UVMaxKeys, a.IPMaxKeys)
	hb.record(delta, uvKey, ipKey, a.UVMaxKeys, a.IPMaxKeys)

	// 详细统计只算非静态资源，客户端（浏览器/OS）只算非蜘蛛请求
	if !isStatic {
		if spiderName != "" {
			sd.spiderCounts[spiderName]++
		} else if cc, exists := sd.clientCounts[clientKey]; exists {
			cc.Requests++
		} else if len(sd.clientCounts) < a.DetailMaxKeys {
			sd.clientCounts[clientKey] = &ClientCount{Requests: 1}
		}

		if ic, exists := sd.ipCounts[entry.IP]; exists {
			ic.Requests++
			ic.Bandwidth += entry.Bytes
		} else if len(sd.ipCounts) < a.DetailMaxKeys {
			sd.ipCounts[entry.IP] = &IPCount{Requests: 1, Bandwidth: entry.Bytes}
		}

		if uc, exists := sd.uriCounts[entry.URI]; exists {
			uc.Requests++
			uc.Bandwidth += entry.Bytes
			uc.Errors += delta.Errors
			uc.RequestTimeSum += delta.RequestTimeSum
			uc.RequestTimeCount += delta.RequestTimeCount
		} else if len(sd.uriCounts) < a.DetailMaxKeys {
			sd.uriCounts[entry.URI] = &URICount{
				Requests:         1,
				Bandwidth:        entry.Bytes,
				Errors:           delta.Errors,
				RequestTimeSum:   delta.RequestTimeSum,
				RequestTimeCount: delta.RequestTimeCount,
			}
		}
	}

	// 错误日志详细记录
	if delta.Errors > 0 && !isStatic && len(a.errBuf) < a.ErrBufMaxSize {
		errEntry := &ErrorEntry{
			Site:   entry.Site,
			URI:    entry.URI,
			Method: entry.Method,
			IP:     entry.IP,
			UA:     entry.UA,
			Status: entry.Status,
		}
		if a.BodyEnabled {
			errEntry.Body = entry.Body
		}
		a.errBuf = append(a.errBuf, errEntry)
	}

	a.mu.Unlock()

	// 实时统计（无锁原子写入）
	a.addRealtime(now.Unix(), entry.Bytes, entry.ReqLength)
}

// SiteStats 返回各站点自上次刷新以来的未刷新增量（用于实时展示叠加到 DB 数据上）
func (a *Aggregator) SiteStats() map[string]*SiteSnapshot {
	a.mu.Lock()
	defer a.mu.Unlock()

	today := time.Now().Format(time.DateOnly)
	sites := a.days[today]
	if len(sites) == 0 {
		return map[string]*SiteSnapshot{}
	}

	result := make(map[string]*SiteSnapshot, len(sites))
	for name, sd := range sites {
		result[name] = sd.snapshot()
	}
	return result
}

// DrainSnapshot 返回自上次 drain 以来的增量快照
// 返回 commit 函数，调用方写库成功后必须调用 commit 来消费已快照的增量
// 若写库失败不调用 commit，数据保留在内存中，下次 drain 会再次包含
func (a *Aggregator) DrainSnapshot() (snapshotsByDate map[string]map[string]*SiteSnapshot, commit func()) {
	a.mu.Lock()
	defer a.mu.Unlock()

	snapshotsByDate = make(map[string]map[string]*SiteSnapshot, len(a.days))
	for date, sites := range a.days {
		snapshots := make(map[string]*SiteSnapshot, len(sites))
		for name, sd := range sites {
			snapshots[name] = sd.snapshot()
		}
		snapshotsByDate[date] = snapshots
	}

	commit = func() {
		a.mu.Lock()
		defer a.mu.Unlock()

		for date, snapshots := range snapshotsByDate {
			sites, ok := a.days[date]
			if !ok {
				continue
			}
			for name, snap := range snapshots {
				if sd, ok := sites[name]; ok {
					sd.commit(snap)
				}
			}
		}

		a.gcDrainedPastDaysLocked()
	}

	return snapshotsByDate, commit
}

// DrainDetailStats 导出详细统计增量（蜘蛛/客户端/IP/URI）
// 返回 commit 函数，调用方写库成功后必须调用 commit 来清空计数器
func (a *Aggregator) DrainDetailStats() (detailsByDate map[string]map[string]*SiteDetailSnapshot, commit func()) {
	a.mu.Lock()
	defer a.mu.Unlock()

	detailsByDate = make(map[string]map[string]*SiteDetailSnapshot, len(a.days))
	for date, sites := range a.days {
		details := make(map[string]*SiteDetailSnapshot, len(sites))
		for name, sd := range sites {
			// 连计数一起复制，避免共享引用被后续写入污染
			details[name] = &SiteDetailSnapshot{
				Spiders: maps.Clone(sd.spiderCounts),
				Clients: lo.MapValues(sd.clientCounts, func(c *ClientCount, _ string) *ClientCount { return new(*c) }),
				IPs:     lo.MapValues(sd.ipCounts, func(c *IPCount, _ string) *IPCount { return new(*c) }),
				URIs:    lo.MapValues(sd.uriCounts, func(c *URICount, _ string) *URICount { return new(*c) }),
			}
		}
		detailsByDate[date] = details
	}

	commit = func() {
		a.mu.Lock()
		defer a.mu.Unlock()
		for date, details := range detailsByDate {
			sites, ok := a.days[date]
			if !ok {
				continue
			}
			for name, snap := range details {
				sd, ok := sites[name]
				if !ok {
					continue
				}
				for spider, requests := range snap.Spiders {
					if cur := sd.spiderCounts[spider]; cur <= requests {
						delete(sd.spiderCounts, spider)
					} else {
						sd.spiderCounts[spider] = cur - requests
					}
				}
				for key, cc := range snap.Clients {
					if cur, exists := sd.clientCounts[key]; exists {
						if cur.Requests <= cc.Requests {
							delete(sd.clientCounts, key)
						} else {
							cur.Requests -= cc.Requests
						}
					}
				}
				for ip, ic := range snap.IPs {
					if cur, exists := sd.ipCounts[ip]; exists {
						cur.Requests = saturatingSub(cur.Requests, ic.Requests)
						cur.Bandwidth = saturatingSub(cur.Bandwidth, ic.Bandwidth)
						if *cur == (IPCount{}) {
							delete(sd.ipCounts, ip)
						}
					}
				}
				for uri, uc := range snap.URIs {
					if cur, exists := sd.uriCounts[uri]; exists {
						cur.Requests = saturatingSub(cur.Requests, uc.Requests)
						cur.Bandwidth = saturatingSub(cur.Bandwidth, uc.Bandwidth)
						cur.Errors = saturatingSub(cur.Errors, uc.Errors)
						cur.RequestTimeSum = saturatingSub(cur.RequestTimeSum, uc.RequestTimeSum)
						cur.RequestTimeCount = saturatingSub(cur.RequestTimeCount, uc.RequestTimeCount)
						if *cur == (URICount{}) {
							delete(sd.uriCounts, uri)
						}
					}
				}
			}
		}
		a.gcDrainedPastDaysLocked()
	}

	return detailsByDate, commit
}

// DrainErrors 取出错误缓冲快照
// 返回 commit 函数，写库成功后调用以移除已消费的条目
func (a *Aggregator) DrainErrors() (entries []*ErrorEntry, commit func()) {
	a.mu.Lock()
	// 在这里压掉删站留下的空位：调用方取下一份快照前，上一份已提交或放弃
	a.errBuf = slices.DeleteFunc(a.errBuf, func(entry *ErrorEntry) bool { return entry == nil })
	n := len(a.errBuf)
	entries = slices.Clone(a.errBuf)
	a.mu.Unlock()

	commit = func() {
		a.mu.Lock()
		defer a.mu.Unlock()
		// 只移除已快照的前 n 条，保留期间新增的
		if n >= len(a.errBuf) {
			a.errBuf = nil
		} else {
			a.errBuf = a.errBuf[n:]
		}
	}
	return entries, commit
}

// Reset 清空所有内存聚合数据（配合 DB 清空使用）
func (a *Aggregator) Reset() {
	a.mu.Lock()
	defer a.mu.Unlock()

	a.days = make(map[string]map[string]*siteDay)
	a.errBuf = nil
}

// DeleteSite 丢弃站点尚未落库的内存数据（配合删除站点使用），同名站点重建后从零开始计数
func (a *Aggregator) DeleteSite(site string) {
	a.RetainSites(func(s string) bool { return s != site })
}

// RetainSites 只保留 keep 返回 true 的站点，其余站点尚未落库的内存数据全部丢弃
func (a *Aggregator) RetainSites(keep func(site string) bool) {
	a.mu.Lock()
	defer a.mu.Unlock()

	for _, sites := range a.days {
		maps.DeleteFunc(sites, func(site string, _ *siteDay) bool { return !keep(site) })
	}
	// 只置空不移除：进行中的 DrainErrors 提交时按条数截断，移除会让新到的条目被误删
	for i, entry := range a.errBuf {
		if entry != nil && !keep(entry.Site) {
			a.errBuf[i] = nil
		}
	}
}

// Realtime 返回最近一段时间的实时流量和 RPS
func (a *Aggregator) Realtime() RealtimeStats {
	now := time.Now().Unix()

	var totalBw, totalBwIn, totalReq uint64
	var count int64
	// 统计最近 5 秒（排除当前秒）
	for i := int64(1); i <= 5; i++ {
		sec := now - i
		idx := ((sec % 60) + 60) % 60
		// 校验槽位秒戳，只读取确实属于目标秒的数据
		if a.rtSlots[idx].sec.Load() == sec {
			totalBw += a.rtSlots[idx].bandwidth.Load()
			totalBwIn += a.rtSlots[idx].bandwidthIn.Load()
			totalReq += a.rtSlots[idx].requests.Load()
			count++
		}
	}

	if count == 0 {
		return RealtimeStats{}
	}

	return RealtimeStats{
		Bandwidth:   float64(totalBw) / float64(count),
		BandwidthIn: float64(totalBwIn) / float64(count),
		RPS:         float64(totalReq) / float64(count),
	}
}

// gcDrainedPastDaysLocked 清理已经完全刷盘的历史日期桶
func (a *Aggregator) gcDrainedPastDaysLocked() {
	today := time.Now().Format(time.DateOnly)
	for date, sites := range a.days {
		if date == today {
			continue
		}
		canDrop := true
		for _, sd := range sites {
			if sd.hasPending() {
				canDrop = false
				break
			}
		}
		if canDrop {
			delete(a.days, date)
		}
	}
}

// addRealtime 写入实时槽位，保证秒切换时不会因清零覆盖并发写入
func (a *Aggregator) addRealtime(sec int64, bytes, bytesIn uint64) {
	idx := sec % 60
	slot := &a.rtSlots[idx]
	initMark := -sec

	for {
		cur := slot.sec.Load()
		if cur == sec {
			slot.bandwidth.Add(bytes)
			slot.bandwidthIn.Add(bytesIn)
			slot.requests.Add(1)
			return
		}

		// 其他协程正在初始化当前秒槽位，等待其完成
		if cur == initMark || cur < 0 {
			runtime.Gosched()
			continue
		}

		// 抢到初始化权后，先清零，再发布秒戳，最后写入当前请求
		if slot.sec.CompareAndSwap(cur, initMark) {
			slot.bandwidth.Store(0)
			slot.bandwidthIn.Store(0)
			slot.requests.Store(0)
			slot.sec.Store(sec)
			slot.bandwidth.Add(bytes)
			slot.bandwidthIn.Add(bytesIn)
			slot.requests.Add(1)
			return
		}
	}
}

// snapshot 从 siteDay 生成增量快照
func (sd *siteDay) snapshot() *SiteSnapshot {
	snap := &SiteSnapshot{Counters: sd.total.snapshot()}
	for h, hb := range sd.hours {
		if hb != nil {
			snap.Hours[h] = &HourSnapshot{Counters: hb.snapshot()}
		}
	}
	return snap
}

// commit 减去已落库的快照
func (sd *siteDay) commit(snap *SiteSnapshot) {
	sd.total.commit(snap.Counters)
	for h, hs := range snap.Hours {
		if hb := sd.hours[h]; hb != nil && hs != nil {
			hb.commit(hs.Counters)
		}
	}
}

// hasPending 判断站点是否仍有未落库增量
func (sd *siteDay) hasPending() bool {
	if sd.total.Counters != (Counters{}) {
		return true
	}
	for _, hb := range sd.hours {
		if hb != nil && hb.Counters != (Counters{}) {
			return true
		}
	}
	return len(sd.spiderCounts) > 0 || len(sd.clientCounts) > 0 || len(sd.ipCounts) > 0 || len(sd.uriCounts) > 0
}

// record 累加一条日志的计数，UV、IP 去重集合超限后不再插入
func (b *bucket) record(delta Counters, uvKey, ipKey uint64, uvMaxKeys, ipMaxKeys int) {
	b.Add(delta)
	if len(b.uvs) < uvMaxKeys {
		b.uvs[uvKey] = struct{}{}
	}
	if len(b.ips) < ipMaxKeys {
		b.ips[ipKey] = struct{}{}
	}
}

// snapshot 返回自上次 commit 以来的增量
func (b *bucket) snapshot() Counters {
	c := b.Counters
	c.UV = uint64(len(b.uvs)) - b.lastUVCount
	c.IP = uint64(len(b.ips)) - b.lastIPCount
	return c
}

// commit 减去已快照的增量，保留快照后新到的数据
func (b *bucket) commit(snap Counters) {
	b.sub(snap)
	b.lastUVCount = cappedAdd(b.lastUVCount, snap.UV, uint64(len(b.uvs)))
	b.lastIPCount = cappedAdd(b.lastIPCount, snap.IP, uint64(len(b.ips)))
}

// saturatingSub 无符号减法（防止下溢）
func saturatingSub(v, sub uint64) uint64 {
	if v <= sub {
		return 0
	}
	return v - sub
}

// cappedAdd 累加后不超过 cap
func cappedAdd(v, add, maxVal uint64) uint64 {
	if v >= maxVal {
		return maxVal
	}
	if add > maxVal-v {
		return maxVal
	}
	return v + add
}
