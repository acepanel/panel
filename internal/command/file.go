package command

import (
	"github.com/leonelquinteros/gotext"
	"github.com/urfave/cli/v3"

	"github.com/acepanel/panel/v3/internal/service"
)

func FileCommand(t *gotext.Locale, cliService *service.CliService) *cli.Command {
	return &cli.Command{
		Name:   "file",
		Usage:  t.Get("File management"),
		Hidden: true,
		Commands: []*cli.Command{
			{
				Name:      "fix-zip-names",
				Usage:     t.Get("Fix file names extracted from a Windows zip (use only under guidance)"),
				Arguments: []cli.Argument{arg("file", t.Get("Zip file")), arg("path", t.Get("Extracted directory"))},
				Hidden:    true,
				Action:    cliService.FixZipNames,
			},
		},
	}
}
