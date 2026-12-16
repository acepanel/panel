package conf

import (
	"fmt"
	"os"
	"path/filepath"
	"regexp"
	"sort"
	"strconv"
)

// ListFiles 列出序号在区间内的片段，序号取首个捕获组
func ListFiles(dir string, pattern *regexp.Regexp, from, to int) []string {
	entries, err := os.ReadDir(dir)
	if err != nil {
		return nil
	}
	var files []string
	for _, entry := range entries {
		if entry.IsDir() {
			continue
		}
		m := pattern.FindStringSubmatch(entry.Name())
		if m == nil {
			continue
		}
		if num, _ := strconv.Atoi(m[1]); num < from || num > to {
			continue
		}
		files = append(files, filepath.Join(dir, entry.Name()))
	}
	sort.Strings(files)
	return files
}

func ClearFiles(dir string, pattern *regexp.Regexp, from, to int) error {
	for _, file := range ListFiles(dir, pattern, from, to) {
		if err := os.Remove(file); err != nil && !os.IsNotExist(err) {
			return fmt.Errorf("failed to delete config: %w", err)
		}
	}
	return nil
}
