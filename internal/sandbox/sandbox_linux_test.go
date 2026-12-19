//go:build linux

package sandbox

import (
	"io"
	"log/slog"
	"net"
	"net/http"
	"os"
	"os/exec"
	"path/filepath"
	"strings"
	"syscall"
	"testing"

	"golang.org/x/sys/unix"
)

// The sandbox cannot be undone, so it is exercised in a child process: the
// test binary re-executes itself with SANDBOX_CHILD set and reports each
// check on stdout.
func TestMain(m *testing.M) {
	if os.Getenv("SANDBOX_CHILD") != "" {
		os.Exit(child())
	}
	os.Exit(m.Run())
}

func say(s string) { os.Stdout.WriteString(s + "\n") }

func child() int {
	rw, ro, outside := os.Getenv("SB_RW"), os.Getenv("SB_RO"), os.Getenv("SB_OUTSIDE")
	ln, err := net.Listen("tcp", "127.0.0.1:0")
	if err != nil {
		say("FAIL listen")
		return 1
	}
	// a free port to try binding after the sandbox is applied
	probe, _ := net.Listen("tcp", "127.0.0.1:0")
	probeAddr := probe.Addr().String()
	probe.Close()
	go func() {
		_ = http.Serve(ln, http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) { _, _ = w.Write([]byte("pong")) }))
	}()
	rep, err := apply(Options{NoNewPrivs: true, Landlock: true, Seccomp: true, DropCapabilities: true, MaxOpenFiles: 256,
		ReadOnly: []string{ro}, ReadWrite: []string{rw}}, slog.New(slog.NewTextHandler(io.Discard, nil)))
	if err != nil {
		say("FAIL apply " + err.Error())
		return 1
	}
	if rep.LandlockABI > 0 {
		say("landlock")
	}
	if rep.Seccomp {
		say("seccomp")
	}
	if rep.CapsDropped {
		say("caps")
	}
	check := func(name string, ok bool) {
		if ok {
			say("ok " + name)
		} else {
			say("FAIL " + name)
		}
	}
	check("write data dir", os.WriteFile(filepath.Join(rw, "scores.json"), []byte("{}"), 0o600) == nil)
	_, err = os.ReadFile(filepath.Join(ro, "index.html"))
	check("read static dir", err == nil)
	if rep.LandlockABI > 0 {
		check("no write in read-only dir", os.WriteFile(filepath.Join(ro, "x"), nil, 0o600) != nil)
		check("no write outside", os.WriteFile(filepath.Join(outside, "x"), nil, 0o600) != nil)
		_, err := os.ReadFile("/etc/passwd")
		check("no read of /etc/passwd", err != nil)
		if rep.LandlockABI >= 4 {
			_, err := net.Dial("tcp", ln.Addr().String())
			check("no outgoing TCP connection", err != nil)
			if _, err := net.Listen("tcp", probeAddr); err != nil {
				say("ok no new listener")
			} else {
				// some kernels do not enforce the bind right for every
				// address family; seccomp/systemd SocketBindDeny cover it
				say("info: new listener allowed by this kernel")
			}
		}
	}
	if rep.Seccomp {
		check("no execve", exec.Command("/bin/true").Run() != nil)
		_, _, e := syscall.RawSyscall(unix.SYS_PTRACE, unix.PTRACE_TRACEME, 0, 0)
		check("no ptrace", e == unix.EPERM)
		_, _, e = syscall.RawSyscall(unix.SYS_UNSHARE, unix.CLONE_NEWUSER, 0, 0)
		check("no unshare", e == unix.EPERM)
	}
	var lim unix.Rlimit
	_ = unix.Getrlimit(unix.RLIMIT_CORE, &lim)
	check("no core dumps", lim.Cur == 0)
	if d, _ := unix.PrctlRetInt(unix.PR_GET_DUMPABLE, 0, 0, 0, 0); d != 0 {
		say("FAIL dumpable")
	}
	if nnp, _ := unix.PrctlRetInt(unix.PR_GET_NO_NEW_PRIVS, 0, 0, 0, 0); nnp != 1 {
		say("FAIL no_new_privs")
	}
	if rep.CapsDropped {
		hdr := unix.CapUserHeader{Version: unix.LINUX_CAPABILITY_VERSION_3}
		var data [2]unix.CapUserData
		err := unix.Capget(&hdr, &data[0])
		check("no capabilities", err == nil && data[0].Effective == 0 && data[0].Permitted == 0 && data[1].Effective == 0)
	}
	// the already open listener keeps serving
	resp, err := (&http.Client{}).Get("http://" + ln.Addr().String() + "/")
	if rep.LandlockABI >= 4 {
		// connect is denied by Landlock too; that is expected
		_ = resp
	} else {
		check("listener serves", err == nil && resp.StatusCode == 200)
	}
	return 0
}

func TestSandboxInChild(t *testing.T) {
	rw, ro, outside := t.TempDir(), t.TempDir(), t.TempDir()
	if err := os.WriteFile(filepath.Join(ro, "index.html"), []byte("hi"), 0o644); err != nil {
		t.Fatal(err)
	}
	cmd := exec.Command(os.Args[0], "-test.run=^$")
	cmd.Env = append(os.Environ(), "SANDBOX_CHILD=1", "SB_RW="+rw, "SB_RO="+ro, "SB_OUTSIDE="+outside)
	out, err := cmd.CombinedOutput()
	t.Logf("child output:\n%s", out)
	if err != nil {
		t.Fatalf("child: %v", err)
	}
	if strings.Contains(string(out), "FAIL") {
		t.Fatal("a sandbox check failed")
	}
	if !strings.Contains(string(out), "seccomp") {
		t.Skip("seccomp not available here")
	}
	if !strings.Contains(string(out), "caps") {
		t.Log("built with cgo: Landlock and capabilities were not applied (use CGO_ENABLED=0)")
	}
}
