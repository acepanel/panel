package command

import (
	"github.com/leonelquinteros/gotext"
	"github.com/urfave/cli/v3"

	"github.com/acepanel/panel/v3/internal/service"
)

func StatusCommand(t *gotext.Locale, cliService *service.CliService) *cli.Command {
	return &cli.Command{
		Name:   "status",
		Usage:  t.Get("Get AcePanel service status"),
		Action: cliService.Status,
	}
}

func RestartCommand(t *gotext.Locale, cliService *service.CliService) *cli.Command {
	return &cli.Command{
		Name:   "restart",
		Usage:  t.Get("Restart AcePanel service"),
		Action: cliService.Restart,
	}
}

func StopCommand(t *gotext.Locale, cliService *service.CliService) *cli.Command {
	return &cli.Command{
		Name:   "stop",
		Usage:  t.Get("Stop AcePanel service"),
		Action: cliService.Stop,
	}
}

func StartCommand(t *gotext.Locale, cliService *service.CliService) *cli.Command {
	return &cli.Command{
		Name:   "start",
		Usage:  t.Get("Start AcePanel service"),
		Action: cliService.Start,
	}
}
