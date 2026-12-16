package job

import (
	"log/slog"
	"os"
	"path/filepath"
	"time"

	"github.com/leonelquinteros/gotext"

	"github.com/acepanel/panel/v3/internal/app"
	"github.com/acepanel/panel/v3/internal/biz"
	"github.com/acepanel/panel/v3/pkg/geoip"
)

// refreshGeoIP 在 IPDB 文件变化时重新加载
func refreshGeoIP(
	setting *biz.SettingUsecase,
	current *geoip.GeoIP,
	curPath string,
	curModTime time.Time,
	t *gotext.Locale,
	log *slog.Logger,
) (*geoip.GeoIP, string, time.Time) {
	path := resolveIPDBPath(setting)

	// IPDB 已禁用
	if path == "" {
		_ = current.Close()
		return nil, "", time.Time{}
	}

	info, err := os.Stat(path)
	if err != nil {
		if current != nil {
			log.Warn(t.Get("ipdb file inaccessible, releasing GeoIP"), slog.String("path", path), slog.Any("err", err))
		}
		_ = current.Close()
		return nil, path, time.Time{}
	}

	modTime := info.ModTime()

	if current != nil && path == curPath && modTime.Equal(curModTime) {
		return current, path, modTime
	}

	if current != nil && path == curPath {
		if err = current.Reload(path); err != nil {
			log.Warn(t.Get("failed to reload ipdb"), slog.String("path", path), slog.Any("err", err))
			return current, path, curModTime
		}
		log.Info(t.Get("ipdb reloaded"), slog.String("path", path))
		return current, path, modTime
	}

	_ = current.Close()
	g, err := geoip.NewGeoIP(path)
	if err != nil {
		log.Warn(t.Get("failed to load ipdb"), slog.String("path", path), slog.Any("err", err))
		return nil, path, time.Time{}
	}
	log.Info(t.Get("ipdb loaded"), slog.String("path", path))
	return g, path, modTime
}

// resolveIPDBPath 按设置返回 IPDB 路径
func resolveIPDBPath(setting *biz.SettingUsecase) string {
	ipdbType, _ := setting.Get(biz.SettingKeyIPDBType)
	switch ipdbType {
	case "subscribe":
		return filepath.Join(app.Root, "panel/storage/geo.ipdb")
	case "custom":
		path, _ := setting.Get(biz.SettingKeyIPDBPath)
		return path
	default:
		return ""
	}
}
