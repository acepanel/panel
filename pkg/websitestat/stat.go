package websitestat

// LogEntry 解析后的访问日志条目
type LogEntry struct {
	Site        string  // 来自 syslog tag
	URI         string  // 请求 URI
	Status      int     // HTTP 状态码
	Bytes       uint64  // 响应体大小
	UA          string  // User-Agent
	IP          string  // 客户端 IP
	Method      string  // 请求方法
	Body        string  // 请求体（仅 400-599 状态码时保留）
	ContentType string  // 响应 Content-Type（PV 判定用）
	ReqLength   uint64  // 请求大小（入站流量）
	RequestTime float64 // 请求耗时（秒）
}

// counters 单条日志计入的计数，UV、IP 由聚合器去重后另算
func (e *LogEntry) counters(isSpider bool) Counters {
	c := Counters{Requests: 1, Bandwidth: e.Bytes, BandwidthIn: e.ReqLength}
	if isPageView(e) {
		c.PV = 1
	}
	if isSpider {
		c.Spiders = 1
	}
	if e.RequestTime > 0 {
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

// HourSnapshot 小时粒度快照
type HourSnapshot struct {
	Counters
}

// SiteSnapshot 站点快照（用于 DB flush）
type SiteSnapshot struct {
	Counters
	Hours [24]*HourSnapshot `json:"-"`
}

// RealtimeStats 实时统计
type RealtimeStats struct {
	Bandwidth   float64 `json:"bandwidth"`    // 出站字节/秒
	BandwidthIn float64 `json:"bandwidth_in"` // 入站字节/秒
	RPS         float64 `json:"rps"`          // 请求/秒
}

// ErrorEntry 错误日志条目
type ErrorEntry struct {
	Site   string
	URI    string
	Method string
	IP     string
	UA     string
	Body   string
	Status int
}

// SiteDetailSnapshot 站点详细统计快照（用于 DrainDetailStats）
type SiteDetailSnapshot struct {
	Spiders map[string]uint64       // spider_name → requests
	Clients map[string]*ClientCount // "browser|os" → count
	IPs     map[string]*IPCount     // ip → count
	URIs    map[string]*URICount    // uri → count
}

// ClientCount 客户端计数
type ClientCount struct {
	Requests uint64
}

// IPCount IP 计数
type IPCount struct {
	Requests  uint64
	Bandwidth uint64
}

// URICount URI 计数
type URICount struct {
	Requests         uint64
	Bandwidth        uint64
	Errors           uint64
	RequestTimeSum   uint64
	RequestTimeCount uint64
}
