package confval

import (
	"errors"
	"io/fs"
	"os"
	"strings"

	"github.com/spf13/cast"
	"go.yaml.in/yaml/v4"
)

// LoadYAML 读取 YAML 文件，返回的 map 始终非 nil
func LoadYAML(path string) (map[string]any, error) {
	cfg := make(map[string]any)

	raw, err := os.ReadFile(path)
	if errors.Is(err, fs.ErrNotExist) {
		return cfg, nil
	}
	if err != nil {
		return cfg, err
	}
	if err = yaml.Unmarshal(raw, &cfg); err != nil {
		return make(map[string]any), err
	}
	// 空文档会把 cfg 置回 nil
	if cfg == nil {
		cfg = make(map[string]any)
	}

	return cfg, nil
}

// GetYAML 读取配置项，平铺键优先于嵌套键
func GetYAML(cfg map[string]any, key string) string {
	if val, ok := cfg[key]; ok {
		return cast.ToString(val)
	}

	prefix, rest, nested := strings.Cut(key, ".")
	val, ok := cfg[prefix]
	if !ok {
		return ""
	}
	if !nested {
		return cast.ToString(val)
	}
	child, ok := val.(map[string]any)
	if !ok {
		return ""
	}

	return GetYAML(child, rest)
}

// SetYAML 以平铺键写入配置项并清理同名嵌套键，值为空时删除该项
func SetYAML(cfg map[string]any, key string, value string) {
	if value == "" && GetYAML(cfg, key) == "" {
		return // 列表等读不出的值保持原样
	}

	deleteYAML(cfg, key)
	if value != "" {
		cfg[key] = value
	}
}

// SetYAMLNested 以嵌套键写入配置项并清理同名平铺键，值为空时删除该项
func SetYAMLNested(cfg map[string]any, key string, value string) {
	if value == "" && GetYAML(cfg, key) == "" {
		return // 列表等读不出的值保持原样
	}

	deleteYAML(cfg, key)
	if value == "" {
		return
	}
	for {
		prefix, rest, nested := strings.Cut(key, ".")
		if !nested {
			cfg[key] = value
			return
		}
		child, ok := cfg[prefix].(map[string]any)
		if !ok {
			child = make(map[string]any)
			cfg[prefix] = child
		}
		cfg, key = child, rest
	}
}

// deleteYAML 删除配置项的平铺键与嵌套键，父级变空时一并删除
func deleteYAML(cfg map[string]any, key string) {
	delete(cfg, key)
	prefix, rest, nested := strings.Cut(key, ".")
	child, ok := cfg[prefix].(map[string]any)
	if !nested || !ok {
		return
	}
	deleteYAML(child, rest)
	if len(child) == 0 {
		delete(cfg, prefix)
	}
}
