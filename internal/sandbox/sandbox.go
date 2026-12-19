// Package sandbox confines the Master Mahjong server process after its
// listeners are open. See docs/SECURITY.md.
//
// On Linux the layers are applied in this order:
//
//  1. rlimits: RLIMIT_CORE=0 and RLIMIT_NOFILE (MaxOpenFiles), and
//     PR_SET_DUMPABLE=0 (no core dumps, no ptrace attach by the same user)
//  2. PR_SET_NO_NEW_PRIVS on every thread (setuid binaries and file
//     capabilities can never raise privileges again)
//  3. Landlock: only ReadOnly and ReadWrite paths stay reachable, nothing
//     may be executed, and (Landlock ABI >= 4) no TCP port may be bound or
//     connected to: the server only accepts on sockets it already opened
//  4. all capabilities dropped (effective, permitted, inheritable, ambient
//     and, when allowed, the bounding set), e.g. CAP_NET_BIND_SERVICE once
//     port 443 is bound
//  5. a seccomp-bpf filter on every thread: execve, fork (clone without
//     CLONE_THREAD), ptrace, mount, namespaces, bpf, perf, keyrings,
//     io_uring, module loading, kexec, clock and identity changes fail
//     with EPERM
//
// Go starts threads before main, and most of these attributes are per
// thread, so the package uses syscall.AllThreadsSyscall, which needs a
// binary built with CGO_ENABLED=0 (the Makefile does that). A cgo build
// still gets no_new_privs, rlimits and seccomp (synchronised to all threads
// by the kernel) but not Landlock and the capability drop; a warning says so.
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
func Apply(opt Options, log *slog.Logger) error {
	if log == nil {
		log = slog.Default()
	}
	_, err := apply(opt, log)
	return err
}

// Report says which layers are active (used by tests and the log).
type Report struct {
	NoNewPrivs  bool
	LandlockABI int // 0 = not applied
	CapsDropped bool
	Seccomp     bool
}
