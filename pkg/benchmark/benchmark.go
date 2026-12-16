// Package benchmark 面板跑分的各项测试
package benchmark

import (
	"context"
	"math"
	"math/rand/v2"
	"runtime"
	"sync"
	"sync/atomic"
	"time"
)

// op 执行一次工作并返回结果摘要
type op func() uint64

// timing 一次测量的预热时长、每轮最短时长和计时轮数
type timing struct {
	warmup time.Duration
	window time.Duration
	rounds int
}

// measure 并发执行各 op，返回最高一轮的每秒总次数
func measure(ctx context.Context, t timing, ops []op) float64 {
	start := time.Now().Add(t.warmup)
	rates := make([][]float64, len(ops))
	var measuring atomic.Int64
	measuring.Store(int64(len(ops)))

	var wg sync.WaitGroup
	for i, run := range ops {
		rates[i] = make([]float64, t.rounds)
		wg.Go(func() {
			var sink uint64
			for time.Now().Before(start) && ctx.Err() == nil {
				sink += run()
			}
			// 每轮从上一轮结束时起算，不按固定时刻切轮
			for round := range t.rounds {
				begin, count := time.Now(), 0
				for ctx.Err() == nil {
					sink += run()
					count++
					if elapsed := time.Since(begin); elapsed >= t.window {
						rates[i][round] = float64(count) / elapsed.Seconds()
						break
					}
				}
			}
			// 测完后继续陪跑，保持其它线程收尾时的负载不变
			measuring.Add(-1)
			for measuring.Load() > 0 && ctx.Err() == nil {
				sink += run()
			}
			// 防止编译器把 op 的计算当作死代码消除
			runtime.KeepAlive(sink)
		})
	}
	wg.Wait()

	best := 0.0
	for round := range t.rounds {
		total := 0.0
		for i := range ops {
			total += rates[i][round]
		}
		best = max(best, total)
	}
	return best
}

// score 把相对基准的倍数换算成分数
func score(ratio float64) int {
	// baseScore 与基准持平时每一项的得分
	const baseScore = 1000

	if math.IsNaN(ratio) || math.IsInf(ratio, 0) {
		return 0
	}
	return int(math.Round(ratio * baseScore))
}

// geomean 计算等权几何平均
func geomean(ratios ...float64) float64 {
	sum := 0.0
	for _, ratio := range ratios {
		sum += math.Log(ratio)
	}
	return math.Exp(sum / float64(len(ratios)))
}

// noise 用固定种子的伪随机字节填满 buf
func noise(buf []byte, seed byte) {
	_, _ = rand.NewChaCha8([32]byte{seed}).Read(buf)
}
