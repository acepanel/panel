package benchmark

import "syscall"

// smallPages 禁止 buf 使用透明大页
func smallPages(buf []byte) {
	_ = syscall.Madvise(buf, syscall.MADV_NOHUGEPAGE)
}
