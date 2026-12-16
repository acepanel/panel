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
		{"/app.js", "text/html; charset=utf-8", true},
		{"/", "application/json", false},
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
