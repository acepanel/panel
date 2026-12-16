package websitestat

import (
	"path"
	"strings"
)

var staticExts = map[string]struct{}{
	".js": {}, ".css": {}, ".png": {}, ".jpg": {}, ".jpeg": {},
	".gif": {}, ".svg": {}, ".ico": {}, ".woff": {}, ".woff2": {},
	".ttf": {}, ".eot": {}, ".otf": {}, ".map": {}, ".webp": {},
	".avif": {}, ".mp4": {}, ".mp3": {}, ".webm": {}, ".ogg": {},
	".pdf": {}, ".zip": {}, ".gz": {}, ".tar": {}, ".rar": {},
	".7z": {}, ".bz2": {}, ".xz": {}, ".zst": {}, ".swf": {}, ".flv": {},
}

// isStaticResource 判定是否为静态资源
func isStaticResource(uri string) bool {
	if i := strings.IndexByte(uri, '?'); i >= 0 {
		uri = uri[:i]
	}
	ext := strings.ToLower(path.Ext(uri))
	if ext == "" {
		return false
	}
	_, ok := staticExts[ext]
	return ok
}

// isPageView 判定请求是否为页面浏览（PV）
func isPageView(entry *LogEntry) bool {
	if entry.ContentType != "" {
		return strings.Contains(entry.ContentType, "text/html")
	}

	return !isStaticResource(entry.URI)
}
