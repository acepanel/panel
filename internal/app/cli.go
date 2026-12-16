package app

import (
	"context"
	"os"
	"os/signal"
	"syscall"

	"github.com/go-gormigrate/gormigrate/v2"
	"github.com/leonelquinteros/gotext"
	"github.com/urfave/cli/v3"
	"golang.org/x/term"

	"github.com/acepanel/panel/v3/pkg/tui"
)

// CliBuilder 构建新的命令树，不复用已解析的标志状态
type CliBuilder func() *cli.Command

type Cli struct {
	build    CliBuilder
	t        *gotext.Locale
	migrator *gormigrate.Gormigrate
}

func NewCli(build CliBuilder, t *gotext.Locale, migrator *gormigrate.Gormigrate) *Cli {
	IsCli = true
	return &Cli{
		build:    build,
		t:        t,
		migrator: migrator,
	}
}

func (r *Cli) Run() error {
	// 忽略迁移错误，以便用户用 fix 命令修复
	_ = r.migrator.Migrate()

	ctx, stop := signal.NotifyContext(context.Background(), syscall.SIGINT, syscall.SIGTERM)
	defer stop()
	context.AfterFunc(ctx, stop)

	// 无参数且处于终端时进入交互模式
	if len(os.Args) == 1 && term.IsTerminal(int(os.Stdin.Fd())) && term.IsTerminal(int(os.Stdout.Fd())) {
		return tui.Run(ctx, r.t, r.build(), func(ctx context.Context, args []string) error {
			return r.build().Run(ctx, args)
		})
	}

	// 后台任务依赖非零退出码判定失败，错误需返回
	return r.build().Run(ctx, os.Args)
}
