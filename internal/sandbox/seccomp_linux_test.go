//go:build linux && (amd64 || arm64)

package sandbox

import (
	"testing"

	"golang.org/x/sys/unix"
)

func TestFilterShape(t *testing.T) {
	f := buildFilter()
	if len(f) < 20 || len(f) > 4096 {
		t.Fatalf("filter length %d", len(f))
	}
	if f[len(f)-1].K != unix.SECCOMP_RET_ALLOW {
		t.Fatal("last instruction must allow")
	}
	for _, nr := range DeniedSyscalls() {
		if nr == unix.SYS_CLONE || nr == unix.SYS_READ || nr == unix.SYS_ACCEPT4 {
			t.Fatalf("syscall %d must not be denied", nr)
		}
	}
}
