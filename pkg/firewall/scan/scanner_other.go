//go:build !linux

package scan

import (
	"errors"
	"log/slog"

	"github.com/leonelquinteros/gotext"
)

// Scanner 非 Linux 平台的占位实现
type Scanner struct{}

func New(_ []string, _ *gotext.Locale, _ *slog.Logger) (*Scanner, error) {
	return nil, errors.New("not support eBPF")
}

func (s *Scanner) Events() <-chan Event {
	return nil
}

func (s *Scanner) Close() error {
	return nil
}

func Supported() bool {
	return false
}
