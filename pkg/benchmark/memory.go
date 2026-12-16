package benchmark

import (
	"context"
	"errors"
	"math"
	"runtime"
	"syscall"
	"time"

	"github.com/shirou/gopsutil/v4/mem"
)

const (
	// memoryBlock 单次拷贝字节数，须大于末级缓存
	memoryBlock = 48 << 20
	// memoryReserve 给系统预留的可用内存
	memoryReserve = 64 << 20
	// memoryBatch 延迟测试每一轮的访问次数
	memoryBatch = 1 << 18

	// memoryWindow 带宽和延迟各自的测量时长
	memoryWindow = time.Second

	// 1000 分对应的拷贝带宽与访问延迟，按主流云服务器估算
	memoryBandwidthBaseline = 10 << 30
	memoryLatencyBaseline   = 100
)

// ErrNoMemory 可用内存放不下测试缓冲区
var ErrNoMemory = errors.New("not enough available memory")

type MemoryResult struct {
	Score int `json:"score"`
	// Bandwidth 大块拷贝的速度，字节/秒
	Bandwidth float64 `json:"bandwidth"`
	// Latency 随机访问一次的耗时，纳秒
	Latency float64 `json:"latency"`
}

// Memory 测试内存性能
func Memory(ctx context.Context) (MemoryResult, error) {
	stat, err := mem.VirtualMemoryWithContext(ctx)
	if err != nil {
		return MemoryResult{}, err
	}
	if stat.Available < 2*memoryBlock+memoryReserve {
		return MemoryResult{}, ErrNoMemory
	}
	return memory(ctx, memoryBlock, memoryWindow)
}

func memory(ctx context.Context, block int, window time.Duration) (MemoryResult, error) {
	// 用 mmap 分配，用完立即归还系统
	buf, err := syscall.Mmap(-1, 0, 2*block, syscall.PROT_READ|syscall.PROT_WRITE, syscall.MAP_ANON|syscall.MAP_PRIVATE)
	if err != nil {
		return MemoryResult{}, err
	}
	defer func() { _ = syscall.Munmap(buf) }()
	smallPages(buf)

	src, dst := buf[:block], buf[block:]
	// 未写过的页都映射到零页，须先填充
	noise(src, 8)
	copy(dst, src)

	result := MemoryResult{
		Bandwidth: memoryBandwidth(ctx, dst, src, window),
		Latency:   memoryLatency(ctx, buf, window),
	}
	result.Score = score(geomean(result.Bandwidth/memoryBandwidthBaseline, memoryLatencyBaseline/result.Latency))
	return result, ctx.Err()
}

// memoryBandwidth 返回最快一轮的拷贝带宽
func memoryBandwidth(ctx context.Context, dst, src []byte, window time.Duration) float64 {
	best := time.Duration(math.MaxInt64)
	for start := time.Now(); ctx.Err() == nil; {
		begin := time.Now()
		copy(dst, src)
		now := time.Now()
		best = min(best, now.Sub(begin))
		if now.Sub(start) >= window {
			break
		}
	}
	return float64(len(src)) / best.Seconds()
}

// memoryLatency 返回最快一轮的平均随机访问耗时
func memoryLatency(ctx context.Context, data []byte, window time.Duration) float64 {
	size := uint64(len(data))
	best := time.Duration(math.MaxInt64)
	var x uint64
	for start := time.Now(); ctx.Err() == nil; {
		begin := time.Now()
		for range memoryBatch {
			// 地址依赖上次读到的值，阻止 CPU 并行读取
			x = (x+uint64(data[(x>>32)*size>>32]))*6364136223846793005 + 1442695040888963407
		}
		now := time.Now()
		best = min(best, now.Sub(begin))
		if now.Sub(start) >= window {
			break
		}
	}
	// 防止编译器把内存读取当作死代码消除
	runtime.KeepAlive(x)
	return float64(best.Nanoseconds()) / memoryBatch
}
