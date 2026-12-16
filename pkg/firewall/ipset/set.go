// Package ipset 解析 IP 列表并下发 nftables 过滤表
package ipset

import (
	"bufio"
	"fmt"
	"io"
	"net/netip"
	"slices"
	"strings"
)

// Set 按地址族分开、有序且互不重叠相邻的地址段
type Set struct {
	v4 []Range
	v6 []Range
}

// newSet 按地址族排序并合并重叠或相邻的地址段
func newSet(ranges []Range) Set {
	slices.SortFunc(ranges, func(a, b Range) int {
		return a.From.Compare(b.From)
	})

	var set Set
	for _, rg := range ranges {
		family := &set.v6
		if rg.From.Is4() {
			family = &set.v4
		}
		if n := len(*family); n > 0 {
			last := &(*family)[n-1]
			// Next 无效说明上一段已到地址空间末尾
			if next := last.To.Next(); !next.IsValid() || rg.From.Compare(next) <= 0 {
				if rg.To.Compare(last.To) > 0 {
					last.To = rg.To
				}
				continue
			}
		}
		*family = append(*family, rg)
	}

	return set
}

// Parse 从文本列表读出集合，每行取首个字段
func Parse(r io.Reader) (Set, error) {
	var ranges []Range
	scanner := bufio.NewScanner(r)
	for scanner.Scan() {
		field := strings.TrimSpace(scanner.Text())
		if i := strings.IndexAny(field, " \t#;,"); i >= 0 {
			field = field[:i]
		}
		// ::ffff:0:0/96 会还原为全部 IPv4，不能拦截
		if rg, ok := parseRange(field); ok && !rg.isAll() {
			ranges = append(ranges, rg)
		}
	}
	if err := scanner.Err(); err != nil {
		return Set{}, err
	}

	return newSet(ranges), nil
}

// Of 由地址、CIDR 或地址段组成集合
func Of(entries ...string) Set {
	ranges := make([]Range, 0, len(entries))
	for _, entry := range entries {
		if rg, ok := parseRange(entry); ok {
			ranges = append(ranges, rg)
		}
	}

	return newSet(ranges)
}

func Union(sets ...Set) Set {
	var ranges []Range
	for _, set := range sets {
		ranges = append(ranges, set.v4...)
		ranges = append(ranges, set.v6...)
	}

	return newSet(ranges)
}

// Len 返回合并后的地址段数
func (s Set) Len() int {
	return len(s.v4) + len(s.v6)
}

// WriteTo 每行写一个地址段，可由 Parse 读回
func (s Set) WriteTo(w io.Writer) (int64, error) {
	bw := bufio.NewWriter(w)
	var n int64
	for _, rg := range slices.Concat(s.v4, s.v6) {
		written, err := fmt.Fprintln(bw, rg)
		n += int64(written)
		if err != nil {
			return n, err
		}
	}

	return n, bw.Flush()
}

// Range 一段连续的同族地址，From 不大于 To
type Range struct {
	From netip.Addr
	To   netip.Addr
}

// String 返回 nft 与 Parse 都能识别的写法
func (r Range) String() string {
	if r.From == r.To {
		return r.From.String()
	}
	return r.From.String() + "-" + r.To.String()
}

// isAll 是否覆盖整个 IPv4 或 IPv6 地址空间
func (r Range) isAll() bool {
	return !r.From.Prev().IsValid() && !r.To.Next().IsValid()
}

// parseRange 解析地址、CIDR 或 起-止 形式的地址段
func parseRange(s string) (Range, bool) {
	if from, to, ok := strings.Cut(s, "-"); ok {
		start, err := netip.ParseAddr(from)
		if err != nil {
			return Range{}, false
		}
		end, err := netip.ParseAddr(to)
		if err != nil {
			return Range{}, false
		}
		rg := Range{From: start.Unmap(), To: end.Unmap()}
		valid := rg.From.Zone() == "" && rg.To.Zone() == "" && rg.From.Is4() == rg.To.Is4() && rg.From.Compare(rg.To) <= 0
		return rg, valid
	}

	if strings.Contains(s, "/") {
		prefix, err := netip.ParsePrefix(s)
		if err != nil {
			return Range{}, false
		}
		// 映射地址还原成 IPv4 前缀
		if addr := prefix.Addr(); addr.Is4In6() && prefix.Bits() >= 96 {
			prefix = netip.PrefixFrom(addr.Unmap(), prefix.Bits()-96)
		}
		prefix = prefix.Masked()
		// 把主机位全部置 1 得到末尾地址
		last := prefix.Addr().AsSlice()
		for i := prefix.Bits(); i < len(last)*8; i++ {
			last[i/8] |= 1 << (7 - i%8)
		}
		to, _ := netip.AddrFromSlice(last)
		return Range{From: prefix.Addr(), To: to}, true
	}

	addr, err := netip.ParseAddr(s)
	if err != nil || addr.Zone() != "" {
		return Range{}, false
	}
	addr = addr.Unmap()
	return Range{From: addr, To: addr}, true
}
