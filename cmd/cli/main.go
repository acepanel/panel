//go:generate go tool wire generate .

package main

import (
	"errors"
	"fmt"
	"os"
	_ "time/tzdata"

	"github.com/gookit/color"
	"golang.org/x/term"
)

func main() {
	if err := run(); err != nil {
		msg := "|-" + err.Error()
		if term.IsTerminal(int(os.Stderr.Fd())) {
			msg = color.Error.Sprint(msg)
		}
		_, _ = fmt.Fprintln(os.Stderr, msg)
		os.Exit(1)
	}
}

func run() error {
	if os.Geteuid() != 0 {
		return errors.New("panel must run as root")
	}

	cli, cleanup, err := initCli()
	if err != nil {
		return err
	}
	defer func() { _ = cleanup() }()

	return cli.Run()
}
