package data

import (
	"context"
	"fmt"
	"os"
	"path/filepath"
	"sync"

	"golang.org/x/sys/unix"

	"github.com/acepanel/panel/v3/internal/app"
	"github.com/acepanel/panel/v3/internal/biz"
	"github.com/acepanel/panel/v3/pkg/config"
	"github.com/acepanel/panel/v3/pkg/shell"
)

type environmentRepo struct {
	conf     *config.Config
	versions sync.Map // 键为可执行文件路径
}

func NewEnvironmentRepo(conf *config.Config) biz.EnvironmentRepo {
	return &environmentRepo{conf: conf}
}

func (r *environmentRepo) IsInstalled(typ, slug string) bool {
	binFile := r.binPath(typ, slug)
	if binFile == "" {
		return false
	}

	_, err := os.Stat(binFile)
	return err == nil
}

func (r *environmentRepo) InstalledVersion(ctx context.Context, typ, slug string) string {
	bin := r.binPath(typ, slug)
	// tar 会还原 mtime，只能用 ctime 判断更新
	var st unix.Stat_t
	if unix.Stat(bin, &st) != nil {
		return ""
	}
	if cached, ok := r.versions.Load(bin); ok {
		if probed, ok := cached.(probedVersion); ok && probed.ctime == st.Ctim {
			return probed.version
		}
	}

	var version string
	var err error

	switch typ {
	case "go":
		// 取 go1.21.0 中的版本号
		version, err = shell.Execf(ctx, "%s version | awk '{print $3}' | sed 's/go//'", bin)
	case "java":
		// 取 Corretto-21.0.9.11.1 中的版本号
		version, err = shell.Execf(ctx, `%s -version 2>&1 | sed -n 's/.*Corretto-\([0-9.]*\).*/\1/p' | head -n 1`, bin)
	case "nodejs":
		version, err = shell.Execf(ctx, "%s -v | sed 's/v//'", bin)
	case "php":
		version, err = shell.Execf(ctx, "%s -d error_reporting=0 -r 'echo PHP_VERSION;'", bin)
	case "python":
		version, err = shell.Execf(ctx, "%s --version | awk '{print $2}'", bin)
	case "dotnet":
		version, err = shell.Execf(ctx, "%s --version", bin)
	}

	if err != nil || version == "" {
		return ""
	}

	r.versions.Store(bin, probedVersion{ctime: st.Ctim, version: version})
	return version
}

// binPath 返回运行时可执行文件路径，不支持的类型返回空
func (r *environmentRepo) binPath(typ, slug string) string {
	path := filepath.Join(app.Root, "server", typ, slug)
	switch typ {
	case "go":
		return filepath.Join(path, "bin", "go")
	case "java":
		return filepath.Join(path, "bin", "java")
	case "nodejs":
		return filepath.Join(path, "bin", "node")
	case "php":
		return filepath.Join(path, "bin", "php")
	case "python":
		return filepath.Join(path, "bin", "python3")
	case "dotnet":
		return filepath.Join(path, "dotnet")
	default:
		return ""
	}
}

func (r *environmentRepo) ScriptCommand(typ, action, slug, version string) string {
	return shell.RemoteScript(fmt.Sprintf("https://%s/%s/%s.sh", r.conf.App.DownloadEndpoint, typ, action), slug, version)
}

func (r *environmentRepo) ExecScript(ctx context.Context, cmd string) error {
	return shell.ExecWithOutput(ctx, cmd)
}

// probedVersion 按 ctime 失效的版本缓存
type probedVersion struct {
	ctime   unix.Timespec
	version string
}
