package types

import (
	"fmt"
	"strings"
)

// SafeName 把名称可逆地编码为安全标识符
func SafeName(name string) string {
	var b strings.Builder
	for _, char := range name {
		switch {
		case char >= 'a' && char <= 'z', char >= 'A' && char <= 'Z', char >= '0' && char <= '9':
			b.WriteRune(char)
		case char == '_':
			b.WriteString("__")
		default:
			_, _ = fmt.Fprintf(&b, "_%02x", char)
		}
	}
	return b.String()
}
