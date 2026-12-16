package firewall

import (
	"cmp"
	"context"
	"fmt"
	"os"
	"os/exec"
	"slices"
	"strings"
	"sync"

	"github.com/samber/lo"

	"github.com/acepanel/panel/v3/pkg/shell"
)

// mu 串行化防火墙变更，ufw 并发写规则会互相覆盖
var mu sync.Mutex

var (
	firewalldBackend = newFirewalld()
	ufwBackend       = newUFW()
)

// Firewall 防火墙统一接口
type Firewall interface {
	backend
	// Name 返回防火墙软件名，未检测到时为空
	Name() string
}

func NewFirewall() Firewall {
	return lockedFirewall{}
}

// OpenPort 在防火墙运行时放行入站端口，返回防火墙是否运行
func OpenPort(ctx context.Context, port uint, protocol Protocol) (bool, error) {
	fw := NewFirewall()
	running, err := fw.Status(ctx)
	if err != nil || !running {
		return false, err
	}

	return true, fw.Port(ctx, FireInfo{
		Type:      TypeNormal,
		PortStart: port,
		PortEnd:   port,
		Protocol:  protocol,
		Strategy:  StrategyAccept,
		Direction: DirectionIn,
	}, OperationAdd)
}

// backend 防火墙软件的实现，无需自行加锁和排序
type backend interface {
	// Status 返回防火墙是否运行
	Status(ctx context.Context) (bool, error)
	Enable(ctx context.Context) error
	Disable(ctx context.Context) error

	ListRule(ctx context.Context) ([]FireInfo, error)
	// Port 添加或删除端口规则
	Port(ctx context.Context, rule FireInfo, operation Operation) error
	// RichRules 添加或删除富规则
	RichRules(ctx context.Context, rule FireInfo, operation Operation) error

	ListForward(ctx context.Context) ([]FireForwardInfo, error)
	// Forward 添加或删除转发规则
	Forward(ctx context.Context, rule Forward, operation Operation) error

	// PingStatus 返回是否允许 Ping
	PingStatus(ctx context.Context) (bool, error)
	UpdatePingStatus(ctx context.Context, status bool) error
}

// detected 探测到的防火墙后端及其软件名
type detected struct {
	backend
	name string
}

// lockedFirewall 串行执行变更且不随 ctx 取消
type lockedFirewall struct{}

func (f lockedFirewall) Status(ctx context.Context) (bool, error) {
	return f.detectFirewall().Status(ctx)
}

func (f lockedFirewall) Enable(ctx context.Context) error {
	mu.Lock()
	defer mu.Unlock()
	return f.detectFirewall().Enable(context.WithoutCancel(ctx))
}

func (f lockedFirewall) Disable(ctx context.Context) error {
	mu.Lock()
	defer mu.Unlock()
	return f.detectFirewall().Disable(context.WithoutCancel(ctx))
}

func (f lockedFirewall) ListRule(ctx context.Context) ([]FireInfo, error) {
	rules, err := f.detectFirewall().ListRule(ctx)
	if err != nil {
		return nil, err
	}

	slices.SortFunc(rules, func(a, b FireInfo) int {
		return cmp.Or(
			cmp.Compare(a.PortStart, b.PortStart),
			cmp.Compare(a.PortEnd, b.PortEnd),
			cmp.Compare(a.Protocol, b.Protocol),
			cmp.Compare(a.Family, b.Family),
			cmp.Compare(a.Strategy, b.Strategy),
			cmp.Compare(a.Direction, b.Direction),
			cmp.Compare(a.Type, b.Type),
		)
	})

	return f.mergeRules(rules), nil
}

func (f lockedFirewall) Port(ctx context.Context, rule FireInfo, operation Operation) error {
	mu.Lock()
	defer mu.Unlock()
	return f.detectFirewall().Port(context.WithoutCancel(ctx), rule, operation)
}

func (f lockedFirewall) RichRules(ctx context.Context, rule FireInfo, operation Operation) error {
	mu.Lock()
	defer mu.Unlock()
	return f.detectFirewall().RichRules(context.WithoutCancel(ctx), rule, operation)
}

func (f lockedFirewall) ListForward(ctx context.Context) ([]FireForwardInfo, error) {
	forwards, err := f.detectFirewall().ListForward(ctx)
	if err != nil {
		return nil, err
	}

	slices.SortFunc(forwards, func(a, b FireForwardInfo) int {
		return cmp.Or(
			cmp.Compare(a.Port, b.Port),
			cmp.Compare(a.TargetPort, b.TargetPort),
			cmp.Compare(a.Protocol, b.Protocol),
			cmp.Compare(a.TargetIP, b.TargetIP),
		)
	})

	return forwards, nil
}

func (f lockedFirewall) Forward(ctx context.Context, rule Forward, operation Operation) error {
	mu.Lock()
	defer mu.Unlock()
	return f.detectFirewall().Forward(context.WithoutCancel(ctx), rule, operation)
}

func (f lockedFirewall) PingStatus(ctx context.Context) (bool, error) {
	return f.detectFirewall().PingStatus(ctx)
}

func (f lockedFirewall) UpdatePingStatus(ctx context.Context, status bool) error {
	mu.Lock()
	defer mu.Unlock()
	return f.detectFirewall().UpdatePingStatus(context.WithoutCancel(ctx), status)
}

func (f lockedFirewall) Name() string {
	return f.detectFirewall().name
}

// detectFirewall 只查 PATH，不执行会阻塞的 firewall-cmd
func (lockedFirewall) detectFirewall() detected {
	if _, err := exec.LookPath("firewall-cmd"); err == nil {
		return detected{firewalldBackend, "firewalld"}
	}
	if _, err := exec.LookPath("ufw"); err == nil {
		return detected{ufwBackend, "ufw"}
	}
	// 都未安装时名字留空
	return detected{firewalldBackend, ""}
}

// mergeRules 把仅协议不同的规则合并为 tcp/udp
func (lockedFirewall) mergeRules(rules []FireInfo) []FireInfo {
	grouped := make(map[string]*FireInfo)
	var order []string

	for i := range rules {
		r := rules[i]
		key := fmt.Sprintf("%s|%s|%s|%d|%d|%s|%s",
			r.Type, r.Family, r.Address, r.PortStart, r.PortEnd, r.Strategy, r.Direction)

		if existing, ok := grouped[key]; ok {
			if existing.Protocol != r.Protocol {
				existing.Protocol = ProtocolTCPUDP
			}
		} else {
			grouped[key] = new(r)
			order = append(order, key)
		}
	}

	return lo.Map(order, func(key string, _ int) FireInfo {
		return *grouped[key]
	})
}

// enableIPForward 打开内核转发并持久化
func enableIPForward(ctx context.Context) {
	_, _ = shell.Execf(ctx, "sysctl -w net.ipv4.ip_forward=1")
	_, _ = shell.Execf(ctx, "sysctl -w net.ipv6.conf.all.forwarding=1")
	_ = os.WriteFile("/etc/sysctl.d/99-acepanel-forward.conf", []byte("net.ipv4.ip_forward=1\nnet.ipv6.conf.all.forwarding=1\n"), 0644)
}

// buildProtocols 拆分协议字符串为列表
func buildProtocols(protocol Protocol) []string {
	return strings.Split(string(protocol), "/")
}
