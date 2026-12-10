package websitestat

import (
	"testing"

	"github.com/libtnb/assert/must"
)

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
