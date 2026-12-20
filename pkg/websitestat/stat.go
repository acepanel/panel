package websitestat

import "net/http"

// LogEntry 解析后的访问日志条目
type LogEntry struct {
	Site        string // 缺省时取 syslog tag
	URI         string
	Status      int
	Bytes       uint64 // 响应体字节数
	UA          string
	IP          string
	Method      string
	Body        string  // 请求体，仅 4xx、5xx 时保留
	ContentType string  // 响应的 Content-Type
	ReqLength   uint64  // 请求字节数
	RequestTime float64 // 秒
}

// counters 返回单条日志的计数，不含 UV、IP
func (e *LogEntry) counters(isSpider bool) Counters {
	c := Counters{Requests: 1, Bandwidth: e.Bytes, BandwidthIn: e.ReqLength}
	if isPageView(e) {
		c.PV = 1
	}
	if isSpider {
		c.Spiders = 1
	}
	// WebSocket 等长连接的时长不计入响应时间
	if e.RequestTime > 0 && e.Status != http.StatusSwitchingProtocols {
		c.RequestTimeSum = uint64(e.RequestTime * 1000)
		c.RequestTimeCount = 1
	}
	switch {
	case e.Status >= 200 && e.Status < 300:
		c.Status2xx = 1
	case e.Status >= 300 && e.Status < 400:
		c.Status3xx = 1
	case e.Status >= 400 && e.Status < 500:
		c.Status4xx, c.Errors = 1, 1
	case e.Status >= 500 && e.Status < 600:
		c.Status5xx, c.Errors = 1, 1
	}
	return c
}

// Counters 一组流量计数
type Counters struct {
	PV               uint64 `json:"pv"`
	UV               uint64 `json:"uv"`
	IP               uint64 `json:"ip"`
	Bandwidth        uint64 `json:"bandwidth"`
	BandwidthIn      uint64 `json:"bandwidth_in"`
	Requests         uint64 `json:"requests"`
	Errors           uint64 `json:"errors"`
	Spiders          uint64 `json:"spiders"`
	RequestTimeSum   uint64 `json:"request_time_sum"`
	RequestTimeCount uint64 `json:"request_time_count"`
	Status2xx        uint64 `json:"status_2xx"`
	Status3xx        uint64 `json:"status_3xx"`
	Status4xx        uint64 `json:"status_4xx"`
	Status5xx        uint64 `json:"status_5xx"`
}

// Add 逐项累加
func (c *Counters) Add(o Counters) {
	c.PV += o.PV
	c.UV += o.UV
	c.IP += o.IP
	c.Bandwidth += o.Bandwidth
	c.BandwidthIn += o.BandwidthIn
	c.Requests += o.Requests
	c.Errors += o.Errors
	c.Spiders += o.Spiders
	c.RequestTimeSum += o.RequestTimeSum
	c.RequestTimeCount += o.RequestTimeCount
	c.Status2xx += o.Status2xx
	c.Status3xx += o.Status3xx
	c.Status4xx += o.Status4xx
	c.Status5xx += o.Status5xx
}

// sub 逐项减去 o，不够减时归零
func (c *Counters) sub(o Counters) {
	c.PV = saturatingSub(c.PV, o.PV)
	c.UV = saturatingSub(c.UV, o.UV)
	c.IP = saturatingSub(c.IP, o.IP)
	c.Bandwidth = saturatingSub(c.Bandwidth, o.Bandwidth)
	c.BandwidthIn = saturatingSub(c.BandwidthIn, o.BandwidthIn)
	c.Requests = saturatingSub(c.Requests, o.Requests)
	c.Errors = saturatingSub(c.Errors, o.Errors)
	c.Spiders = saturatingSub(c.Spiders, o.Spiders)
	c.RequestTimeSum = saturatingSub(c.RequestTimeSum, o.RequestTimeSum)
	c.RequestTimeCount = saturatingSub(c.RequestTimeCount, o.RequestTimeCount)
	c.Status2xx = saturatingSub(c.Status2xx, o.Status2xx)
	c.Status3xx = saturatingSub(c.Status3xx, o.Status3xx)
	c.Status4xx = saturatingSub(c.Status4xx, o.Status4xx)
	c.Status5xx = saturatingSub(c.Status5xx, o.Status5xx)
}

type HourSnapshot struct {
	Counters
}

type SiteSnapshot struct {
	Counters
	Hours [24]*HourSnapshot `json:"-"`
}

type RealtimeStats struct {
	Bandwidth   float64 `json:"bandwidth"`    // 出站字节/秒
	BandwidthIn float64 `json:"bandwidth_in"` // 入站字节/秒
	RPS         float64 `json:"rps"`
}

type ErrorEntry struct {
	Site   string
	URI    string
	Method string
	IP     string
	UA     string
	Body   string
	Status int
}

type SiteDetailSnapshot struct {
	Spiders map[string]uint64
	Clients map[string]*ClientCount // 键为 "browser|os"
	IPs     map[string]*IPCount
	URIs    map[string]*URICount
}

type ClientCount struct {
	Requests uint64
}

type IPCount struct {
	Requests  uint64
	Bandwidth uint64
}

type URICount struct {
	Requests         uint64
	Bandwidth        uint64
	Errors           uint64
	RequestTimeSum   uint64
	RequestTimeCount uint64
}
