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

// Aggregator 将日志条目聚合为站点统计
type Aggregator struct {
	mu   sync.Mutex
	days map[string]map[string]*siteDay // 日期 -> 站点 -> 统计
	seed maphash.Seed

	errBuf []*ErrorEntry

	// 可配置上限
	ErrBufMaxSize int
	UVMaxKeys     int  // 每站每天的 UV 去重上限
	IPMaxKeys     int  // 每站每天的 IP 去重上限
	DetailMaxKeys int  // 每站每天各项详细统计的条目上限
	BodyEnabled   bool // 记录错误请求体

	// 60 秒滑动窗口的实时统计
	rtSlots [60]rtSlot
}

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

// Record 记录一条访问日志
func (a *Aggregator) Record(entry *LogEntry) {
	now := time.Now()
	today := now.Format(time.DateOnly)
	hour := now.Hour()

	// 锁外预计算 CPU 密集操作
	spiderName, browser, os := classifyUA(entry.UA)
	// 去重集合只存 64 位哈希以节省内存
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

	hb := sd.hours[hour]
	if hb == nil {
		hb = newBucket()
		sd.hours[hour] = hb
	}

	sd.total.record(delta, uvKey, ipKey, a.UVMaxKeys, a.IPMaxKeys)
	hb.record(delta, uvKey, ipKey, a.UVMaxKeys, a.IPMaxKeys)

	// 详细统计不含静态资源，客户端统计不含蜘蛛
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

	a.addRealtime(now.Unix(), entry.Bytes, entry.ReqLength)
}

// SiteStats 返回今日各站点尚未落库的增量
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

// DrainSnapshot 返回增量快照及其提交函数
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

// DrainDetailStats 返回详细统计增量及提交函数
func (a *Aggregator) DrainDetailStats() (detailsByDate map[string]map[string]*SiteDetailSnapshot, commit func()) {
	a.mu.Lock()
	defer a.mu.Unlock()

	detailsByDate = make(map[string]map[string]*SiteDetailSnapshot, len(a.days))
	for date, sites := range a.days {
		details := make(map[string]*SiteDetailSnapshot, len(sites))
		for name, sd := range sites {
			// 深拷贝计数，避免与后续写入共享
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

// DrainErrors 返回错误缓冲快照及提交函数
func (a *Aggregator) DrainErrors() (entries []*ErrorEntry, commit func()) {
	a.mu.Lock()
	// 压掉删站留下的空位，上一份快照已了结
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

// Reset 清空全部内存数据
func (a *Aggregator) Reset() {
	a.mu.Lock()
	defer a.mu.Unlock()

	a.days = make(map[string]map[string]*siteDay)
	a.errBuf = nil
}

// DeleteSite 丢弃站点尚未落库的内存数据
func (a *Aggregator) DeleteSite(site string) {
	a.RetainSites(func(s string) bool { return s != site })
}

// RetainSites 只保留 keep 命中的站点
func (a *Aggregator) RetainSites(keep func(site string) bool) {
	a.mu.Lock()
	defer a.mu.Unlock()

	for _, sites := range a.days {
		maps.DeleteFunc(sites, func(site string, _ *siteDay) bool { return !keep(site) })
	}
	// 只置空不移除，DrainErrors 提交时按条数截断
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

// gcDrainedPastDaysLocked 清理已落库的历史日期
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

// addRealtime 无锁写入实时槽位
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

		// 其他协程正在初始化槽位
		if cur == initMark || cur < 0 {
			runtime.Gosched()
			continue
		}

		// 须先清零再发布秒戳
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

type siteDay struct {
	total *bucket
	hours [24]*bucket

	// 详细统计的增量计数
	spiderCounts map[string]uint64
	clientCounts map[string]*ClientCount // 键为 "browser|os"
	ipCounts     map[string]*IPCount
	uriCounts    map[string]*URICount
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

// bucket 全天或某小时未落库的计数
type bucket struct {
	Counters
	ips map[uint64]struct{}
	uvs map[uint64]struct{}

	// 上次提交时的去重集合大小
	lastUVCount, lastIPCount uint64
}

func newBucket() *bucket {
	return &bucket{
		ips: make(map[uint64]struct{}),
		uvs: make(map[uint64]struct{}),
	}
}

// record 累加计数，去重集合满后不再插入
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

type rtSlot struct {
	sec         atomic.Int64
	bandwidth   atomic.Uint64
	bandwidthIn atomic.Uint64
	requests    atomic.Uint64
}

// saturatingSub 无符号减法（防止下溢）
func saturatingSub(v, sub uint64) uint64 {
	if v <= sub {
		return 0
	}
	return v - sub
}

// cappedAdd 返回不超过 maxVal 的和
func cappedAdd(v, add, maxVal uint64) uint64 {
	if v >= maxVal {
		return maxVal
	}
	if add > maxVal-v {
		return maxVal
	}
	return v + add
}
