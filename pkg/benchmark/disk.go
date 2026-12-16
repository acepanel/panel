package benchmark

import "errors"

var (
	// ErrMemoryFS 目录位于内存文件系统
	ErrMemoryFS = errors.New("directory is on a memory file system")
	// ErrDirectIO 文件系统不支持直写
	ErrDirectIO = errors.New("file system does not support direct io")
	// ErrNoSpace 剩余空间放不下测试文件
	ErrNoSpace = errors.New("not enough free disk space")
)

type DiskResult struct {
	Score int `json:"score"`
	// SeqRead、SeqWrite 顺序读写速度，字节/秒
	SeqRead  float64 `json:"seq_read"`
	SeqWrite float64 `json:"seq_write"`
	// RandRead、RandWrite 4K 随机 IOPS
	RandRead  float64 `json:"rand_read"`
	RandWrite float64 `json:"rand_write"`
}
