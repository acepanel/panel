package websitestat

import (
	"testing"

	"github.com/libtnb/assert/check"
)

func TestIsPageView(t *testing.T) {
	for _, tt := range []struct {
		uri, contentType string
		want             bool
	}{
		// 有 Content-Type 时只看它
		{"/app.js", "text/html; charset=utf-8", true},
		{"/", "application/json", false},
		// 否则按 URI 扩展名判定，忽略查询串和大小写
		{"/", "", true},
		{"/about", "", true},
		{"/index.php?a=1", "", true},
		{"/x?file=a.css", "", true},
		{"/app.JS?v=1", "", false},
		{"/backup.tar.gz", "", false},
	} {
		check.Equal(t, isPageView(&LogEntry{URI: tt.uri, ContentType: tt.contentType}), tt.want, check.Msgf("uri=%q content_type=%q", tt.uri, tt.contentType))
	}
}
