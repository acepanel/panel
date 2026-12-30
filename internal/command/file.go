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
			{
				Name:      "own-www",
				Usage:     t.Get("Set permission to 0755 and owner to www (use only under guidance)"),
				Arguments: []cli.Argument{arg("path", t.Get("Path"))},
				Flags:     []cli.Flag{&cli.BoolFlag{Name: "recursive", Aliases: []string{"r"}, Usage: t.Get("Include everything inside the directory")}},
				Hidden:    true,
				Action:    cliService.OwnWWW,
			},
		},
	}
}
