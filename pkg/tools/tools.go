// Package tools 存放辅助方法
package tools

import (
	"context"
	"errors"
	"fmt"
	stdnet "net"
	"net/http"
	"net/netip"
	"regexp"
	"slices"
	"sort"
	"strings"
	"time"

	"github.com/samber/lo"
	"github.com/shirou/gopsutil/v4/cpu"
	"github.com/shirou/gopsutil/v4/disk"
	"github.com/shirou/gopsutil/v4/host"
	"github.com/shirou/gopsutil/v4/load"
	"github.com/shirou/gopsutil/v4/mem"
	"github.com/shirou/gopsutil/v4/net"
	"github.com/shirou/gopsutil/v4/process"
	"resty.dev/v3"

	"github.com/acepanel/panel/v3/pkg/punycode"
	"github.com/acepanel/panel/v3/pkg/shell"
	"github.com/acepanel/panel/v3/pkg/types"
)

// ignoredNIC 回环与容器引擎创建的网桥、veth
var ignoredNIC = regexp.MustCompile(`^(lo|veth.*|docker.*|(cni-)?podman\d+|br-[0-9a-f]{12})$`)

// IgnoredNIC 网卡是否不计入流量统计
func IgnoredNIC(name string) bool {
	return ignoredNIC.MatchString(name)
}

// CurrentInfo 获取监控数据
func CurrentInfo(nets, disks []string) types.CurrentInfo {
	var res types.CurrentInfo
	res.Cpus, _ = cpu.Info()
	res.Percents, _ = cpu.Percent(100*time.Millisecond, true)
	if len(res.Percents) > 0 {
		res.Percent = lo.Sum(res.Percents) / float64(len(res.Percents))
	}
	res.Load, _ = load.Avg()
	res.Host, _ = host.Info()
	res.Mem, _ = mem.VirtualMemory()
	res.Swap, _ = mem.SwapMemory()
	ioCounters, _ := disk.IOCounters(disks...)
	for _, info := range ioCounters {
		res.DiskIO = append(res.DiskIO, info)
	}
	excludes := []string{"/dev", "/boot", "/sys", "/run", "/proc", "/usr", "/var", "/snap"}
	excludes = append(excludes, "/mnt/cdrom")
	excludes = append(excludes, "/mnt/wsl")
	res.Disk, _ = disk.Partitions(false)
	res.Disk = slices.DeleteFunc(res.Disk, func(d disk.PartitionStat) bool {
		for _, exclude := range excludes {
			if strings.HasPrefix(d.Mountpoint, exclude) {
				return true
			}
		}
		return false
	})
	for _, partition := range res.Disk {
		// 挂载点消失或不可读时 usage 可能为 nil
		usage, err := disk.Usage(partition.Mountpoint)
		if err != nil || usage == nil {
			continue
		}
		res.DiskUsage = append(res.DiskUsage, *usage)
	}
	netInfo, _ := net.IOCounters(true)
	res.Net = lo.Filter(netInfo, func(v net.IOCountersStat, _ int) bool {
		return !IgnoredNIC(v.Name) && (len(nets) == 0 || slices.Contains(nets, v.Name))
	})

	res.Time = time.Now()
	return res
}

// CollectTopProcesses 采集各指标 Top 5 进程，withCPU 为 false 时跳过 CPU
func CollectTopProcesses(withCPU bool) types.TopProcesses {
	if !withCPU {
		return new(ProcessMeter).TopProcesses()
	}
	meter := NewProcessMeter()
	time.Sleep(500 * time.Millisecond)
	return meter.TopProcesses()
}

// TopProcesses 采集各指标 Top 5 进程
func (m *ProcessMeter) TopProcesses() types.TopProcesses {
	// 空切片使接口返回 [] 而非 null
	result := types.TopProcesses{CPU: []types.ProcessStat{}, Memory: []types.ProcessStat{}, DiskIO: []types.ProcessStat{}}
	procs, err := process.Processes()
	if err != nil {
		return result
	}

	percents := m.percents(procs)

	type procMetrics struct {
		proc    *process.Process
		pid     int32
		name    string
		cpu     float64
		rss     uint64
		ioRead  uint64
		ioWrite uint64
	}

	metrics := make([]procMetrics, 0, len(procs))
	for _, p := range procs {
		name, _ := p.Name()
		if name == "" {
			continue
		}

		m := procMetrics{proc: p, pid: p.Pid, name: name, cpu: percents[p.Pid]}
		if memInfo, err := p.MemoryInfo(); err == nil && memInfo != nil {
			m.rss = memInfo.RSS
		}
		if ioCounters, err := p.IOCounters(); err == nil && ioCounters != nil {
			m.ioRead = ioCounters.ReadBytes
			m.ioWrite = ioCounters.WriteBytes
		}

		metrics = append(metrics, m)
	}

	topN := 5

	type procDetail struct{ username, cmdline string }
	details := make(map[int32]procDetail, topN*3)
	statOf := func(m procMetrics, value float64) types.ProcessStat {
		d, ok := details[m.pid]
		if !ok {
			d.username, _ = m.proc.Username()
			d.cmdline, _ = m.proc.Cmdline()
			if len(d.cmdline) > 80 {
				d.cmdline = d.cmdline[:80]
			}
			details[m.pid] = d
		}
		return types.ProcessStat{
			PID: m.pid, Name: m.name, Username: d.username, Command: d.cmdline,
			Value: value,
		}
	}

	sort.Slice(metrics, func(i, j int) bool { return metrics[i].cpu > metrics[j].cpu })
	for i := range min(topN, len(metrics)) {
		m := metrics[i]
		if m.cpu <= 0 {
			break
		}
		result.CPU = append(result.CPU, statOf(m, m.cpu))
	}

	sort.Slice(metrics, func(i, j int) bool { return metrics[i].rss > metrics[j].rss })
	for i := range min(topN, len(metrics)) {
		m := metrics[i]
		if m.rss == 0 {
			break
		}
		result.Memory = append(result.Memory, statOf(m, float64(m.rss)))
	}

	sort.Slice(metrics, func(i, j int) bool {
		return (metrics[i].ioRead + metrics[i].ioWrite) > (metrics[j].ioRead + metrics[j].ioWrite)
	})
	for i := range min(topN, len(metrics)) {
		m := metrics[i]
		if m.ioRead+m.ioWrite == 0 {
			break
		}
		stat := statOf(m, float64(m.ioRead+m.ioWrite))
		stat.Read = float64(m.ioRead)
		stat.Write = float64(m.ioWrite)
		result.DiskIO = append(result.DiskIO, stat)
	}

	return result
}

// 以下操作经 systemd 瞬态定时器延迟执行以脱离面板的 cgroup

func RestartPanel(ctx context.Context) {
	_ = shell.ExecfAsync(ctx, "systemd-run --quiet --collect --on-active=1 systemctl restart acepanel")
}

func RestartServer(ctx context.Context) {
	_ = shell.ExecfAsync(ctx, "systemd-run --quiet --collect --on-active=1 systemctl reboot")
}

func GetPublicIPv4() (string, error) {
	return publicIP("tcp4")
}

func GetPublicIPv6() (string, error) {
	return publicIP("tcp6")
}

func GetLocalIPv4() (string, error) {
	return localIPOf(context.Background(), "119.29.29.29:53")
}

func GetLocalIPv6() (string, error) {
	return localIPOf(context.Background(), "[2402:4e00::]:53")
}

// LocalCertNames 生成面板自签证书的 SAN，不依赖外网查询
func LocalCertNames(domains []string) []string {
	names := []string{"localhost", "127.0.0.1", "::1"}
	for _, domain := range domains {
		if encoded, err := punycode.EncodeDomains([]string{UnwrapIPv6(domain)}); err == nil {
			names = append(names, encoded...)
		}
	}
	interfaces, _ := stdnet.Interfaces()
	for _, iface := range interfaces {
		if iface.Flags&stdnet.FlagUp == 0 || IgnoredNIC(iface.Name) {
			continue
		}
		addrs, _ := iface.Addrs()
		for _, addr := range addrs {
			if network, ok := addr.(*stdnet.IPNet); ok && network.IP.IsGlobalUnicast() {
				names = append(names, network.IP.String())
			}
		}
	}
	return lo.Uniq(names)
}

func FormatBytes(size float64) string {
	units := []string{"B", "KB", "MB", "GB", "TB", "PB", "EB", "ZB", "YB"}

	i := 0
	for ; size >= 1024 && i < len(units); i++ {
		size /= 1024
	}

	return fmt.Sprintf("%.2f %s", size, units[i])
}

// WrapIPv6 为裸 IPv6 地址加方括号，其余原样返回
func WrapIPv6(host string) string {
	if isIPv6(host) {
		return "[" + host + "]"
	}
	return host
}

// UnwrapIPv6 去除 IPv6 地址的方括号，其余原样返回
func UnwrapIPv6(host string) string {
	if inner, ok := strings.CutPrefix(host, "["); ok {
		if inner, ok = strings.CutSuffix(inner, "]"); ok && isIPv6(inner) {
			return inner
		}
	}
	return host
}

func publicIP(network string) (string, error) {
	client := resty.New()
	defer func(client *resty.Client) { _ = client.Close() }(client)
	client.SetLogger(noopLogger{})
	client.SetLoggerWarnLevel(true)
	client.SetTimeout(3 * time.Second)
	client.SetRetryCount(3)
	client.SetTransport(&http.Transport{
		DialContext: func(ctx context.Context, _ string, addr string) (stdnet.Conn, error) {
			return (&stdnet.Dialer{}).DialContext(ctx, network, addr)
		},
	})

	resp, err := client.R().Get("https://perfops.cloudflareperf.com/cdn-cgi/trace")
	if err != nil || !resp.IsStatusSuccess() {
		return "", fmt.Errorf("failed to get public address over %s", network)
	}

	return traceIP(resp.String())
}

// traceIP 从 cdn-cgi/trace 响应里取 ip 行
func traceIP(body string) (string, error) {
	for line := range strings.SplitSeq(body, "\n") {
		if ip, ok := strings.CutPrefix(strings.TrimSpace(line), "ip="); ok {
			if _, err := netip.ParseAddr(ip); err != nil {
				return "", err
			}
			return ip, nil
		}
	}

	return "", errors.New("no ip in trace response")
}

func localIPOf(ctx context.Context, addr string) (string, error) {
	conn, err := (&stdnet.Dialer{}).DialContext(ctx, "udp", addr)
	if err != nil {
		return "", err
	}
	defer func(conn stdnet.Conn) { _ = conn.Close() }(conn)

	local, ok := conn.LocalAddr().(*stdnet.UDPAddr)
	if !ok {
		return "", errors.New("failed to get local address")
	}
	return local.IP.String(), nil
}

// isIPv6 判断 host 是否为不带方括号的 IPv6 地址
func isIPv6(host string) bool {
	addr, err := netip.ParseAddr(host)
	return err == nil && !addr.Is4()
}
