package systemctl

import (
	"context"
	"os"
	"path/filepath"
	"testing"

	"github.com/libtnb/assert/check"
	"github.com/libtnb/assert/must"
)

func TestStatus(t *testing.T) {
	dir := t.TempDir()
	t.Setenv("PATH", dir+string(os.PathListSeparator)+os.Getenv("PATH"))

	cases := []struct {
		name    string
		script  string
		running bool
		wantErr bool
	}{
		{name: "running", script: "#!/bin/sh\necho active\n", running: true},
		{name: "stopped", script: "#!/bin/sh\necho inactive\nexit 3\n"},
		{name: "probe failed", script: "#!/bin/sh\nexit 1\n", wantErr: true},
	}

	for _, tt := range cases {
		t.Run(tt.name, func(t *testing.T) {
			path := filepath.Join(dir, "systemctl")
			must.NoError(t, os.WriteFile(path, []byte(tt.script), 0755))
			must.NoError(t, os.Chmod(path, 0755))

			running, err := Status(context.Background(), "easytier@default")
			check.Equal(t, err != nil, tt.wantErr)
			check.Equal(t, running, tt.running)
		})
	}
}
