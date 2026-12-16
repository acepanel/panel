package confval

import "regexp"

var (
	heapInitRegexp = regexp.MustCompile(`(?m)^[^#\n]*?-Xms(\S+)`)
	heapMaxRegexp  = regexp.MustCompile(`(?m)^[^#\n]*?-Xmx(\S+)`)
)

// JVMHeap 取出 -Xms 与 -Xmx 的值，忽略注释行
func JVMHeap(opts string) (initSize, maxSize string) {
	if m := heapInitRegexp.FindStringSubmatch(opts); m != nil {
		initSize = m[1]
	}
	if m := heapMaxRegexp.FindStringSubmatch(opts); m != nil {
		maxSize = m[1]
	}

	return initSize, maxSize
}
