//go:build linux

package sandbox

import (
	"errors"
	"fmt"
	"log/slog"
	"mime"
	"os"
	"path/filepath"
	"runtime"
	"syscall"
	"time"
	"unsafe"

	"golang.org/x/sys/unix"
)

// errCgo: per-thread attributes cannot be applied to every thread of a cgo
// binary (syscall.AllThreadsSyscall returns ENOTSUP).
var errCgo = errors.New("binary built with cgo: Landlock and the capability drop need CGO_ENABLED=0")

func apply(opt Options, log *slog.Logger) (Report, error) {
	var rep Report
	warmUp()

	ro := resolvePaths(opt.ReadOnly, log)
	rw := resolvePaths(opt.ReadWrite, log)

	// 1. rlimits and dumpability (process wide)
	_ = unix.Setrlimit(unix.RLIMIT_CORE, &unix.Rlimit{Cur: 0, Max: 0})
	if opt.MaxOpenFiles > 0 {
		var cur unix.Rlimit
		if err := unix.Getrlimit(unix.RLIMIT_NOFILE, &cur); err == nil {
			n := uint64(opt.MaxOpenFiles)
			if n > cur.Max {
				n = cur.Max // only root may raise the hard limit
			}
			_ = unix.Setrlimit(unix.RLIMIT_NOFILE, &unix.Rlimit{Cur: n, Max: n})
		}
	}
	_ = unix.Prctl(unix.PR_SET_DUMPABLE, 0, 0, 0, 0)

	// 2. no_new_privs (needed by Landlock and an unprivileged seccomp filter)
	cgo := false
	if opt.NoNewPrivs || opt.Landlock || opt.Seccomp {
		if _, _, e := syscall.AllThreadsSyscall6(unix.SYS_PRCTL, unix.PR_SET_NO_NEW_PRIVS, 1, 0, 0, 0, 0); e != 0 {
			if e != syscall.ENOTSUP {
				return rep, fmt.Errorf("PR_SET_NO_NEW_PRIVS: %w", e)
			}
			// cgo binary: set it on this thread; the seccomp TSYNC below
			// then extends it (and the filter) to every thread.
			cgo = true
			runtime.LockOSThread()
			defer runtime.UnlockOSThread()
			if err := unix.Prctl(unix.PR_SET_NO_NEW_PRIVS, 1, 0, 0, 0); err != nil {
				return rep, fmt.Errorf("PR_SET_NO_NEW_PRIVS: %w", err)
			}
			log.Warn("sandbox: " + errCgo.Error() + "; only rlimits, no_new_privs and seccomp are applied")
		}
		rep.NoNewPrivs = true
	}

	// 3. Landlock
	if opt.Landlock && !cgo {
		abi, err := applyLandlock(rules{ro: ro, rw: rw}, log)
		switch {
		case err == nil:
			rep.LandlockABI = abi
		case LandlockABI() == 0:
			log.Warn("sandbox: Landlock is not supported or disabled by this kernel (boot with lsm=...,landlock)")
		default:
			return rep, err
		}
	}

	// 4. capabilities
	if opt.DropCapabilities && !cgo {
		if err := dropCapabilities(); err != nil {
			return rep, err
		}
		rep.CapsDropped = true
	}

	// 5. seccomp
	if opt.Seccomp {
		err := applySeccomp()
		switch {
		case err == nil:
			rep.Seccomp = true
		case errors.Is(err, errSeccompArch), errors.Is(err, unix.EINVAL) && !seccompAvailable():
			log.Warn("sandbox: seccomp not applied", "err", err)
		default:
			return rep, err
		}
	}
	log.Info("sandbox applied", "noNewPrivs", rep.NoNewPrivs, "landlockABI", rep.LandlockABI,
		"capsDropped", rep.CapsDropped, "seccomp", rep.Seccomp, "readOnly", ro, "readWrite", rw)
	return rep, nil
}

// warmUp loads lazily read system files while they are still reachable:
// the local time zone (/etc/localtime) and the MIME table (/etc/mime.types).
func warmUp() {
	_ = time.Now().Local().String()
	_ = mime.TypeByExtension(".html")
}

func seccompAvailable() bool {
	r, _ := unix.PrctlRetInt(unix.PR_GET_SECCOMP, 0, 0, 0, 0)
	return r >= 0
}

// resolvePaths returns absolute existing paths plus their symlink targets
// (Landlock checks the resolved path).
func resolvePaths(in []string, log *slog.Logger) []string {
	seen := map[string]bool{}
	var out []string
	add := func(p string) {
		if p != "" && !seen[p] {
			seen[p] = true
			out = append(out, p)
		}
	}
	for _, p := range in {
		if p == "" {
			continue
		}
		abs, err := filepath.Abs(p)
		if err != nil {
			continue
		}
		if _, err := os.Stat(abs); err != nil {
			log.Debug("sandbox: path skipped", "path", abs, "err", err)
			continue
		}
		add(abs)
		if r, err := filepath.EvalSymlinks(abs); err == nil && r != abs {
			add(r)
		}
	}
	return out
}

func dropCapabilities() error {
	_, _, _ = syscall.AllThreadsSyscall6(unix.SYS_PRCTL, unix.PR_CAP_AMBIENT, unix.PR_CAP_AMBIENT_CLEAR_ALL, 0, 0, 0, 0)
	// the bounding set needs CAP_SETPCAP; stop at the first refusal
	for c := 0; c <= 63; c++ {
		if r, _, e := unix.Syscall6(unix.SYS_PRCTL, unix.PR_CAPBSET_READ, uintptr(c), 0, 0, 0, 0); e != 0 || int(r) < 0 {
			break
		}
		if _, _, e := syscall.AllThreadsSyscall(unix.SYS_PRCTL, unix.PR_CAPBSET_DROP, uintptr(c), 0); e != 0 {
			break
		}
	}
	hdr := unix.CapUserHeader{Version: unix.LINUX_CAPABILITY_VERSION_3}
	var data [2]unix.CapUserData
	if _, _, e := syscall.AllThreadsSyscall(unix.SYS_CAPSET, uintptr(unsafe.Pointer(&hdr)), uintptr(unsafe.Pointer(&data[0])), 0); e != 0 {
		return fmt.Errorf("capset: %w", e)
	}
	return nil
}

var errSeccompArch = errors.New("seccomp filter not implemented for this architecture")
