package tamper

import (
	"path/filepath"
	"strings"
)

// MatchExt 判断文件是否命中 exts，空表示全部
func MatchExt(path string, exts []string) bool {
	if len(exts) == 0 {
		return true
	}
	ext := strings.ToLower(strings.TrimPrefix(filepath.Ext(path), "."))
	for _, e := range exts {
		if normExt(e) == ext {
			return true
		}
	}
	return false
}

// ExcludeMatches 判断排除项是否命中路径
func ExcludeMatches(ex, path string) bool {
	ex = strings.TrimSpace(ex)
	if ex == "" {
		return false
	}
	if filepath.IsAbs(ex) {
		return path == ex || strings.HasPrefix(path, strings.TrimRight(ex, "/")+"/")
	}
	// 相对名匹配任意位置的连续路径段
	return strings.Contains(path+"/", "/"+strings.Trim(ex, "/")+"/")
}

// UnderRoot 判断路径是否位于根目录内(含根自身)
func UnderRoot(path, root string) bool {
	return path == root || strings.HasPrefix(path, strings.TrimRight(root, "/")+"/")
}

// Covered 判断路径是否在规则保护范围内
func Covered(rules []Rule, path string, isDir bool) bool {
	for _, r := range rules {
		for _, root := range r.Paths {
			if !UnderRoot(path, root) {
				continue
			}
			if isExcluded(path, r.Excludes) {
				continue
			}
			if isDir || MatchExt(path, r.Exts) {
				return true
			}
		}
	}
	return false
}

func isExcluded(path string, excludes []string) bool {
	for _, ex := range excludes {
		if ExcludeMatches(ex, path) {
			return true
		}
	}
	return false
}

// normExt 去掉扩展名的前导点并转小写
func normExt(e string) string {
	return strings.ToLower(strings.TrimPrefix(e, "."))
}
