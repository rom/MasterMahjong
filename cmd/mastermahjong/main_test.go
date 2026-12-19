package main

import (
	"bytes"
	"fmt"
	"io"
	"net"
	"net/http"
	"os"
	"os/exec"
	"path/filepath"
	"strings"
	"syscall"
	"testing"
	"time"
)

func build(t *testing.T) string {
	t.Helper()
	bin := filepath.Join(t.TempDir(), "mastermahjong")
	cmd := exec.Command("go", "build", "-o", bin, ".")
	cmd.Env = append(os.Environ(), "CGO_ENABLED=0")
	if out, err := cmd.CombinedOutput(); err != nil {
		t.Fatalf("build: %v\n%s", err, out)
	}
	return bin
}

func freePort(t *testing.T) int {
	ln, err := net.Listen("tcp", "127.0.0.1:0")
	if err != nil {
		t.Fatal(err)
	}
	defer ln.Close()
	return ln.Addr().(*net.TCPAddr).Port
}

func TestBinary(t *testing.T) {
	if testing.Short() {
		t.Skip("builds the binary")
	}
	bin := build(t)
	data := t.TempDir()

	// the example configuration is valid
	out, err := exec.Command(bin, "-config", "../../configs/mastermahjong.json", "-data-dir", data, "-check-config").CombinedOutput()
	if err != nil || !strings.Contains(string(out), "configuration ok") {
		t.Fatalf("check-config: %v %s", err, out)
	}
	if out, err := exec.Command(bin, "-port", "99999", "-check-config").CombinedOutput(); err == nil {
		t.Fatalf("invalid port accepted: %s", out)
	}
	if out, _ := exec.Command(bin, "-version").Output(); !strings.HasPrefix(string(out), "mastermahjong ") {
		t.Fatalf("version: %s", out)
	}
	if err := exec.Command(bin, "-help").Run(); err != nil {
		t.Fatalf("-help should exit 0: %v", err)
	}

	// start it confined, as in production, and play a round over HTTP
	port := freePort(t)
	var logs bytes.Buffer
	cmd := exec.Command(bin, "-listen", "127.0.0.1", "-port", fmt.Sprint(port), "-data-dir", data, "-log-level", "debug")
	cmd.Stdout, cmd.Stderr = &logs, &logs
	if err := cmd.Start(); err != nil {
		t.Fatal(err)
	}
	defer func() {
		_ = cmd.Process.Signal(syscall.SIGTERM)
		done := make(chan error, 1)
		go func() { done <- cmd.Wait() }()
		select {
		case err := <-done:
			if err != nil {
				t.Errorf("exit: %v\n%s", err, logs.String())
			}
		case <-time.After(10 * time.Second):
			_ = cmd.Process.Kill()
			t.Error("no clean shutdown")
		}
	}()
	base := fmt.Sprintf("http://127.0.0.1:%d", port)
	var resp *http.Response
	for i := 0; i < 100; i++ {
		resp, err = http.Get(base + "/healthz")
		if err == nil {
			break
		}
		time.Sleep(50 * time.Millisecond)
	}
	if err != nil {
		t.Fatalf("server did not come up: %v\n%s", err, logs.String())
	}
	resp.Body.Close()
	resp, err = http.Get(base + "/")
	if err != nil || resp.StatusCode != 200 {
		t.Fatalf("index: %v", err)
	}
	resp.Body.Close()
	body := `{"name":"Tester","score":1000,"mode":"solitaire","difficulty":"normal","layout":"turtle","seconds":60,"tiles":144}`
	resp, err = http.Post(base+"/api/scores", "application/json", strings.NewReader(body))
	if err != nil {
		t.Fatal(err)
	}
	b, _ := io.ReadAll(resp.Body)
	resp.Body.Close()
	if resp.StatusCode != 200 || !strings.Contains(string(b), `"rank":1`) {
		t.Fatalf("submit under sandbox: %d %s\n%s", resp.StatusCode, b, logs.String())
	}
	if _, err := os.Stat(filepath.Join(data, "scores.json")); err != nil {
		t.Fatal("scores not saved")
	}
	if !strings.Contains(logs.String(), "sandbox applied") {
		t.Logf("sandbox log line missing:\n%s", logs.String())
	}
}
