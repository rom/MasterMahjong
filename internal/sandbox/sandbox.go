// Package sandbox confines the Master Mahjong server process after its
// listeners are open. See docs/SECURITY.md.
package sandbox

import "log/slog"

// Options selects the confinement layers and the paths the process keeps.
type Options struct {
	NoNewPrivs       bool
	Landlock         bool
	Seccomp          bool
	DropCapabilities bool
	MaxOpenFiles     int
	// ReadOnly paths stay readable (client directory, config, certificates).
	ReadOnly []string
	// ReadWrite paths stay readable and writable (data directory).
	ReadWrite []string
}

// Apply confines the calling process. It is best effort: a layer the kernel
// does not support is logged and skipped, an error is returned only when a
// supported layer fails.
func Apply(opt Options, log *slog.Logger) error { return apply(opt, log) }
