package service

import (
	"context"
	"errors"

	"github.com/urfave/cli/v3"

	"github.com/acepanel/panel/v3/pkg/io"
)

func (s *CliService) FixZipNames(_ context.Context, cmd *cli.Command) error {
	return io.FixZipNames(cmd.StringArg("file"), cmd.StringArg("path"))
}

func (s *CliService) OwnWWW(ctx context.Context, cmd *cli.Command) error {
	path := cmd.StringArg("path")
	if cmd.Bool("recursive") {
		return errors.Join(io.ChmodR(ctx, path, 0755), io.ChownR(ctx, path, "www", "www"))
	}
	return errors.Join(io.Lchmod(path, 0755), io.Chown(path, "www", "www"))
}
