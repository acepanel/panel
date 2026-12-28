package service

import (
	"context"

	"github.com/urfave/cli/v3"

	"github.com/acepanel/panel/v3/pkg/io"
)

func (s *CliService) FixZipNames(_ context.Context, cmd *cli.Command) error {
	return io.FixZipNames(cmd.StringArg("file"), cmd.StringArg("path"))
}
