package db

import (
	"testing"

	"github.com/libtnb/assert/check"
)

// 密码里的反斜杠和单引号要原样到达引擎
func TestClickHouseLiteral(t *testing.T) {
	cases := []struct{ value, want string }{
		{`plain`, `'plain'`},
		{`it's`, `'it\'s'`},
		{`a\b`, `'a\\b'`},
		{`\'`, `'\\\''`},
		{`"`, `'"'`},
	}
	ch := &ClickHouse{}
	for _, c := range cases {
		check.Equal(t, ch.literal(c.value), c.want)
	}
}
