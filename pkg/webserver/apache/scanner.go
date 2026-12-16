package apache

import "strings"

// scanLogicalLines 切分逻辑行并合并续行
func scanLogicalLines(src string) []string {
	var out []string
	lines := strings.Split(src, "\n")

	i := 0
	for i < len(lines) {
		raw := strings.TrimRight(lines[i], "\r")
		if strings.TrimSpace(raw) == "" {
			i++
			continue
		}

		buf := raw
		for endsWithOddBackslash(buf) && i+1 < len(lines) {
			buf = buf[:len(buf)-1]
			i++
			buf += strings.TrimRight(lines[i], "\r")
		}

		out = append(out, strings.TrimSpace(buf))
		i++
	}

	return out
}

func endsWithOddBackslash(s string) bool {
	n := 0
	for i := len(s) - 1; i >= 0 && s[i] == '\\'; i-- {
		n++
	}
	return n%2 == 1
}
