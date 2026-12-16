//go:build linux

package scan

import (
	"encoding/binary"
	"errors"
	"fmt"
	"log/slog"
	"net"
	"os"
	"strconv"
	"strings"
	"sync"
	"time"

	"github.com/cilium/ebpf"
	"github.com/cilium/ebpf/asm"
	"github.com/cilium/ebpf/link"
	"github.com/cilium/ebpf/ringbuf"
	"github.com/leonelquinteros/gotext"
	"golang.org/x/sys/unix"
)

const (
	ringBufSize = 256 * 1024
	eventSize   = 20 // src_ip(16) + dst_port(2) + protocol(1) + version(1)
)

// __sk_buff 字段偏移量
const (
	skbData    = 76 // __sk_buff.data
	skbDataEnd = 80 // __sk_buff.data_end
)

// 协议头长度
const (
	ethLen  = 14
	ipLen   = 20 // IPv4 最小头长度
	ipv6Len = 40 // IPv6 固定头长度
	tcpLen  = 20 // TCP 最小头长度
	udpLen  = 8
)

// EtherType 标准值，配合 HostTo(BE) 使用
const (
	ethIPv4   = 0x0800 // ETH_P_IP
	ethIPv6   = 0x86DD // ETH_P_IPV6
	ethVLAN   = 0x8100 // ETH_P_8021Q
	ethQinQ   = 0x88A8 // ETH_P_8021AD
	ethVLANQ  = 0x9100 // 部分设备的外层 VLAN
	maxV6Exts = 8
)

const (
	ipTCP   = 6
	ipUDP   = 17
	synOnly = 0x02
)

// IPv6 扩展头协议号
const (
	ipv6HopByHop = 0
	ipv6Routing  = 43
	ipv6Fragment = 44
	ipv6AH       = 51
	ipv6DestOpts = 60
)

// IPv6 头内的字段偏移量
const (
	offV6NextHdr = 6 // Next Header
	offV6SrcIP   = 8 // 源地址，16 字节
)

// Scanner eBPF 扫描检测器
type Scanner struct {
	prog      *ebpf.Program
	events    *ebpf.Map
	ports     *ebpf.Map // 监听端口白名单，命中则跳过
	handles   map[string]*ifaceHandle
	reader    *ringbuf.Reader
	eventsCh  chan Event
	stopCh    chan struct{}
	mu        sync.Mutex
	t         *gotext.Locale
	log       *slog.Logger
	lastPorts map[uint16]bool
}

// New 加载 eBPF 程序并挂载到指定网卡
func New(ifaces []string, t *gotext.Locale, log *slog.Logger) (*Scanner, error) {
	if len(ifaces) == 0 {
		defaultIface := DefaultInterface()
		if defaultIface == "" {
			return nil, errors.New("no available network interface found")
		}
		ifaces = []string{defaultIface}
	}

	events, err := ebpf.NewMap(&ebpf.MapSpec{
		Type:       ebpf.RingBuf,
		MaxEntries: ringBufSize,
	})
	if err != nil {
		return nil, fmt.Errorf("failed to create ring buffer: %w", err)
	}

	ports, err := newPortsMap()
	if err != nil {
		_ = events.Close()
		return nil, fmt.Errorf("failed to create ports whitelist map: %w", err)
	}

	prog, err := buildDetector(events, ports)
	if err != nil {
		_ = events.Close()
		_ = ports.Close()
		return nil, fmt.Errorf("failed to load eBPF program: %w", err)
	}

	s := &Scanner{
		prog:      prog,
		events:    events,
		ports:     ports,
		handles:   make(map[string]*ifaceHandle),
		eventsCh:  make(chan Event, 4096),
		stopCh:    make(chan struct{}),
		t:         t,
		log:       log,
		lastPorts: make(map[uint16]bool),
	}

	// 单个网卡挂载失败时跳过，全部失败才报错
	for _, ifaceName := range ifaces {
		if err := s.attach(ifaceName); err != nil {
			log.Warn(t.Get("failed to attach scan detector, skip interface"),
				slog.String("iface", ifaceName), slog.Any("err", err))
		}
	}
	if len(s.handles) == 0 {
		_ = s.Close()
		return nil, errors.New("no interface attached")
	}

	reader, err := ringbuf.NewReader(events)
	if err != nil {
		_ = s.Close()
		return nil, fmt.Errorf("failed to create ring buffer reader: %w", err)
	}
	s.reader = reader

	s.syncPorts()

	go s.readLoop()
	go s.portsLoop()

	return s, nil
}

func (s *Scanner) Events() <-chan Event {
	return s.eventsCh
}

func (s *Scanner) Close() error {
	s.mu.Lock()
	defer s.mu.Unlock()

	select {
	case <-s.stopCh:
	default:
		close(s.stopCh)
	}

	if s.reader != nil {
		_ = s.reader.Close()
	}

	for name, h := range s.handles {
		if err := h.link.Close(); err != nil {
			s.log.Warn(s.t.Get("failed to detach eBPF program"), slog.String("iface", name), slog.Any("err", err))
			continue
		}
		s.log.Info(s.t.Get("eBPF scan detector detached"), slog.String("iface", name))
	}

	if s.prog != nil {
		_ = s.prog.Close()
	}
	if s.events != nil {
		_ = s.events.Close()
	}
	if s.ports != nil {
		_ = s.ports.Close()
	}

	return nil
}

// attach 把程序挂载到网卡的 TC ingress
func (s *Scanner) attach(ifaceName string) error {
	iface, err := net.InterfaceByName(ifaceName)
	if err != nil {
		return fmt.Errorf("failed to get interface %s: %w", ifaceName, err)
	}

	l, err := link.AttachTCX(link.TCXOptions{
		Interface: iface.Index,
		Program:   s.prog,
		Attach:    ebpf.AttachTCXIngress,
	})
	if err != nil {
		return fmt.Errorf("failed to attach TCX to %s: %w", ifaceName, err)
	}

	s.handles[ifaceName] = &ifaceHandle{link: l}
	s.log.Info(s.t.Get("eBPF scan detector attached"), slog.String("iface", ifaceName))

	return nil
}

// readLoop 持续读取 Ring Buffer 事件
func (s *Scanner) readLoop() {
	defer close(s.eventsCh)

	for {
		record, err := s.reader.Read()
		if err != nil {
			if errors.Is(err, ringbuf.ErrClosed) {
				return
			}
			s.log.Warn(s.t.Get("failed to read ring buffer"), slog.Any("err", err))
			continue
		}

		if len(record.RawSample) < eventSize {
			continue
		}

		select {
		case s.eventsCh <- s.parseEvent(record.RawSample):
		default:
		}
	}
}

// portsLoop 定时同步监听端口白名单
func (s *Scanner) portsLoop() {
	ticker := time.NewTicker(30 * time.Second)
	defer ticker.Stop()
	for {
		select {
		case <-s.stopCh:
			return
		case <-ticker.C:
			s.syncPorts()
		}
	}
}

// syncPorts 把当前监听端口同步到 BPF map
func (s *Scanner) syncPorts() {
	newPorts := s.readListeningPorts()

	for port := range s.lastPorts {
		if !newPorts[port] {
			_ = s.ports.Delete(uint32(port))
		}
	}

	for port := range newPorts {
		if !s.lastPorts[port] {
			_ = s.ports.Put(uint32(port), uint8(1))
		}
	}

	s.lastPorts = newPorts
}

// readListeningPorts 从 /proc 读取监听端口
func (s *Scanner) readListeningPorts() map[uint16]bool {
	ports := make(map[uint16]bool)
	// TCP 的 0A 状态为 LISTEN
	s.parseProcNet("/proc/net/tcp", "0A", ports)
	s.parseProcNet("/proc/net/tcp6", "0A", ports)
	// UDP 的 07 状态为未连接的绑定端口
	s.parseProcNet("/proc/net/udp", "07", ports)
	s.parseProcNet("/proc/net/udp6", "07", ports)
	return ports
}

// parseProcNet 从 /proc/net 文件提取指定状态的本地端口
func (s *Scanner) parseProcNet(path, state string, ports map[uint16]bool) {
	data, err := os.ReadFile(path)
	if err != nil {
		return
	}
	for line := range strings.SplitSeq(string(data), "\n") {
		fields := strings.Fields(line)
		if len(fields) < 4 || fields[3] != state {
			continue
		}
		// local_address 形如 00000000:0050，端口为十六进制
		idx := strings.LastIndex(fields[1], ":")
		if idx < 0 {
			continue
		}
		port, err := strconv.ParseUint(fields[1][idx+1:], 16, 16)
		if err != nil {
			continue
		}
		ports[uint16(port)] = true
	}
}

// parseEvent 按 eventSize 的布局解析原始事件
func (s *Scanner) parseEvent(data []byte) Event {
	version := data[19]

	var ip net.IP
	if version == 6 {
		ip = make(net.IP, 16)
		copy(ip, data[0:16])
	} else {
		ip = net.IPv4(data[0], data[1], data[2], data[3])
	}

	dstPort := binary.NativeEndian.Uint16(data[16:18])
	proto := data[18]

	protoStr := "tcp"
	if proto == ipUDP {
		protoStr = "udp"
	}

	return Event{
		SourceIP:  ip.String(),
		Port:      dstPort,
		Protocol:  protoStr,
		Timestamp: time.Now(),
	}
}

// ifaceHandle 单个网卡的 eBPF 挂载句柄
type ifaceHandle struct {
	link link.Link
}

// Supported 在 lo 上试挂载 TCX 以检测 eBPF 支持
func Supported() bool {
	events, err := ebpf.NewMap(&ebpf.MapSpec{
		Type:       ebpf.RingBuf,
		MaxEntries: ringBufSize,
	})
	if err != nil {
		return false
	}
	defer func() { _ = events.Close() }()

	ports, err := newPortsMap()
	if err != nil {
		return false
	}
	defer func() { _ = ports.Close() }()

	prog, err := buildDetector(events, ports)
	if err != nil {
		return false
	}
	defer func() { _ = prog.Close() }()

	iface, err := net.InterfaceByName("lo")
	if err != nil {
		return true // 无 lo 时只验证程序可加载
	}
	l, err := link.AttachTCX(link.TCXOptions{
		Interface: iface.Index,
		Program:   prog,
		Attach:    ebpf.AttachTCXIngress,
	})
	if err != nil {
		return false
	}
	_ = l.Close()
	return true
}

// newPortsMap 创建按需分配的监听端口白名单 map
func newPortsMap() (*ebpf.Map, error) {
	return ebpf.NewMap(&ebpf.MapSpec{
		Type:       ebpf.Hash,
		KeySize:    4, // uint32
		ValueSize:  1, // uint8
		MaxEntries: 65536,
		Flags:      unix.BPF_F_NO_PREALLOC,
	})
}

// buildDetector 构建捕获非白名单端口 SYN、UDP 包的程序
func buildDetector(events, ports *ebpf.Map) (*ebpf.Program, error) {
	emitEvent := func(proto int64) asm.Instructions {
		return asm.Instructions{
			asm.StoreMem(asm.RFP, -24, asm.R9, asm.Word),
			asm.LoadMapPtr(asm.R1, ports.FD()),
			asm.Mov.Reg(asm.R2, asm.RFP),
			asm.Add.Imm(asm.R2, -24),
			asm.FnMapLookupElem.Call(),
			asm.JNE.Imm(asm.R0, 0, "exit"),

			asm.StoreMem(asm.RFP, -4, asm.R9, asm.Half),
			asm.StoreImm(asm.RFP, -2, proto, asm.Byte),

			asm.LoadMapPtr(asm.R1, events.FD()),
			asm.Mov.Reg(asm.R2, asm.RFP),
			asm.Add.Imm(asm.R2, -eventSize),
			asm.Mov.Imm(asm.R3, eventSize),
			asm.Mov.Imm(asm.R4, 0),
			asm.FnRingbufOutput.Call(),
			asm.Ja.Label("exit"),
		}
	}

	tcpHandler := func(sym string) asm.Instructions {
		insns := asm.Instructions{
			asm.Mov.Reg(asm.R2, asm.R4).WithSymbol(sym),
			asm.Add.Imm(asm.R2, tcpLen),
			asm.JGT.Reg(asm.R2, asm.R7, "exit"),

			// 忽略 ECE、CWR 后只允许 SYN
			asm.LoadMem(asm.R2, asm.R4, 13, asm.Byte),
			asm.And.Imm(asm.R2, 0x3f),
			asm.JNE.Imm(asm.R2, synOnly, "exit"),

			// 目标端口
			asm.LoadMem(asm.R2, asm.R4, 2, asm.Half),
			asm.HostTo(asm.BE, asm.R2, asm.Half),
			asm.Mov.Reg(asm.R9, asm.R2),
		}

		insns = append(insns, emitEvent(ipTCP)...)
		return insns
	}

	udpHandler := func(sym string) asm.Instructions {
		insns := asm.Instructions{
			asm.Mov.Reg(asm.R2, asm.R4).WithSymbol(sym),
			asm.Add.Imm(asm.R2, udpLen),
			asm.JGT.Reg(asm.R2, asm.R7, "exit"),

			// 来自这些源端口的 UDP 包视为本机请求的响应
			asm.LoadMem(asm.R2, asm.R4, 0, asm.Half),
			asm.HostTo(asm.BE, asm.R2, asm.Half),
			asm.JEq.Imm(asm.R2, 53, "exit"),   // DNS
			asm.JEq.Imm(asm.R2, 67, "exit"),   // DHCP Server
			asm.JEq.Imm(asm.R2, 68, "exit"),   // DHCP Client/Relay
			asm.JEq.Imm(asm.R2, 123, "exit"),  // NTP
			asm.JEq.Imm(asm.R2, 443, "exit"),  // QUIC
			asm.JEq.Imm(asm.R2, 500, "exit"),  // IKE (IPsec)
			asm.JEq.Imm(asm.R2, 546, "exit"),  // DHCPv6 Client
			asm.JEq.Imm(asm.R2, 547, "exit"),  // DHCPv6 Server
			asm.JEq.Imm(asm.R2, 853, "exit"),  // DoQ (DNS over QUIC)
			asm.JEq.Imm(asm.R2, 4500, "exit"), // IPsec NAT-T
			asm.JEq.Imm(asm.R2, 5353, "exit"), // mDNS

			// 目标端口
			asm.LoadMem(asm.R2, asm.R4, 2, asm.Half),
			asm.HostTo(asm.BE, asm.R2, asm.Half),
			asm.Mov.Reg(asm.R9, asm.R2),
		}

		insns = append(insns, emitEvent(ipUDP)...)
		return insns
	}

	// 解析一层 IPv6 扩展头，R4 指向当前头，R8 为 Next Header
	ipv6ExtStep := func(sym, next, dispatch string) asm.Instructions {
		generic := sym + "_generic"
		fragment := sym + "_fragment"
		ah := sym + "_ah"

		return asm.Instructions{
			asm.Mov.Reg(asm.R2, asm.R8).WithSymbol(sym),
			asm.JEq.Imm(asm.R2, ipv6HopByHop, generic),
			asm.JEq.Imm(asm.R2, ipv6Routing, generic),
			asm.JEq.Imm(asm.R2, ipv6DestOpts, generic),
			asm.JEq.Imm(asm.R2, ipv6Fragment, fragment),
			asm.JEq.Imm(asm.R2, ipv6AH, ah),
			asm.Ja.Label(dispatch),

			asm.Mov.Reg(asm.R9, asm.R4).WithSymbol(generic),
			asm.Add.Imm(asm.R9, 2),
			asm.JGT.Reg(asm.R9, asm.R7, "exit"),
			asm.LoadMem(asm.R2, asm.R4, 0, asm.Byte), // Next Header
			asm.LoadMem(asm.R3, asm.R4, 1, asm.Byte), // Hdr Ext Len
			asm.LSh.Imm(asm.R3, 3),
			asm.Add.Imm(asm.R3, 8),
			asm.Mov.Reg(asm.R9, asm.R4),
			asm.Add.Reg(asm.R9, asm.R3),
			asm.JGT.Reg(asm.R9, asm.R7, "exit"),
			asm.Mov.Reg(asm.R8, asm.R2),
			asm.Mov.Reg(asm.R4, asm.R9),
			asm.Ja.Label(next),

			// Fragment 头只接受首片
			asm.Mov.Reg(asm.R9, asm.R4).WithSymbol(fragment),
			asm.Add.Imm(asm.R9, 8),
			asm.JGT.Reg(asm.R9, asm.R7, "exit"),
			asm.LoadMem(asm.R2, asm.R4, 0, asm.Byte), // Next Header
			asm.LoadMem(asm.R3, asm.R4, 2, asm.Half),
			asm.HostTo(asm.BE, asm.R3, asm.Half),
			asm.And.Imm(asm.R3, 0xfff8), // Fragment Offset
			asm.JNE.Imm(asm.R3, 0, "exit"),
			asm.Mov.Reg(asm.R8, asm.R2),
			asm.Mov.Reg(asm.R4, asm.R9),
			asm.Ja.Label(next),

			asm.Mov.Reg(asm.R9, asm.R4).WithSymbol(ah),
			asm.Add.Imm(asm.R9, 2),
			asm.JGT.Reg(asm.R9, asm.R7, "exit"),
			asm.LoadMem(asm.R2, asm.R4, 0, asm.Byte), // Next Header
			asm.LoadMem(asm.R3, asm.R4, 1, asm.Byte), // Payload Len
			asm.Add.Imm(asm.R3, 2),
			asm.LSh.Imm(asm.R3, 2),
			asm.Mov.Reg(asm.R9, asm.R4),
			asm.Add.Reg(asm.R9, asm.R3),
			asm.JGT.Reg(asm.R9, asm.R7, "exit"),
			asm.Mov.Reg(asm.R8, asm.R2),
			asm.Mov.Reg(asm.R4, asm.R9),
			asm.Ja.Label(next),
		}
	}

	var insns asm.Instructions

	insns = append(insns,
		asm.LoadMem(asm.R6, asm.R1, skbData, asm.Word),
		asm.LoadMem(asm.R7, asm.R1, skbDataEnd, asm.Word),
	)

	insns = append(insns,
		asm.Mov.Reg(asm.R2, asm.R6),
		asm.Add.Imm(asm.R2, ethLen),
		asm.JGT.Reg(asm.R2, asm.R7, "exit"),
	)

	insns = append(insns,
		asm.LoadMem(asm.R0, asm.R6, 12, asm.Half),
		asm.HostTo(asm.BE, asm.R0, asm.Half),

		asm.JEq.Imm(asm.R0, ethIPv4, "no_vlan"),
		asm.JEq.Imm(asm.R0, ethIPv6, "no_vlan"),
		asm.JEq.Imm(asm.R0, ethVLAN, "vlan1"),
		asm.JEq.Imm(asm.R0, ethQinQ, "vlan1"),
		asm.JEq.Imm(asm.R0, ethVLANQ, "vlan1"),
		asm.Ja.Label("exit"),

		asm.Mov.Reg(asm.R5, asm.R6).WithSymbol("no_vlan"),
		asm.Add.Imm(asm.R5, ethLen),
		asm.Ja.Label("l3dispatch"),

		asm.Mov.Reg(asm.R2, asm.R6).WithSymbol("vlan1"),
		asm.Add.Imm(asm.R2, ethLen+4),
		asm.JGT.Reg(asm.R2, asm.R7, "exit"),
		asm.LoadMem(asm.R0, asm.R6, 16, asm.Half),
		asm.HostTo(asm.BE, asm.R0, asm.Half),
		asm.JEq.Imm(asm.R0, ethVLAN, "vlan2"),
		asm.JEq.Imm(asm.R0, ethQinQ, "vlan2"),
		asm.JEq.Imm(asm.R0, ethVLANQ, "vlan2"),
		asm.Mov.Reg(asm.R5, asm.R6),
		asm.Add.Imm(asm.R5, ethLen+4),
		asm.Ja.Label("l3dispatch"),

		asm.Mov.Reg(asm.R2, asm.R6).WithSymbol("vlan2"),
		asm.Add.Imm(asm.R2, ethLen+8),
		asm.JGT.Reg(asm.R2, asm.R7, "exit"),
		asm.LoadMem(asm.R0, asm.R6, 20, asm.Half),
		asm.HostTo(asm.BE, asm.R0, asm.Half),
		asm.Mov.Reg(asm.R5, asm.R6),
		asm.Add.Imm(asm.R5, ethLen+8),
	)

	// R0 为 EtherType，R5 指向 L3 头
	insns = append(insns,
		asm.JEq.Imm(asm.R0, ethIPv4, "ipv4").WithSymbol("l3dispatch"),
		asm.JEq.Imm(asm.R0, ethIPv6, "ipv6"),
		asm.Ja.Label("exit"),
	)

	insns = append(insns,
		asm.Mov.Reg(asm.R2, asm.R5).WithSymbol("ipv4"),
		asm.Add.Imm(asm.R2, ipLen),
		asm.JGT.Reg(asm.R2, asm.R7, "exit"),

		// Version + IHL
		asm.LoadMem(asm.R2, asm.R5, 0, asm.Byte),
		asm.Mov.Reg(asm.R3, asm.R2),
		asm.RSh.Imm(asm.R3, 4),
		asm.JNE.Imm(asm.R3, 4, "exit"),
		asm.And.Imm(asm.R2, 0x0f),
		asm.LSh.Imm(asm.R2, 2), // IHL * 4
		asm.JLT.Imm(asm.R2, ipLen, "exit"),
		asm.Mov.Reg(asm.R3, asm.R5),
		asm.Add.Reg(asm.R3, asm.R2),
		asm.JGT.Reg(asm.R3, asm.R7, "exit"),

		// 只处理分片偏移为 0 的包
		asm.LoadMem(asm.R3, asm.R5, 6, asm.Half),
		asm.HostTo(asm.BE, asm.R3, asm.Half),
		asm.And.Imm(asm.R3, 0x1fff),
		asm.JNE.Imm(asm.R3, 0, "exit"),

		// 协议和源 IP
		asm.LoadMem(asm.R8, asm.R5, 9, asm.Byte),
		asm.LoadMem(asm.R9, asm.R5, 12, asm.Word),

		// 栈上按 eventSize 的布局组装事件
		asm.StoreMem(asm.RFP, -20, asm.R9, asm.Word),
		asm.StoreImm(asm.RFP, -16, 0, asm.Word),
		asm.StoreImm(asm.RFP, -12, 0, asm.Word),
		asm.StoreImm(asm.RFP, -8, 0, asm.Word),
		asm.StoreImm(asm.RFP, -1, 4, asm.Byte),

		// R4 指向 L4 头
		asm.Mov.Reg(asm.R4, asm.R5),
		asm.Add.Reg(asm.R4, asm.R2),

		asm.JEq.Imm(asm.R8, ipTCP, "tcp"),
		asm.JEq.Imm(asm.R8, ipUDP, "udp"),
		asm.Ja.Label("exit"),
	)

	insns = append(insns,
		asm.Mov.Reg(asm.R2, asm.R5).WithSymbol("ipv6"),
		asm.Add.Imm(asm.R2, ipv6Len),
		asm.JGT.Reg(asm.R2, asm.R7, "exit"),

		asm.LoadMem(asm.R2, asm.R5, 0, asm.Byte),
		asm.RSh.Imm(asm.R2, 4),
		asm.JNE.Imm(asm.R2, 6, "exit"),

		asm.LoadMem(asm.R8, asm.R5, offV6NextHdr, asm.Byte),

		asm.LoadMem(asm.R2, asm.R5, offV6SrcIP, asm.Word),
		asm.StoreMem(asm.RFP, -20, asm.R2, asm.Word),
		asm.LoadMem(asm.R2, asm.R5, offV6SrcIP+4, asm.Word),
		asm.StoreMem(asm.RFP, -16, asm.R2, asm.Word),
		asm.LoadMem(asm.R2, asm.R5, offV6SrcIP+8, asm.Word),
		asm.StoreMem(asm.RFP, -12, asm.R2, asm.Word),
		asm.LoadMem(asm.R2, asm.R5, offV6SrcIP+12, asm.Word),
		asm.StoreMem(asm.RFP, -8, asm.R2, asm.Word),
		asm.StoreImm(asm.RFP, -1, 6, asm.Byte),

		// R4 指向 IPv6 负载起始
		asm.Mov.Reg(asm.R4, asm.R5),
		asm.Add.Imm(asm.R4, ipv6Len),
		asm.Ja.Label("v6ext_0"),
	)

	// 展开为固定层数，verifier 不接受复杂循环
	for i := range maxV6Exts {
		start := fmt.Sprintf("v6ext_%d", i)
		next := "v6dispatch"
		if i < maxV6Exts-1 {
			next = fmt.Sprintf("v6ext_%d", i+1)
		}
		insns = append(insns, ipv6ExtStep(start, next, "v6dispatch")...)
	}

	insns = append(insns,
		asm.Mov.Reg(asm.R2, asm.R8).WithSymbol("v6dispatch"),
		asm.JEq.Imm(asm.R2, ipTCP, "tcp"),
		asm.JEq.Imm(asm.R2, ipUDP, "udp"),
		asm.Ja.Label("exit"),
	)

	insns = append(insns, tcpHandler("tcp")...)
	insns = append(insns, udpHandler("udp")...)

	insns = append(insns,
		asm.Mov.Imm(asm.R0, 0).WithSymbol("exit"),
		asm.Return(),
	)

	return ebpf.NewProgram(&ebpf.ProgramSpec{
		Name:         "scan_detector",
		Type:         ebpf.SchedCLS,
		Instructions: insns,
	})
}
