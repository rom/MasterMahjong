//go:build !linux

package sandbox

import "log/slog"

func apply(opt Options, log *slog.Logger) (Report, error) {
	log.Warn("sandbox: process confinement is only available on Linux")
	return Report{}, nil
}
