package websitestat

import (
	"testing"
	"time"

	"github.com/libtnb/assert/must"
	"github.com/samber/lo"
)

// skipIfHourChanged Record 按当前时间分日期和小时桶，测试途中跨过整点时计数会落进两个桶，只能跳过
func skipIfHourChanged(t *testing.T, start time.Time) {
	t.Helper()
	if time.Now().Format("2006-01-02 15") != start.Format("2006-01-02 15") {
		t.Skip("测试途中跨过整点")
	}
}

// sampleEntries 让站点 s 的每一个计数项都非零且互不相同（字段写串时才查得出），sampleCounters 是它们的计数
var (
	sampleEntries = []*LogEntry{
		{Site: "s", URI: "/", Status: 200, Bytes: 100, ReqLength: 10, RequestTime: 0.25, IP: "1.1.1.1", UA: "a", ContentType: "text/html; charset=utf-8"},
		{Site: "s", URI: "/app.js", Status: 304, ReqLength: 20, IP: "1.1.1.1", UA: "a"},
		{Site: "s", URI: "/missing", Status: 404, Bytes: 5, ReqLength: 30, RequestTime: 0.125, IP: "2.2.2.2", UA: "curl/8.0", ContentType: "application/json"},
		{Site: "s", URI: "/api", Status: 502, Bytes: 7, ReqLength: 40, RequestTime: 1.5, IP: "3.3.3.3", UA: "b"},
		{Site: "s", URI: "/ws", Status: 101, IP: "1.1.1.1", UA: "c"},
		{Site: "s", URI: "/logo.png", Status: 200, Bytes: 200, RequestTime: 0.5, IP: "4.4.4.4", UA: "curl/8.0"},
		{Site: "s", URI: "/style.css", Status: 404, Bytes: 3, IP: "5.5.5.5", UA: "d"},
		{Site: "s", URI: "/admin", Status: 403, RequestTime: 0.375, IP: "6.6.6.6", UA: "curl/8.0"},
		{Site: "s", URI: "/login", Status: 400, RequestTime: 0.75, IP: "7.7.7.7", UA: "curl/8.0"},
		{Site: "s", URI: "/feed", Status: 200, RequestTime: 1, IP: "8.8.8.8", UA: "curl/8.0"},
		{Site: "s", URI: "/slow", Status: 504, RequestTime: 2, IP: "9.9.9.9", UA: "e"},
	}
	sampleCounters = Counters{
		PV: 7, UV: 10, IP: 9, Bandwidth: 315, BandwidthIn: 100, Requests: 11, Errors: 6, Spiders: 5,
		RequestTimeSum: 6500, RequestTimeCount: 8, Status2xx: 3, Status3xx: 1, Status4xx: 4, Status5xx: 2,
	}
)

func recordAll(a *Aggregator, entries []*LogEntry) {
	for _, entry := range entries {
		a.Record(entry)
	}
}

// 全天和所在小时各算一份
func TestAggregatorSnapshotCounters(t *testing.T) {
	start := time.Now()
	a := NewAggregator()
	recordAll(a, sampleEntries)
	a.Record(&LogEntry{Site: "other", URI: "/", Status: 200, Bytes: 1, IP: "9.9.9.9"})
	skipIfHourChanged(t, start)

	snaps, _ := a.DrainSnapshot()
	must.Len(t, snaps, 1)
	snap := snaps[start.Format(time.DateOnly)]["s"]
	must.NotNil(t, snap)
	must.Equal(t, snap.Counters, sampleCounters)
	for h, hs := range snap.Hours {
		if h == start.Hour() {
			must.NotNil(t, hs)
			must.Equal(t, hs.Counters, sampleCounters)
		} else {
			must.Nil(t, hs)
		}
	}

	// 实时展示读到的是同一份增量，读取不消费
	must.DeepEqual(t, a.SiteStats()["s"], snap)
	must.DeepEqual(t, a.SiteStats()["s"], snap)
	must.Equal(t, a.SiteStats()["other"].Requests, uint64(1))
}

// 提交只减去快照里的增量：不提交时下次照旧全量带出，快照后新到的留到下一次，已落库的访客不重复计数
func TestAggregatorSnapshotCommit(t *testing.T) {
	start := time.Now()
	today, hour := start.Format(time.DateOnly), start.Hour()
	a := NewAggregator()
	drain := func() (*SiteSnapshot, func()) {
		t.Helper()
		skipIfHourChanged(t, start)
		snaps, commit := a.DrainSnapshot()
		must.Len(t, snaps, 1)
		snap := snaps[today]["s"]
		must.NotNil(t, snap)
		must.NotNil(t, snap.Hours[hour])
		must.Equal(t, snap.Hours[hour].Counters, snap.Counters)
		return snap, commit
	}

	recordAll(a, sampleEntries)
	first, _ := drain()
	must.Equal(t, first.Counters, sampleCounters)

	second, commit := drain()
	must.DeepEqual(t, second, first)
	recordAll(a, sampleEntries)
	commit()
	// 快照的值不随之后的写入变化
	must.Equal(t, second.Counters, sampleCounters)

	repeated := sampleCounters
	repeated.UV, repeated.IP = 0, 0
	third, commit := drain()
	must.Equal(t, third.Counters, repeated)
	commit()

	empty, _ := drain()
	must.Equal(t, empty.Counters, Counters{})

	a.Record(&LogEntry{Site: "s", URI: "/", Status: 200, Bytes: 1, IP: "1.1.1.1", UA: "new"})
	again, commit := drain()
	must.Equal(t, again.Counters, Counters{PV: 1, UV: 1, Bandwidth: 1, Requests: 1, Status2xx: 1})
	commit()
	must.Equal(t, a.SiteStats()["s"].Counters, Counters{})
}

// 跨整点后全天与各小时分别累计、分别提交，去重也各算各的
func TestAggregatorSnapshotAcrossHours(t *testing.T) {
	start := time.Now()
	today, hour := start.Format(time.DateOnly), start.Hour()
	earlier := (hour + 23) % 24
	a := NewAggregator()
	recordAll(a, sampleEntries)
	skipIfHourChanged(t, start)
	// 把第一批挪到上一个小时，等同于它们是整点前记录的
	sd := a.days[today]["s"]
	sd.hours[earlier], sd.hours[hour] = sd.hours[hour], nil

	a.Record(&LogEntry{Site: "s", URI: "/", Status: 200, Bytes: 1, IP: "1.1.1.1", UA: "a"})
	a.Record(&LogEntry{Site: "s", URI: "/x", Status: 500, Bytes: 2, IP: "10.0.0.1", UA: "z"})
	skipIfHourChanged(t, start)
	snaps, commit := a.DrainSnapshot()
	snap := snaps[today]["s"]
	day := sampleCounters
	day.Add(Counters{PV: 2, UV: 1, IP: 1, Bandwidth: 3, Requests: 2, Errors: 1, Status2xx: 1, Status5xx: 1})
	must.Equal(t, snap.Counters, day)
	must.Equal(t, snap.Hours[earlier].Counters, sampleCounters)
	must.Equal(t, snap.Hours[hour].Counters, Counters{PV: 2, UV: 2, IP: 2, Bandwidth: 3, Requests: 2, Errors: 1, Status2xx: 1, Status5xx: 1})

	// 快照后、提交前到达：两位访客当天都来过，但在这个小时都是新的
	a.Record(&LogEntry{Site: "s", URI: "/", Status: 200, Bytes: 4, IP: "1.1.1.1", UA: "c"})
	a.Record(&LogEntry{Site: "s", URI: "/feed", Status: 200, Bytes: 8, IP: "4.4.4.4", UA: "curl/8.0"})
	commit()
	skipIfHourChanged(t, start)
	snaps, _ = a.DrainSnapshot()
	snap = snaps[today]["s"]
	must.Equal(t, snap.Counters, Counters{PV: 2, Bandwidth: 12, Requests: 2, Spiders: 1, Status2xx: 2})
	must.Equal(t, snap.Hours[earlier].Counters, Counters{})
	must.Equal(t, snap.Hours[hour].Counters, Counters{PV: 2, UV: 2, IP: 1, Bandwidth: 12, Requests: 2, Spiders: 1, Status2xx: 2})
}

// 去重集合满了之后新访客不再计入，提交前后都一样
func TestAggregatorDedupMaxKeysAcrossCommit(t *testing.T) {
	start := time.Now()
	a := NewAggregator()
	a.UVMaxKeys, a.IPMaxKeys = 3, 2
	for _, ip := range []string{"1.1.1.1", "2.2.2.2", "3.3.3.3", "4.4.4.4"} {
		a.Record(&LogEntry{Site: "s", IP: ip})
	}
	skipIfHourChanged(t, start)
	snaps, commit := a.DrainSnapshot()
	snap := snaps[start.Format(time.DateOnly)]["s"]
	must.Equal(t, snap.UV, uint64(3))
	must.Equal(t, snap.IP, uint64(2))
	must.Equal(t, snap.Hours[start.Hour()].UV, uint64(3))
	must.Equal(t, snap.Hours[start.Hour()].IP, uint64(2))
	commit()

	a.Record(&LogEntry{Site: "s", IP: "5.5.5.5"})
	a.Record(&LogEntry{Site: "s", IP: "1.1.1.1"})
	skipIfHourChanged(t, start)
	snap = a.SiteStats()["s"]
	must.Equal(t, snap.Requests, uint64(2))
	must.Equal(t, snap.UV, uint64(0))
	must.Equal(t, snap.IP, uint64(0))
	must.Equal(t, snap.Hours[start.Hour()].UV, uint64(0))
	must.Equal(t, snap.Hours[start.Hour()].IP, uint64(0))
}

// 明细只统计非静态资源；客户端只算非蜘蛛请求；快照与后续写入互不影响，提交只减去快照里的部分
func TestAggregatorDrainDetailStats(t *testing.T) {
	start := time.Now()
	today := start.Format(time.DateOnly)
	a := NewAggregator()
	recordAll(a, []*LogEntry{
		{Site: "s", URI: "/a", Status: 200, Bytes: 10, RequestTime: 0.25, IP: "1.1.1.1"},
		{Site: "s", URI: "/a", Status: 500, Bytes: 5, RequestTime: 0.125, IP: "1.1.1.1"},
		{Site: "s", URI: "/b", Status: 200, Bytes: 1, IP: "2.2.2.2", UA: "curl/8.0"},
		{Site: "s", URI: "/logo.png", Status: 200, Bytes: 100, IP: "2.2.2.2", UA: "curl/8.0"},
		{Site: "s", URI: "/style.css?v=1", Status: 404, Bytes: 100, IP: "3.3.3.3"},
	})
	skipIfHourChanged(t, start)

	details, commit := a.DrainDetailStats()
	must.Len(t, details, 1)
	first := details[today]["s"]
	want := &SiteDetailSnapshot{
		Spiders: map[string]uint64{"cURL": 1},
		Clients: map[string]*ClientCount{"Other|Other": {Requests: 2}},
		IPs: map[string]*IPCount{
			"1.1.1.1": {Requests: 2, Bandwidth: 15},
			"2.2.2.2": {Requests: 1, Bandwidth: 1},
		},
		URIs: map[string]*URICount{
			"/a": {Requests: 2, Bandwidth: 15, Errors: 1, RequestTimeSum: 375, RequestTimeCount: 2},
			"/b": {Requests: 1, Bandwidth: 1},
		},
	}
	must.DeepEqual(t, first, want)

	a.Record(&LogEntry{Site: "s", URI: "/a", Status: 404, Bytes: 3, RequestTime: 1.5, IP: "1.1.1.1"})
	a.Record(&LogEntry{Site: "s", URI: "/c", Status: 200, Bytes: 4, IP: "4.4.4.4", UA: "curl/8.0"})
	must.DeepEqual(t, first, want)
	commit()
	skipIfHourChanged(t, start)

	details, commit = a.DrainDetailStats()
	must.DeepEqual(t, details[today]["s"], &SiteDetailSnapshot{
		Spiders: map[string]uint64{"cURL": 1},
		Clients: map[string]*ClientCount{"Other|Other": {Requests: 1}},
		IPs: map[string]*IPCount{
			"1.1.1.1": {Requests: 1, Bandwidth: 3},
			"4.4.4.4": {Requests: 1, Bandwidth: 4},
		},
		URIs: map[string]*URICount{
			"/a": {Requests: 1, Bandwidth: 3, Errors: 1, RequestTimeSum: 1500, RequestTimeCount: 1},
			"/c": {Requests: 1, Bandwidth: 4},
		},
	})
	commit()

	details, _ = a.DrainDetailStats()
	must.DeepEqual(t, details[today]["s"], &SiteDetailSnapshot{
		Spiders: map[string]uint64{},
		Clients: map[string]*ClientCount{},
		IPs:     map[string]*IPCount{},
		URIs:    map[string]*URICount{},
	})
}

// 明细条目数到上限后只累加已有的键
func TestAggregatorDetailMaxKeys(t *testing.T) {
	start := time.Now()
	a := NewAggregator()
	a.DetailMaxKeys = 1
	a.Record(&LogEntry{Site: "s", URI: "/a", Status: 200, Bytes: 1, IP: "1.1.1.1"})
	a.Record(&LogEntry{Site: "s", URI: "/b", Status: 200, Bytes: 2, IP: "2.2.2.2", UA: "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36"})
	a.Record(&LogEntry{Site: "s", URI: "/a", Status: 200, Bytes: 4, IP: "1.1.1.1"})
	skipIfHourChanged(t, start)

	details, _ := a.DrainDetailStats()
	must.DeepEqual(t, details[start.Format(time.DateOnly)]["s"], &SiteDetailSnapshot{
		Spiders: map[string]uint64{},
		Clients: map[string]*ClientCount{"Other|Other": {Requests: 2}},
		IPs:     map[string]*IPCount{"1.1.1.1": {Requests: 2, Bandwidth: 5}},
		URIs:    map[string]*URICount{"/a": {Requests: 2, Bandwidth: 5}},
	})
}

// 过去日期的桶要等计数和明细都提交完才回收，与提交先后无关
func TestAggregatorGCPastDay(t *testing.T) {
	const past = "2000-01-01"
	for _, detailsFirst := range []bool{true, false} {
		a := NewAggregator()
		a.Record(&LogEntry{Site: "s", URI: "/", Status: 200, Bytes: 1, IP: "1.1.1.1"})
		for _, sites := range a.days {
			a.days = map[string]map[string]*siteDay{past: sites}
		}

		details, commitDetails := a.DrainDetailStats()
		must.MapContainsKey(t, details, past)
		snaps, commitSnaps := a.DrainSnapshot()
		must.Equal(t, snaps[past]["s"].Requests, uint64(1))

		commits := []func(){commitSnaps, commitDetails}
		if detailsFirst {
			commits = []func(){commitDetails, commitSnaps}
		}
		commits[0]()
		snaps, _ = a.DrainSnapshot()
		must.MapContainsKey(t, snaps, past)

		commits[1]()
		snaps, _ = a.DrainSnapshot()
		must.MapNotContainsKey(t, snaps, past)
	}
}

func TestAggregatorDedup(t *testing.T) {
	a := NewAggregator()
	for _, entry := range []*LogEntry{
		{Site: "s", IP: "1.1.1.1", UA: "a"},
		{Site: "s", IP: "1.1.1.1", UA: "a"},
		{Site: "s", IP: "1.1.1.1", UA: "b"},
		{Site: "s", IP: "2.2.2.2", UA: "a"},
		// IP 与 UA 的边界参与去重，拼起来相同也算不同访客
		{Site: "s", IP: "2.2.2.2a", UA: ""},
	} {
		a.Record(entry)
	}

	snap := a.SiteStats()["s"]
	must.Equal(t, snap.UV, uint64(4))
	must.Equal(t, snap.IP, uint64(3))
}

func TestAggregatorDedupMaxKeys(t *testing.T) {
	a := NewAggregator()
	a.UVMaxKeys, a.IPMaxKeys = 2, 1
	for _, ip := range []string{"1.1.1.1", "2.2.2.2", "3.3.3.3"} {
		a.Record(&LogEntry{Site: "s", IP: ip})
	}

	snap := a.SiteStats()["s"]
	must.Equal(t, snap.UV, uint64(2))
	must.Equal(t, snap.IP, uint64(1))
}

// 错误缓冲只收非静态资源的 4xx、5xx
func TestAggregatorRecordErrors(t *testing.T) {
	a := NewAggregator()
	recordAll(a, sampleEntries)
	entries, _ := a.DrainErrors()
	must.DeepEqual(t, lo.Map(entries, func(e *ErrorEntry, _ int) string { return e.URI }), []string{"/missing", "/api", "/admin", "/login", "/slow"})
}

func TestAggregatorDeleteSite(t *testing.T) {
	a := NewAggregator()
	a.Record(&LogEntry{Site: "a", URI: "/x", Status: 500, IP: "1.1.1.1"})
	a.Record(&LogEntry{Site: "b", URI: "/x", Status: 500, IP: "1.1.1.1"})
	_, commit := a.DrainSnapshot()
	commit()
	a.Record(&LogEntry{Site: "a", URI: "/y", Status: 404, IP: "1.1.1.1"})

	// 错误日志落库途中删站：提交仍只移除快照里的条目，删站后新到的保留
	entries, commitErrors := a.DrainErrors()
	must.Len(t, entries, 3)
	a.DeleteSite("a")
	a.Record(&LogEntry{Site: "b", URI: "/z", Status: 500, IP: "2.2.2.2"})
	commitErrors()
	entries, _ = a.DrainErrors()
	must.Len(t, entries, 1)
	must.Equal(t, entries[0].URI, "/z")

	stats := a.SiteStats()
	must.MapNotContainsKey(t, stats, "a")
	must.Equal(t, stats["b"].Requests, uint64(1))

	// 尚未落库的错误日志随站点一起丢弃
	a.Record(&LogEntry{Site: "a", URI: "/e", Status: 500, IP: "1.1.1.1"})
	a.DeleteSite("a")
	entries, _ = a.DrainErrors()
	must.Len(t, entries, 1)

	// 同名重建不沿用删站前的 UV、IP 去重集合
	a.Record(&LogEntry{Site: "a", URI: "/", Status: 200, IP: "1.1.1.1"})
	snap := a.SiteStats()["a"]
	must.Equal(t, snap.UV, uint64(1))
	must.Equal(t, snap.IP, uint64(1))
}

// 删站后错误缓冲里只剩空位时，没有可落库的条目也要腾出容量，否则之后的错误都记不进来
func TestAggregatorDeleteSiteFullErrBuf(t *testing.T) {
	a := NewAggregator()
	a.ErrBufMaxSize = 2
	a.Record(&LogEntry{Site: "a", URI: "/x", Status: 500})
	a.Record(&LogEntry{Site: "a", URI: "/y", Status: 500})
	a.DeleteSite("a")

	entries, _ := a.DrainErrors()
	must.Len(t, entries, 0)
	a.Record(&LogEntry{Site: "b", URI: "/z", Status: 500})
	entries, _ = a.DrainErrors()
	must.Len(t, entries, 1)
	must.Equal(t, entries[0].URI, "/z")
}

func TestAggregatorRetainSites(t *testing.T) {
	a := NewAggregator()
	a.Record(&LogEntry{Site: "a", URI: "/x", Status: 500})
	a.Record(&LogEntry{Site: "b", URI: "/y", Status: 500})
	a.RetainSites(func(site string) bool { return site == "b" })

	stats := a.SiteStats()
	must.MapNotContainsKey(t, stats, "a")
	must.MapContainsKey(t, stats, "b")
	entries, _ := a.DrainErrors()
	must.Len(t, entries, 1)
	must.Equal(t, entries[0].Site, "b")
}
