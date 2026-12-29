package command

import (
	"github.com/leonelquinteros/gotext"
	"github.com/urfave/cli/v3"

	"github.com/acepanel/panel/v3/internal/service"
)

func HttpsCommand(t *gotext.Locale, cliService *service.CliService) *cli.Command {
	return &cli.Command{
		Name:  "https",
		Usage: t.Get("Operate AcePanel HTTPS"),
		Commands: []*cli.Command{
			{
				Name:  "generate",
				Usage: t.Get("Obtain a free certificate or generate a self-signed certificate"),
				Flags: []cli.Flag{
					&cli.BoolFlag{
						Name:  "self-signed",
						Usage: t.Get("Replace the panel certificate offline and switch to self-signed mode"),
					},
				},
				Action: cliService.HTTPSGenerate,
			},
		},
	}
}
