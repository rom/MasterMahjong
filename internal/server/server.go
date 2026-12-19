// Package server is the HTTP side of Master Mahjong: the static client,
// the configuration and top 10 APIs, security headers, rate limits and
// the HTTPS redirect with the ACME webroot.
package server

import (
	"bytes"
	"compress/gzip"
	"crypto/sha256"
	"encoding/hex"
	"encoding/json"
	"errors"
	"io"
	"io/fs"
	"log/slog"
	"mime"
	"net"
	"net/http"
	"net/netip"
	"os"
	"path"
	"path/filepath"
	"strconv"
	"strings"
	"sync"
	"time"

	"github.com/rom/mastermahjong/internal/config"
	"github.com/rom/mastermahjong/internal/scores"
	"github.com/rom/mastermahjong/internal/version"
)

// Server serves the game.
type Server struct {
	cfg    *config.Config
	log    *slog.Logger
	files  fs.FS
	store  *scores.Store
	limit  *limiter
	assets sync.Map // path -> *asset
	csp    string
	start  time.Time
}

// New builds a server. files is the client (embedded or from disk).
func New(cfg *config.Config, log *slog.Logger, files fs.FS, store *scores.Store) *Server {
	s := &Server{cfg: cfg, log: log, files: files, store: store, start: time.Now(),
		limit: newLimiter(cfg.Scores.PerMinute, time.Minute)}
	ancestors := "'self'"
	for _, o := range cfg.FrameAncestors {
		ancestors += " " + o
	}
	s.csp = strings.Join([]string{
		"default-src 'self'",
		"script-src 'self'",
		// the client sets styles from JavaScript and draws SVG characters with
		// style attributes; no third-party style sources are allowed
		"style-src 'self' 'unsafe-inline'",
		"img-src 'self' data: blob:",
		"font-src 'self'",
		"media-src 'self' blob:",
		"connect-src 'self'",
		"worker-src 'self' blob:",
		"object-src 'none'",
		"base-uri 'none'",
		"form-action 'self'",
		"frame-ancestors " + ancestors,
	}, "; ")
	return s
}

// Handler returns the main HTTP handler.
func (s *Server) Handler() http.Handler {
	mux := http.NewServeMux()
	mux.HandleFunc("GET /healthz", s.health)
	mux.HandleFunc("GET /api/config", s.apiConfig)
	mux.HandleFunc("GET /api/scores", s.apiScores)
	mux.HandleFunc("POST /api/scores", s.apiSubmit)
	mux.HandleFunc("GET /api/scores/qualifies", s.apiQualifies)
	mux.HandleFunc("GET /", s.static)
	return s.headers(s.recoverer(mux))
}

func (s *Server) recoverer(next http.Handler) http.Handler {
	return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		defer func() {
			if v := recover(); v != nil {
				if v == http.ErrAbortHandler {
					panic(v)
				}
				s.log.Error("panic", "path", r.URL.Path, "err", v)
				http.Error(w, "internal error", http.StatusInternalServerError)
			}
		}()
		next.ServeHTTP(w, r)
	})
}

func (s *Server) headers(next http.Handler) http.Handler {
	return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		h := w.Header()
		h.Set("Content-Security-Policy", s.csp)
		h.Set("X-Content-Type-Options", "nosniff")
		h.Set("Referrer-Policy", "strict-origin-when-cross-origin")
		h.Set("Cross-Origin-Resource-Policy", "same-origin")
		h.Set("Permissions-Policy", "camera=(), microphone=(), geolocation=(), payment=(), usb=(), fullscreen=(self), gamepad=(self)")
		if len(s.cfg.FrameAncestors) == 0 {
			h.Set("X-Frame-Options", "SAMEORIGIN")
		}
		if s.cfg.TLSEnabled() && s.cfg.TLS.HSTS {
			h.Set("Strict-Transport-Security", "max-age=31536000")
		}
		if r.Method != http.MethodGet && r.Method != http.MethodHead && r.Method != http.MethodPost {
			http.Error(w, "method not allowed", http.StatusMethodNotAllowed)
			return
		}
		start := time.Now()
		sw := &statusWriter{ResponseWriter: w, status: 200}
		next.ServeHTTP(sw, r)
		s.log.Debug("request", "method", r.Method, "path", r.URL.Path, "status", sw.status,
			"dur", time.Since(start).Round(time.Microsecond), "ip", s.clientIP(r).String())
	})
}

type statusWriter struct {
	http.ResponseWriter
	status int
}

func (w *statusWriter) WriteHeader(code int) { w.status = code; w.ResponseWriter.WriteHeader(code) }
func (w *statusWriter) Flush() {
	if f, ok := w.ResponseWriter.(http.Flusher); ok {
		f.Flush()
	}
}

func (s *Server) health(w http.ResponseWriter, r *http.Request) {
	w.Header().Set("Cache-Control", "no-store")
	writeJSON(w, http.StatusOK, map[string]any{"status": "ok", "version": version.Version,
		"uptime": int(time.Since(s.start).Seconds())})
}

// apiConfig gives the client the operator's defaults.
func (s *Server) apiConfig(w http.ResponseWriter, r *http.Request) {
	g := s.cfg.Game
	w.Header().Set("Cache-Control", "no-store")
	writeJSON(w, http.StatusOK, map[string]any{
		"version":      version.Version,
		"lang":         g.Lang,
		"mode":         g.Mode,
		"layout":       g.Layout,
		"difficulty":   g.Difficulty,
		"tileset":      g.Tileset,
		"scene":        g.Scene,
		"view":         g.View,
		"theme":        g.Theme,
		"ruleset":      g.Ruleset,
		"players":      g.Players,
		"music":        g.Music,
		"sound":        g.Sound,
		"intro":        g.Intro,
		"demo":         g.Demo,
		"attractAfter": int(g.AttractAfter.Seconds()),
		"exitURL":      g.ExitURL,
		"scoresKeep":   s.cfg.Scores.Keep,
		"scoresOpen":   !s.cfg.Scores.ReadOnly,
	})
}

func (s *Server) apiScores(w http.ResponseWriter, r *http.Request) {
	q := r.URL.Query()
	mode, diff := q.Get("mode"), q.Get("difficulty")
	limit := s.cfg.Scores.Keep
	if mode == "" || mode == "all" || diff == "" || diff == "all" {
		limit = 100
	}
	if v, err := strconv.Atoi(q.Get("limit")); err == nil && v > 0 && v <= 500 {
		limit = v
	}
	entries := s.store.Filter(mode, diff, limit)
	if entries == nil {
		entries = []scores.Entry{}
	}
	w.Header().Set("Cache-Control", "no-store")
	writeJSON(w, http.StatusOK, map[string]any{"entries": entries})
}

func (s *Server) apiQualifies(w http.ResponseWriter, r *http.Request) {
	q := r.URL.Query()
	score, _ := strconv.Atoi(q.Get("score"))
	w.Header().Set("Cache-Control", "no-store")
	writeJSON(w, http.StatusOK, map[string]any{
		"qualifies": !s.cfg.Scores.ReadOnly && s.store.Qualifies(q.Get("mode"), q.Get("difficulty"), score)})
}

func (s *Server) apiSubmit(w http.ResponseWriter, r *http.Request) {
	if s.cfg.Scores.ReadOnly {
		writeJSON(w, http.StatusForbidden, map[string]string{"error": "the top lists are read-only"})
		return
	}
	if !s.sameOrigin(r) {
		writeJSON(w, http.StatusForbidden, map[string]string{"error": "cross-origin request refused"})
		return
	}
	if ct, _, _ := mime.ParseMediaType(r.Header.Get("Content-Type")); ct != "application/json" {
		writeJSON(w, http.StatusUnsupportedMediaType, map[string]string{"error": "send application/json"})
		return
	}
	ip := s.clientIP(r)
	if !s.limit.allow(ip) {
		w.Header().Set("Retry-After", "60")
		writeJSON(w, http.StatusTooManyRequests, map[string]string{"error": "too many submissions, try again in a minute"})
		return
	}
	var sub scores.Submission
	dec := json.NewDecoder(io.LimitReader(r.Body, 4096))
	dec.DisallowUnknownFields()
	if err := dec.Decode(&sub); err != nil {
		writeJSON(w, http.StatusBadRequest, map[string]string{"error": "malformed request"})
		return
	}
	rank, table, err := s.store.Add(sub)
	if errors.Is(err, scores.ErrInvalid) {
		writeJSON(w, http.StatusBadRequest, map[string]string{"error": err.Error()})
		return
	}
	if err != nil {
		s.log.Error("saving scores", "err", err)
	}
	s.log.Info("score", "name", sub.Name, "score", sub.Score, "mode", sub.Mode, "difficulty", sub.Difficulty, "rank", rank)
	writeJSON(w, http.StatusOK, map[string]any{"rank": rank, "entries": table})
}

// sameOrigin checks Origin / Sec-Fetch-Site so other sites cannot post
// scores in a visitor's name.
func (s *Server) sameOrigin(r *http.Request) bool {
	if site := r.Header.Get("Sec-Fetch-Site"); site != "" {
		return site == "same-origin" || site == "none"
	}
	origin := r.Header.Get("Origin")
	if origin == "" {
		return true // non-browser client (curl, tests)
	}
	host := r.Host
	return origin == "http://"+host || origin == "https://"+host
}

// clientIP returns the peer address, or the X-Forwarded-For client when the
// peer is a trusted proxy.
func (s *Server) clientIP(r *http.Request) netip.Addr {
	host, _, err := net.SplitHostPort(r.RemoteAddr)
	if err != nil {
		host = r.RemoteAddr
	}
	peer, err := netip.ParseAddr(host)
	if err != nil {
		return netip.Addr{}
	}
	peer = peer.Unmap()
	if !s.trusted(peer) {
		return peer
	}
	xff := r.Header.Values("X-Forwarded-For")
	parts := strings.Split(strings.Join(xff, ","), ",")
	// walk from the right, skipping trusted proxies
	for i := len(parts) - 1; i >= 0; i-- {
		a, err := netip.ParseAddr(strings.TrimSpace(parts[i]))
		if err != nil {
			break
		}
		a = a.Unmap()
		if !s.trusted(a) {
			return a
		}
		peer = a
	}
	return peer
}

func (s *Server) trusted(a netip.Addr) bool {
	for _, p := range s.cfg.TrustedNets() {
		if p.Contains(a) {
			return true
		}
	}
	return false
}

func writeJSON(w http.ResponseWriter, code int, v any) {
	w.Header().Set("Content-Type", "application/json; charset=utf-8")
	w.WriteHeader(code)
	enc := json.NewEncoder(w)
	_ = enc.Encode(v)
}

// --- static files -------------------------------------------------------------

type asset struct {
	data, gz []byte
	etag     string
	ctype    string
	mod      time.Time
}

var compressible = map[string]bool{".html": true, ".js": true, ".css": true, ".json": true, ".svg": true, ".webmanifest": true, ".txt": true, ".mjs": true}

func (s *Server) load(name string) (*asset, error) {
	if s.cfg.StaticDir == "" {
		if v, ok := s.assets.Load(name); ok {
			return v.(*asset), nil
		}
	}
	f, err := s.files.Open(name)
	if err != nil {
		return nil, err
	}
	defer f.Close()
	st, err := f.Stat()
	if err != nil || st.IsDir() {
		return nil, fs.ErrNotExist
	}
	data, err := io.ReadAll(io.LimitReader(f, 32<<20))
	if err != nil {
		return nil, err
	}
	sum := sha256.Sum256(data)
	ext := strings.ToLower(path.Ext(name))
	a := &asset{data: data, etag: `"` + hex.EncodeToString(sum[:12]) + `"`, mod: st.ModTime()}
	a.ctype = mime.TypeByExtension(ext)
	switch ext {
	case ".js", ".mjs":
		a.ctype = "text/javascript; charset=utf-8"
	case ".webmanifest":
		a.ctype = "application/manifest+json"
	case ".woff2":
		a.ctype = "font/woff2"
	}
	if a.ctype == "" {
		a.ctype = "application/octet-stream"
	}
	if compressible[ext] && len(data) > 512 {
		var buf bytes.Buffer
		zw, _ := gzip.NewWriterLevel(&buf, gzip.BestCompression)
		_, _ = zw.Write(data)
		_ = zw.Close()
		if buf.Len() < len(data) {
			a.gz = buf.Bytes()
		}
	}
	if s.cfg.StaticDir == "" {
		s.assets.Store(name, a)
	}
	return a, nil
}

func (s *Server) static(w http.ResponseWriter, r *http.Request) {
	name := strings.TrimPrefix(path.Clean("/"+r.URL.Path), "/")
	if name == "" {
		name = "index.html"
	}
	if strings.HasPrefix(name, ".") || strings.Contains(name, "/.") || strings.HasSuffix(name, ".go") {
		http.NotFound(w, r)
		return
	}
	a, err := s.load(name)
	if err != nil {
		http.NotFound(w, r)
		return
	}
	h := w.Header()
	h.Set("Content-Type", a.ctype)
	h.Set("ETag", a.etag)
	h.Add("Vary", "Accept-Encoding")
	if name == "index.html" || s.cfg.StaticDir != "" {
		h.Set("Cache-Control", "no-cache")
	} else {
		h.Set("Cache-Control", "public, max-age=3600, must-revalidate")
	}
	if match := r.Header.Get("If-None-Match"); match != "" && strings.Contains(match, a.etag) {
		w.WriteHeader(http.StatusNotModified)
		return
	}
	body := a.data
	if a.gz != nil && strings.Contains(r.Header.Get("Accept-Encoding"), "gzip") {
		h.Set("Content-Encoding", "gzip")
		body = a.gz
	}
	h.Set("Content-Length", strconv.Itoa(len(body)))
	if r.Method == http.MethodHead {
		return
	}
	_, _ = w.Write(body)
}

// RedirectHandler sends plain HTTP to HTTPS and serves ACME HTTP-01
// challenges from the webroot (used by scripts/letsencrypt.sh).
func RedirectHandler(cfg *config.Config) http.Handler {
	return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		const acme = "/.well-known/acme-challenge/"
		if cfg.TLS.ACMEWebroot != "" && strings.HasPrefix(r.URL.Path, acme) {
			tok := strings.TrimPrefix(r.URL.Path, acme)
			if tok == "" || strings.ContainsAny(tok, "/\\.") {
				http.NotFound(w, r)
				return
			}
			p := filepath.Join(cfg.TLS.ACMEWebroot, ".well-known", "acme-challenge", tok)
			b, err := os.ReadFile(p)
			if err != nil {
				http.NotFound(w, r)
				return
			}
			w.Header().Set("Content-Type", "text/plain")
			_, _ = w.Write(b)
			return
		}
		host := r.Host
		if h, _, err := net.SplitHostPort(host); err == nil {
			host = h
		}
		if strings.Contains(host, ":") {
			host = "[" + host + "]"
		}
		target := "https://" + host
		if cfg.Port != 443 {
			target += ":" + strconv.Itoa(cfg.Port)
		}
		http.Redirect(w, r, target+r.URL.RequestURI(), http.StatusMovedPermanently)
	})
}

// --- rate limiter ------------------------------------------------------------

type limiter struct {
	mu     sync.Mutex
	n      int
	window time.Duration
	hits   map[netip.Addr][]time.Time
	now    func() time.Time
}

func newLimiter(n int, window time.Duration) *limiter {
	return &limiter{n: n, window: window, hits: map[netip.Addr][]time.Time{}, now: time.Now}
}

func (l *limiter) allow(a netip.Addr) bool {
	l.mu.Lock()
	defer l.mu.Unlock()
	now := l.now()
	cut := now.Add(-l.window)
	if len(l.hits) > 10000 { // forget everything stale
		for k, v := range l.hits {
			if len(v) == 0 || v[len(v)-1].Before(cut) {
				delete(l.hits, k)
			}
		}
	}
	h := l.hits[a]
	i := 0
	for i < len(h) && h[i].Before(cut) {
		i++
	}
	h = h[i:]
	if len(h) >= l.n {
		l.hits[a] = h
		return false
	}
	l.hits[a] = append(h, now)
	return true
}
