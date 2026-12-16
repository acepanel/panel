package benchmark

import (
	"context"
	"errors"
	"math/rand/v2"
	"os"
	"path/filepath"
	"strconv"
	"sync/atomic"
	"syscall"
	"time"
	"unsafe"
)

const (
	// diskFileSize 测试文件大小上限，写满后从头覆盖
	diskFileSize    = 512 << 20
	diskSeqBlock    = 1 << 20
	diskRandBlock   = 4 << 10
	diskRandWorkers = 16
	// diskAlign 直写对齐字节数，兼容 4K 扇区
	diskAlign = 4096
	// diskWindow 每项读写测试的测量时长
	diskWindow = 2 * time.Second

	tmpfsMagic = 0x01021994
	ramfsMagic = 0x858458f6

	// 1000 分对应的读写速度，取主流云盘入门规格
	diskSeqBaseline  = 100 << 20
	diskRandBaseline = 3000
)

// blockCursor 按打乱的顺序循环发放 4K 块偏移
type blockCursor struct {
	order []int
	taken atomic.Int64
}

func newBlockCursor(size int64) *blockCursor {
	return &blockCursor{order: rand.Perm(int(size / diskRandBlock))} //nolint:gosec
}

func (c *blockCursor) next() int64 {
	i := (c.taken.Add(1) - 1) % int64(len(c.order))
	return int64(c.order[i]) * diskRandBlock
}

// Disk 测试 dir 所在硬盘的读写性能
func Disk(ctx context.Context, dir string) (DiskResult, error) {
	return disk(ctx, dir, diskFileSize, diskWindow)
}

func disk(ctx context.Context, dir string, fileSize int64, window time.Duration) (DiskResult, error) {
	var stat syscall.Statfs_t
	if err := syscall.Statfs(dir, &stat); err != nil {
		return DiskResult{}, err
	}
	if stat.Type == tmpfsMagic || stat.Type == ramfsMagic {
		return DiskResult{}, ErrMemoryFS
	}
	// 给测试文件之外留出同样大的余量
	if stat.Bavail*uint64(stat.Bsize) < 2*uint64(fileSize) { //nolint:gosec
		return DiskResult{}, ErrNoSpace
	}

	file, err := createDirect(dir)
	if err != nil {
		return DiskResult{}, err
	}
	defer func() { _ = file.Close() }()

	// 顺序写须在先，写出的范围供后三项读写
	var result DiskResult
	var size int64
	if size, result.SeqWrite, err = sequentialWrite(ctx, file, fileSize, window); err != nil {
		return DiskResult{}, err
	}
	if result.SeqRead, err = sequentialRead(ctx, file, size, window); err != nil {
		return DiskResult{}, err
	}
	if result.RandWrite, err = random(ctx, size, window, file.WriteAt, file.Sync); err != nil {
		return DiskResult{}, err
	}
	if result.RandRead, err = random(ctx, size, window, file.ReadAt, nil); err != nil {
		return DiskResult{}, err
	}

	result.Score = score(geomean(
		result.SeqRead/diskSeqBaseline,
		result.SeqWrite/diskSeqBaseline,
		result.RandRead/diskRandBaseline,
		result.RandWrite/diskRandBaseline,
	))
	return result, nil
}

// createDirect 创建直写的测试文件并立即删除
func createDirect(dir string) (*os.File, error) {
	path := filepath.Join(dir, ".benchmark-"+strconv.FormatUint(rand.Uint64(), 36)) //nolint:gosec
	file, err := os.OpenFile(path, os.O_RDWR|os.O_CREATE|os.O_EXCL|syscall.O_DIRECT, 0o600)
	if err != nil {
		// 不支持直写时打开失败也会留下空文件
		_ = os.Remove(path)
		if errors.Is(err, syscall.EINVAL) {
			return nil, ErrDirectIO
		}
		return nil, err
	}
	if err = os.Remove(path); err != nil {
		_ = file.Close()
		return nil, err
	}
	return file, nil
}

// sequentialWrite 返回文件大小和含落盘的写速度
func sequentialWrite(ctx context.Context, file *os.File, limit int64, window time.Duration) (int64, float64, error) {
	block := alignedBlock(diskSeqBlock, 9)
	var written int64
	start := time.Now()
	for written == 0 || time.Since(start) < window {
		if err := ctx.Err(); err != nil {
			return 0, 0, err
		}
		if _, err := file.WriteAt(block, written%limit); err != nil {
			return 0, 0, err
		}
		written += diskSeqBlock
	}
	if err := file.Sync(); err != nil {
		return 0, 0, err
	}
	return min(written, limit), float64(written) / time.Since(start).Seconds(), nil
}

// sequentialRead 最多读一遍，避免重读命中缓存
func sequentialRead(ctx context.Context, file *os.File, size int64, window time.Duration) (float64, error) {
	block := alignedBlock(diskSeqBlock, 10)
	var read int64
	start := time.Now()
	for read < size && (read == 0 || time.Since(start) < window) {
		if err := ctx.Err(); err != nil {
			return 0, err
		}
		if _, err := file.ReadAt(block, read); err != nil {
			return 0, err
		}
		read += diskSeqBlock
	}
	return float64(read) / time.Since(start).Seconds(), nil
}

// random 并发随机读写 4K 块并返回 IOPS
func random(
	ctx context.Context,
	size int64,
	window time.Duration,
	transfer func([]byte, int64) (int, error),
	flush func() error,
) (float64, error) {
	ctx, cancel := context.WithCancelCause(ctx)
	defer cancel(nil)

	cursor := newBlockCursor(size)
	ops := make([]op, diskRandWorkers)
	for i := range ops {
		block := alignedBlock(diskRandBlock, byte(i))
		ops[i] = func() uint64 {
			n, err := transfer(block, cursor.next())
			if err != nil {
				cancel(err)
			}
			return uint64(n) //nolint:gosec
		}
	}

	start := time.Now()
	iops := measure(ctx, timing{window: window, rounds: 1}, ops)
	if err := context.Cause(ctx); err != nil {
		return 0, err
	}
	if flush == nil {
		return iops, nil
	}
	if err := flush(); err != nil {
		return 0, err
	}
	// 按含陪跑在内的总块数和含落盘的总时长计算
	return float64(cursor.taken.Load()) / time.Since(start).Seconds(), nil
}

// alignedBlock 返回对齐且填满随机数据的缓冲区
func alignedBlock(size int, seed byte) []byte {
	buf := make([]byte, size+diskAlign)
	skip := -int(uintptr(unsafe.Pointer(unsafe.SliceData(buf)))) & (diskAlign - 1) //nolint:gosec
	buf = buf[skip:][:size:size]
	noise(buf, seed)
	return buf
}
