package shell

import (
	"errors"
	"io"
	"os"
	"syscall"
	"testing"

	"github.com/libtnb/assert/check"
	"github.com/libtnb/assert/must"
)

func TestIsPTYError(t *testing.T) {
	other := errors.New("other")

	check.NoError(t, isPTYError(&os.PathError{Op: "read", Path: "/dev/ptmx", Err: syscall.EIO}))
	check.NoError(t, isPTYError(io.EOF))
	check.ErrorIs(t, isPTYError(other), other)
	check.ErrorIs(t, isPTYError(&os.PathError{Op: "read", Path: "/dev/ptmx", Err: syscall.EBADF}), syscall.EBADF)
}

func TestTurnPipeEndsCleanlyAfterExit(t *testing.T) {
	turn, err := NewPTYTurn(t.Context(), nil, "true")
	must.NoError(t, err)
	defer turn.Close()

	check.NoError(t, turn.Pipe(t.Context()))
	turn.Wait()
}
