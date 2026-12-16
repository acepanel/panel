package command

import (
	"github.com/leonelquinteros/gotext"
	"github.com/urfave/cli/v3"

	"github.com/acepanel/panel/v3/internal/service"
)

func WebserverCommand(t *gotext.Locale, cliService *service.CliService) *cli.Command {
	return &cli.Command{
		Name:   "webserver",
		Usage:  t.Get("Web server management"),
		Hidden: true,
		Commands: []*cli.Command{
			{
				Name:   "reload",
				Usage:  t.Get("Reload the web server (use only under guidance)"),
				Hidden: true,
				Action: cliService.ReloadWebserver,
			},
		},
	}
}
