package server

import (
	"bytes"
	"compress/gzip"
	"encoding/json"
	"io"
	"log/slog"
	"net/http"
	"net/http/httptest"
	"net/netip"
	"os"
	"path/filepath"
	"strings"
	"testing"
	"testing/fstest"
	"time"

	"github.com/rom/mastermahjong/internal/config"
	"github.com/rom/mastermahjong/internal/scores"
)

var bigJS = strings.Repeat("console.log('mahjong');\n", 200)

func newTest(t *testing.T, mod func(*config.Config)) (*Server, http.Handler) {
	t.Helper()
	cfg := config.Default()
	cfg.DataDir = t.TempDir()
	cfg.Scores.PerMinute = 3
	if mod != nil {
		mod(cfg)
	}
	if err := cfg.Validate(); err != nil {
		t.Fatal(err)
	}
	store, err := scores.Open(cfg.ScoresFile(), cfg.Scores.Keep, scores.Rules{Modes: config.Modes, Difficulties: config.Difficulties})
	if err != nil {
		t.Fatal(err)
	}
	files := fstest.MapFS{
		"index.html":       {Data: []byte("<!doctype html><title>Master Mahjong</title>" + strings.Repeat(" ", 600))},
		"js/main.js":       {Data: []byte(bigJS)},
		"fonts/a.woff2":    {Data: []byte{1, 2, 3}},
		"js/.hidden.js":    {Data: []byte("secret")},
		"embed.go":         {Data: []byte("package web")},
		"vendor/three.mjs": {Data: []byte("export {}")},
	}
	s := New(cfg, slog.New(slog.NewTextHandler(io.Discard, nil)), files, store)
	return s, s.Handler()
}

func do(h http.Handler, method, target string, body string, hdr map[string]string) *httptest.ResponseRecorder {
	var r *http.Request
	if body != "" {
		r = httptest.NewRequest(method, target, strings.NewReader(body))
	} else {
		r = httptest.NewRequest(method, target, nil)
	}
	for k, v := range hdr {
		r.Header.Set(k, v)
	}
	w := httptest.NewRecorder()
	h.ServeHTTP(w, r)
	return w
}

func TestSecurityHeaders(t *testing.T) {
	_, h := newTest(t, nil)
	w := do(h, "GET", "/", "", nil)
	if w.Code != 200 {
		t.Fatal(w.Code)
	}
	csp := w.Header().Get("Content-Security-Policy")
	for _, want := range []string{"default-src 'self'", "script-src 'self'", "object-src 'none'", "base-uri 'none'", "frame-ancestors 'self'", "connect-src 'self'"} {
		if !strings.Contains(csp, want) {
			t.Errorf("CSP lacks %q: %s", want, csp)
		}
	}
	if strings.Contains(csp, "unsafe-eval") || strings.Contains(csp, "script-src 'self' 'unsafe-inline'") {
		t.Error("scripts must not allow inline/eval")
	}
	for k, v := range map[string]string{
		"X-Content-Type-Options": "nosniff", "X-Frame-Options": "SAMEORIGIN",
		"Referrer-Policy": "strict-origin-when-cross-origin", "Cross-Origin-Resource-Policy": "same-origin",
	} {
		if got := w.Header().Get(k); got != v {
			t.Errorf("%s = %q", k, got)
		}
	}
	if w.Header().Get("Strict-Transport-Security") != "" {
		t.Error("HSTS over plain HTTP")
	}
	if !strings.Contains(w.Header().Get("Permissions-Policy"), "camera=()") {
		t.Error("permissions policy")
	}
	if w := do(h, "PUT", "/", "", nil); w.Code != http.StatusMethodNotAllowed {
		t.Error("PUT allowed", w.Code)
	}
}

func TestFrameAncestorsForLauncher(t *testing.T) {
	_, h := newTest(t, func(c *config.Config) { c.FrameAncestors = []string{"https://arcade.example.com"} })
	w := do(h, "GET", "/", "", nil)
	if !strings.Contains(w.Header().Get("Content-Security-Policy"), "frame-ancestors 'self' https://arcade.example.com") {
		t.Fatal(w.Header().Get("Content-Security-Policy"))
	}
	if w.Header().Get("X-Frame-Options") != "" {
		t.Fatal("X-Frame-Options must be absent when framing is allowed")
	}
}

func TestHSTSWithTLS(t *testing.T) {
	_, h := newTest(t, func(c *config.Config) { c.TLS.Cert, c.TLS.Key = "/c.pem", "/k.pem" })
	if do(h, "GET", "/healthz", "", nil).Header().Get("Strict-Transport-Security") == "" {
		t.Fatal("no HSTS")
	}
}

func TestHealthAndConfig(t *testing.T) {
	_, h := newTest(t, func(c *config.Config) { c.Game.Lang = "sv"; c.Game.Scene = "city"; c.Game.ExitURL = "/arcade" })
	w := do(h, "GET", "/healthz", "", nil)
	var hz map[string]any
	if w.Code != 200 || json.Unmarshal(w.Body.Bytes(), &hz) != nil || hz["status"] != "ok" {
		t.Fatal(w.Code, w.Body.String())
	}
	w = do(h, "GET", "/api/config", "", nil)
	var c map[string]any
	if err := json.Unmarshal(w.Body.Bytes(), &c); err != nil {
		t.Fatal(err)
	}
	if c["lang"] != "sv" || c["scene"] != "city" || c["exitURL"] != "/arcade" || c["scoresKeep"].(float64) != 10 || c["attractAfter"].(float64) != 90 {
		t.Fatalf("%v", c)
	}
	if w.Header().Get("Cache-Control") != "no-store" || !strings.HasPrefix(w.Header().Get("Content-Type"), "application/json") {
		t.Fatal(w.Header())
	}
}

const goodScore = `{"name":"Ada","score":4200,"mode":"solitaire","difficulty":"hard","layout":"turtle","seconds":321,"tiles":144}`

func TestScoresAPI(t *testing.T) {
	_, h := newTest(t, nil)
	hdr := map[string]string{"Content-Type": "application/json", "Sec-Fetch-Site": "same-origin"}
	w := do(h, "POST", "/api/scores", goodScore, hdr)
	if w.Code != 200 {
		t.Fatal(w.Code, w.Body.String())
	}
	var res struct {
		Rank    int            `json:"rank"`
		Entries []scores.Entry `json:"entries"`
	}
	json.Unmarshal(w.Body.Bytes(), &res)
	if res.Rank != 1 || len(res.Entries) != 1 {
		t.Fatalf("%+v", res)
	}
	do(h, "POST", "/api/scores", strings.Replace(goodScore, `"hard"`, `"easy"`, 1), hdr)

	// the arcade launcher reads ?difficulty=all as {entries:[{name,score,date,difficulty}]}
	w = do(h, "GET", "/api/scores?difficulty=all", "", nil)
	var list struct {
		Entries []map[string]any `json:"entries"`
	}
	if err := json.Unmarshal(w.Body.Bytes(), &list); err != nil || len(list.Entries) != 2 {
		t.Fatal(err, w.Body.String())
	}
	e := list.Entries[0]
	for _, k := range []string{"name", "score", "date", "difficulty", "mode", "seconds"} {
		if _, ok := e[k]; !ok {
			t.Errorf("entry lacks %q", k)
		}
	}
	if _, err := time.Parse(time.RFC3339, e["date"].(string)); err != nil {
		t.Error("date not RFC 3339")
	}
	// one table
	w = do(h, "GET", "/api/scores?mode=solitaire&difficulty=hard", "", nil)
	json.Unmarshal(w.Body.Bytes(), &list)
	if len(list.Entries) != 1 || list.Entries[0]["difficulty"] != "hard" {
		t.Fatal(w.Body.String())
	}
	// empty list is [] not null
	w = do(h, "GET", "/api/scores?mode=table&difficulty=insane", "", nil)
	if !strings.Contains(w.Body.String(), `"entries":[]`) {
		t.Fatal(w.Body.String())
	}
	w = do(h, "GET", "/api/scores/qualifies?mode=solitaire&difficulty=hard&score=1", "", nil)
	if !strings.Contains(w.Body.String(), `"qualifies":true`) {
		t.Fatal(w.Body.String())
	}
}

func TestSubmitRefusals(t *testing.T) {
	_, h := newTest(t, func(c *config.Config) { c.Scores.PerMinute = 100 })
	jsonHdr := map[string]string{"Content-Type": "application/json"}
	cases := []struct {
		name string
		body string
		hdr  map[string]string
		code int
	}{
		{"cross-site fetch", goodScore, map[string]string{"Content-Type": "application/json", "Sec-Fetch-Site": "cross-site"}, 403},
		{"foreign origin", goodScore, map[string]string{"Content-Type": "application/json", "Origin": "https://evil.example"}, 403},
		{"form post", goodScore, map[string]string{"Content-Type": "application/x-www-form-urlencoded"}, 415},
		{"malformed", `{"name":`, jsonHdr, 400},
		{"unknown field", `{"name":"a","score":1,"bogus":1}`, jsonHdr, 400},
		{"implausible", strings.Replace(goodScore, "4200", "999999999", 1), jsonHdr, 400},
		{"too big", `{"name":"` + strings.Repeat("a", 5000) + `"}`, jsonHdr, 400},
	}
	for _, c := range cases {
		if w := do(h, "POST", "/api/scores", c.body, c.hdr); w.Code != c.code {
			t.Errorf("%s: %d %s", c.name, w.Code, w.Body.String())
		}
	}
	// same origin by Origin header is fine
	w := do(h, "POST", "http://game.example/api/scores", goodScore, map[string]string{"Content-Type": "application/json", "Origin": "http://game.example"})
	if w.Code != 200 {
		t.Fatal(w.Code, w.Body.String())
	}
}

func TestReadOnlyScores(t *testing.T) {
	_, h := newTest(t, func(c *config.Config) { c.Scores.ReadOnly = true })
	if w := do(h, "POST", "/api/scores", goodScore, map[string]string{"Content-Type": "application/json"}); w.Code != 403 {
		t.Fatal(w.Code)
	}
}

func TestRateLimit(t *testing.T) {
	_, h := newTest(t, nil) // 3 per minute
	hdr := map[string]string{"Content-Type": "application/json"}
	for i := 0; i < 3; i++ {
		if w := do(h, "POST", "/api/scores", goodScore, hdr); w.Code != 200 {
			t.Fatal(i, w.Code)
		}
	}
	w := do(h, "POST", "/api/scores", goodScore, hdr)
	if w.Code != 429 || w.Header().Get("Retry-After") == "" {
		t.Fatal(w.Code)
	}
	// a spoofed X-Forwarded-For from an untrusted peer does not help
	hdr["X-Forwarded-For"] = "203.0.113.9"
	if w := do(h, "POST", "/api/scores", goodScore, hdr); w.Code != 429 {
		t.Fatal("XFF from untrusted peer was believed", w.Code)
	}
}

func TestLimiterWindow(t *testing.T) {
	l := newLimiter(2, time.Minute)
	now := time.Unix(1000, 0)
	l.now = func() time.Time { return now }
	a := netip.MustParseAddr("192.0.2.1")
	if !l.allow(a) || !l.allow(a) || l.allow(a) {
		t.Fatal("limit")
	}
	if !l.allow(netip.MustParseAddr("192.0.2.2")) {
		t.Fatal("per address")
	}
	now = now.Add(61 * time.Second)
	if !l.allow(a) {
		t.Fatal("window did not slide")
	}
}

func TestClientIP(t *testing.T) {
	s, _ := newTest(t, func(c *config.Config) { c.TrustedProxies = []string{"127.0.0.1/32", "10.0.0.0/8"} })
	req := func(remote string, xff ...string) string {
		r := httptest.NewRequest("GET", "/", nil)
		r.RemoteAddr = remote
		for _, x := range xff {
			r.Header.Add("X-Forwarded-For", x)
		}
		return s.clientIP(r).String()
	}
	cases := []struct{ got, want string }{
		{req("192.0.2.7:1234"), "192.0.2.7"},
		{req("192.0.2.7:1234", "198.51.100.1"), "192.0.2.7"},                    // untrusted peer
		{req("127.0.0.1:1234", "198.51.100.1"), "198.51.100.1"},                 // trusted proxy
		{req("127.0.0.1:1", "6.6.6.6, 198.51.100.1, 10.1.2.3"), "198.51.100.1"}, // chain: rightmost untrusted
		{req("127.0.0.1:1", "6.6.6.6", "10.9.9.9"), "6.6.6.6"},
		{req("127.0.0.1:1", "garbage"), "127.0.0.1"},
		{req("[::ffff:192.0.2.8]:5"), "192.0.2.8"},
	}
	for i, c := range cases {
		if c.got != c.want {
			t.Errorf("case %d: %s, want %s", i, c.got, c.want)
		}
	}
}

func TestStatic(t *testing.T) {
	_, h := newTest(t, nil)
	w := do(h, "GET", "/js/main.js", "", map[string]string{"Accept-Encoding": "gzip, br"})
	if w.Code != 200 || w.Header().Get("Content-Encoding") != "gzip" || !strings.HasPrefix(w.Header().Get("Content-Type"), "text/javascript") {
		t.Fatal(w.Code, w.Header())
	}
	zr, err := gzip.NewReader(bytes.NewReader(w.Body.Bytes()))
	if err != nil {
		t.Fatal(err)
	}
	plain, _ := io.ReadAll(zr)
	if string(plain) != bigJS {
		t.Fatal("gzip body differs")
	}
	if !strings.Contains(w.Header().Get("Vary"), "Accept-Encoding") || w.Header().Get("Cache-Control") == "" {
		t.Fatal(w.Header())
	}
	etag := w.Header().Get("ETag")
	if etag == "" {
		t.Fatal("no etag")
	}
	if w := do(h, "GET", "/js/main.js", "", map[string]string{"If-None-Match": etag}); w.Code != 304 || w.Body.Len() != 0 {
		t.Fatal("conditional GET", w.Code)
	}
	// without gzip support the plain file is sent
	if w := do(h, "GET", "/js/main.js", "", nil); w.Header().Get("Content-Encoding") != "" || w.Body.String() != bigJS {
		t.Fatal("identity")
	}
	if w := do(h, "GET", "/fonts/a.woff2", "", nil); w.Header().Get("Content-Type") != "font/woff2" {
		t.Fatal(w.Header().Get("Content-Type"))
	}
	if w := do(h, "GET", "/", "", nil); w.Header().Get("Cache-Control") != "no-cache" || !strings.Contains(w.Body.String(), "Master Mahjong") {
		t.Fatal("index")
	}
	if w := do(h, "HEAD", "/js/main.js", "", nil); w.Code != 200 || w.Body.Len() != 0 {
		t.Fatal("HEAD", w.Code)
	}
}

func TestStaticRefusals(t *testing.T) {
	_, h := newTest(t, nil)
	for _, p := range []string{"/js/.hidden.js", "/embed.go", "/../../etc/passwd", "/js/../../etc/passwd", "/nope.js", "/js", "/%2e%2e/etc/passwd"} {
		r := httptest.NewRequest("GET", "/", nil)
		r.URL.Path = p
		w := httptest.NewRecorder()
		h.ServeHTTP(w, r)
		if w.Code == 200 {
			t.Errorf("%s served", p)
		}
	}
}

func TestRedirectAndACME(t *testing.T) {
	root := t.TempDir()
	dir := filepath.Join(root, ".well-known", "acme-challenge")
	os.MkdirAll(dir, 0o755)
	os.WriteFile(filepath.Join(dir, "tok-EN_123"), []byte("tok.key"), 0o644)
	os.WriteFile(filepath.Join(root, "secret"), []byte("nope"), 0o644)
	cfg := config.Default()
	cfg.Port = 8443
	cfg.TLS.ACMEWebroot = root
	h := RedirectHandler(cfg)

	w := do(h, "GET", "http://mj.example/.well-known/acme-challenge/tok-EN_123", "", nil)
	if w.Code != 200 || w.Body.String() != "tok.key" {
		t.Fatal(w.Code, w.Body.String())
	}
	for _, p := range []string{"/.well-known/acme-challenge/", "/.well-known/acme-challenge/..", "/.well-known/acme-challenge/a/b", "/.well-known/acme-challenge/x.y", "/.well-known/acme-challenge/missing"} {
		r := httptest.NewRequest("GET", "http://mj.example/", nil)
		r.URL.Path = p
		w := httptest.NewRecorder()
		h.ServeHTTP(w, r)
		if w.Code != 404 {
			t.Errorf("%s: %d", p, w.Code)
		}
	}
	w = do(h, "GET", "http://mj.example:8080/play?x=1", "", nil)
	if w.Code != 301 || w.Header().Get("Location") != "https://mj.example:8443/play?x=1" {
		t.Fatal(w.Code, w.Header().Get("Location"))
	}
	cfg.Port = 443
	w = do(h, "GET", "http://mj.example/", "", nil)
	if w.Header().Get("Location") != "https://mj.example/" {
		t.Fatal(w.Header().Get("Location"))
	}
	r := httptest.NewRequest("GET", "http://[::1]:80/", nil)
	w = httptest.NewRecorder()
	h.ServeHTTP(w, r)
	if w.Header().Get("Location") != "https://[::1]/" {
		t.Fatal(w.Header().Get("Location"))
	}
}
