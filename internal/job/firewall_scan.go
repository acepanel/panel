package job

import (
	"context"
	"fmt"
	"log/slog"
	"maps"
	"net"
	"slices"
	"sync"
	"time"

	"github.com/leonelquinteros/gotext"
	"github.com/samber/lo"

	"github.com/acepanel/panel/v3/internal/app"
	"github.com/acepanel/panel/v3/internal/biz"
	"github.com/acepanel/panel/v3/pkg/clientip"
	"github.com/acepanel/panel/v3/pkg/firewall"
	"github.com/acepanel/panel/v3/pkg/firewall/scan"
	"github.com/acepanel/panel/v3/pkg/geoip"
)

// ipCounter 单个 IP 的扫描计数器
type ipCounter struct {
	count     uint
	firstSeen time.Time
}

// FirewallScan 防火墙扫描感知任务
type FirewallScan struct {
	log          *slog.Logger
	setting      *biz.SettingUsecase
	scanRepo     *biz.ScanEventUsecase
	filter       *biz.FirewallFilterUsecase
	summary      *biz.DailySummaryUsecase
	t            *gotext.Locale
	fw           firewall.Firewall
	scanner      *scan.Scanner
	ifaces       []string // scanner 启动时的网卡设置
	geoIP        *geoip.GeoIP
	geoIPPath    string
	geoIPModTime time.Time
	buffer       map[string]*biz.ScanEvent // 键为 ip:port:proto:date
	ipCounters   map[string]*ipCounter
	cleanedAt    time.Time
	mu           sync.Mutex

	unsupportedLogged bool
}

func NewFirewallScan(
	scanEventUsecase *biz.ScanEventUsecase,
	settingUsecase *biz.SettingUsecase,
	filterUsecase *biz.FirewallFilterUsecase,
	dailySummaryUsecase *biz.DailySummaryUsecase,
	t *gotext.Locale,
	log *slog.Logger,
) Job {
	return Job{
		Spec: "*/2 * * * *",
		Task: newFirewallScan(scanEventUsecase, settingUsecase, filterUsecase, dailySummaryUsecase, firewall.NewFirewall(), t, log),
	}
}

func newFirewallScan(
	scanEventUsecase *biz.ScanEventUsecase,
	settingUsecase *biz.SettingUsecase,
	filterUsecase *biz.FirewallFilterUsecase,
	dailySummaryUsecase *biz.DailySummaryUsecase,
	fw firewall.Firewall,
	t *gotext.Locale,
	log *slog.Logger,
) *FirewallScan {
	return &FirewallScan{
		log:        log,
		setting:    settingUsecase,
		scanRepo:   scanEventUsecase,
		filter:     filterUsecase,
		summary:    dailySummaryUsecase,
		t:          t,
		fw:         fw,
		buffer:     make(map[string]*biz.ScanEvent),
		ipCounters: make(map[string]*ipCounter),
	}
}

func (r *FirewallScan) Run(ctx context.Context) error {
	// 到期解封不受开关影响
	r.unblockExpired(ctx)

	setting, err := r.scanRepo.GetSetting()
	if err != nil {
		r.log.Warn(r.t.Get("failed to get scan setting"), slog.Any("err", err))
		return nil
	}
	if !setting.Enabled {
		r.stopScanner()
		return nil
	}

	r.ensureScanner(setting.Interfaces)
	r.geoIP, r.geoIPPath, r.geoIPModTime = refreshGeoIP(r.setting, r.geoIP, r.geoIPPath, r.geoIPModTime, r.t, r.log)
	r.flush()
	r.autoBlock(ctx, setting)
	r.cleanup()
	return nil
}

// unblockExpired 解封到期的限时屏蔽
func (r *FirewallScan) unblockExpired(ctx context.Context) {
	blocks, err := r.scanRepo.ExpiredBlocks(time.Now())
	if err != nil {
		r.log.Warn(r.t.Get("failed to read scan blocks"), slog.Any("err", err))
		return
	}
	if len(blocks) == 0 {
		return
	}

	// 过滤表只含未到期记录，下发成功后再删除
	if err = r.filter.Sync(ctx); err != nil {
		r.log.Warn(r.t.Get("failed to unblock IP"), slog.Int("count", len(blocks)), slog.Any("err", err))
		return
	}
	ips := lo.Map(blocks, func(block *biz.ScanBlock, _ int) string { return block.IP })
	if err = r.scanRepo.DeleteBlocks(ips); err != nil {
		r.log.Warn(r.t.Get("failed to save scan blocks"), slog.Any("err", err))
		return
	}
	for _, block := range blocks {
		r.log.Info(r.t.Get("auto unblocked IP (expired)"), slog.String("ip", block.IP), slog.Time("blocked_at", block.CreatedAt))
	}
}

// ensureScanner 按设置的网卡挂载 scanner
func (r *FirewallScan) ensureScanner(ifaces []string) {
	if r.scanner != nil {
		if slices.Equal(ifaces, r.ifaces) {
			return
		}
		r.stopScanner()
	}

	if !scan.Supported() {
		if !r.unsupportedLogged {
			r.log.Warn(r.t.Get("eBPF scan detector unavailable on this kernel (TCX attach requires 6.6+)"))
			r.unsupportedLogged = true
		}
		return
	}

	scanner, err := scan.New(ifaces, r.t, r.log)
	if err != nil {
		r.log.Warn(r.t.Get("failed to start eBPF scan detector"), slog.Any("err", err))
		return
	}

	r.scanner, r.ifaces = scanner, ifaces

	go r.aggregate(scanner.Events())
}

func (r *FirewallScan) stopScanner() {
	if r.scanner == nil {
		return
	}
	_ = r.scanner.Close()
	r.scanner = nil

	r.resetCounters()
}

// resetCounters 清空扫描计数，重新分配以释放内存
func (r *FirewallScan) resetCounters() {
	r.mu.Lock()
	if len(r.ipCounters) > 0 {
		r.ipCounters = make(map[string]*ipCounter)
	}
	r.mu.Unlock()
}

// aggregate 持续读取 eBPF 事件并聚合到内存缓冲
func (r *FirewallScan) aggregate(events <-chan scan.Event) {
	// maxScanEntries 防止伪造源 IP 耗尽内存
	const maxScanEntries = 100000

	for evt := range events {
		date := evt.Timestamp.Format(time.DateOnly)
		key := fmt.Sprintf("%s:%d:%s:%s", evt.SourceIP, evt.Port, evt.Protocol, date)

		r.mu.Lock()
		if existing, ok := r.buffer[key]; ok {
			existing.Count++
			existing.LastSeen = evt.Timestamp
		} else if len(r.buffer) < maxScanEntries {
			r.buffer[key] = &biz.ScanEvent{
				SourceIP:  evt.SourceIP,
				Port:      uint(evt.Port),
				Protocol:  evt.Protocol,
				Date:      date,
				Count:     1,
				FirstSeen: evt.Timestamp,
				LastSeen:  evt.Timestamp,
			}
		}

		if counter, ok := r.ipCounters[evt.SourceIP]; ok {
			counter.count++
		} else if len(r.ipCounters) < maxScanEntries {
			r.ipCounters[evt.SourceIP] = &ipCounter{
				count:     1,
				firstSeen: evt.Timestamp,
			}
		}
		r.mu.Unlock()
	}
}

// flush 将内存缓冲写入数据库
func (r *FirewallScan) flush() {
	// healthKeyScanDB 扫描事件库的健康问题 key
	const healthKeyScanDB = "database:scan"

	r.mu.Lock()
	if len(r.buffer) == 0 {
		r.mu.Unlock()
		return
	}

	events := lo.Values(r.buffer)
	r.buffer = make(map[string]*biz.ScanEvent)
	r.mu.Unlock()

	if r.geoIP != nil {
		for _, evt := range events {
			geo := r.geoIP.Lookup(evt.SourceIP)
			evt.Country = geo.CountryCode
			evt.Region = geo.Region
			evt.City = geo.City
			evt.ISP = geo.ISP
		}
	}

	if err := r.scanRepo.Upsert(events); err != nil {
		r.log.Warn(r.t.Get("failed to upsert scan events"), slog.Any("err", err))
		app.Health.Report(healthKeyScanDB, app.HealthLevelError, err.Error())
		return
	}
	app.Health.Clear(healthKeyScanDB)
}

// autoBlock 自动屏蔽超阈值 IP
func (r *FirewallScan) autoBlock(ctx context.Context, setting *biz.ScanSetting) {
	if !setting.AutoBlock {
		r.resetCounters()
		return
	}

	running, err := r.fw.Status(ctx)
	if err != nil {
		// 查询失败时保留计数器
		r.log.Warn(r.t.Get("failed to get firewall status"), slog.Any("err", err))
		return
	}
	if !running {
		r.resetCounters()
		return
	}

	now := time.Now()
	window := time.Duration(setting.BlockWindow) * time.Minute //nolint:gosec

	counts := make(map[string]uint)
	r.mu.Lock()
	for ip, counter := range r.ipCounters {
		if now.Sub(counter.firstSeen) >= window {
			delete(r.ipCounters, ip)
			continue
		}
		if counter.count >= setting.BlockThreshold {
			counts[ip] = counter.count
			delete(r.ipCounters, ip)
		}
	}
	r.mu.Unlock()

	for ip, count := range counts {
		if r.isWhitelisted(ip, setting.Whitelist) {
			r.log.Info(r.t.Get("skip whitelisted IP"), slog.String("ip", ip), slog.Uint64("count", uint64(count)))
			delete(counts, ip)
		}
	}
	if len(counts) == 0 {
		return
	}

	// TCX 先于 netfilter，已屏蔽的 IP 仍会计数
	active, err := r.scanRepo.ActiveBlocks(now)
	if err != nil {
		r.log.Warn(r.t.Get("failed to read scan blocks"), slog.Any("err", err))
		return
	}
	activeSet := lo.SliceToMap(active, func(block *biz.ScanBlock) (string, struct{}) {
		return block.IP, struct{}{}
	})
	maps.DeleteFunc(counts, func(ip string, _ uint) bool {
		_, ok := activeSet[ip]
		return ok
	})
	if len(counts) == 0 {
		return
	}

	blocked, err := r.blockedAddresses(ctx)
	if err != nil {
		r.log.Warn(r.t.Get("failed to list firewall rules"), slog.Any("err", err))
		return
	}
	maps.DeleteFunc(counts, func(ip string, _ uint) bool {
		return clientip.Match(ip, blocked)
	})
	if len(counts) == 0 {
		return
	}

	var expiresAt int64
	if setting.BlockDuration > 0 {
		expiresAt = now.Add(time.Duration(setting.BlockDuration) * time.Hour).Unix() //nolint:gosec
	}
	ips := lo.Keys(counts)

	// 先落库再下发，下发失败时撤回
	if err = r.scanRepo.AddBlocks(lo.Map(ips, func(ip string, _ int) *biz.ScanBlock {
		return &biz.ScanBlock{IP: ip, ExpiresAt: expiresAt, Outbound: setting.BlockOutbound}
	})); err != nil {
		r.log.Warn(r.t.Get("failed to save scan blocks"), slog.Any("err", err))
		return
	}
	if err = r.filter.Sync(ctx); err != nil {
		r.log.Warn(r.t.Get("failed to auto block IP"), slog.Int("count", len(ips)), slog.Any("err", err))
		_ = r.scanRepo.DeleteBlocks(ips)
		return
	}
	r.summary.Count(biz.DailyMetricScanBlock, "", len(ips))
	for ip, count := range counts {
		r.log.Info(r.t.Get("auto blocked IP"), slog.String("ip", ip), slog.Uint64("count", uint64(count)), slog.Uint64("threshold", uint64(setting.BlockThreshold)), slog.Uint64("window_min", uint64(setting.BlockWindow)))
	}
}

// cleanup 清理过期数据，最多每 6 小时执行一次
func (r *FirewallScan) cleanup() {
	if time.Since(r.cleanedAt) < 6*time.Hour {
		return
	}
	r.cleanedAt = time.Now()

	day, err := r.setting.GetInt(biz.SettingKeyScanAwareDays, 30)
	if err != nil {
		return
	}

	cutoff := time.Now().AddDate(0, 0, -day).Format(time.DateOnly)
	if err = r.scanRepo.ClearBefore(cutoff); err != nil {
		r.log.Warn(r.t.Get("failed to clear expired scan data"), slog.Any("err", err))
	}
}

// blockedAddresses 返回入站全端口丢弃的地址
func (r *FirewallScan) blockedAddresses(ctx context.Context) ([]string, error) {
	rules, err := r.fw.ListRule(ctx)
	if err != nil {
		return nil, err
	}

	return lo.FilterMap(rules, func(rule firewall.FireInfo, _ int) (string, bool) {
		return rule.Address, rule.Direction == firewall.DirectionIn && rule.Strategy == firewall.StrategyDrop && rule.PortStart == 1 && rule.PortEnd == 65535
	}), nil
}

func (r *FirewallScan) isWhitelisted(ip string, whitelist []string) bool {
	parsed := net.ParseIP(ip)
	if parsed == nil {
		return false
	}
	if parsed.IsLoopback() || parsed.IsUnspecified() {
		return true
	}
	return clientip.Match(ip, whitelist)
}
