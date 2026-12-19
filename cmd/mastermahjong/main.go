// Command mastermahjong serves the Master Mahjong browser game.
//
// It is a single static binary: the client is embedded. It runs on its
// own, behind a reverse proxy, as a hardened systemd service or as one of
// the games of the arcade launcher (github.com/rom/arcadelauncher), which
// starts it with -listen, -port, -data-dir and -trusted-proxies.
package main

import (
	"context"
	"crypto/tls"
	"encoding/json"
	"flag"
	"errors"
	"fmt"
	"io/fs"
	"log/slog"
	"net"
	"net/http"
	"os"
	"os/signal"
	"path/filepath"
	"strconv"
	"sync"
	"syscall"
	"text/tabwriter"
	"time"

	"github.com/rom/mastermahjong/internal/config"
	"github.com/rom/mastermahjong/internal/sandbox"
	"github.com/rom/mastermahjong/internal/scores"
	"github.com/rom/mastermahjong/internal/server"
	"github.com/rom/mastermahjong/internal/version"
	"github.com/rom/mastermahjong/web"
)

func main() {
	if err := run(os.Args[1:]); err != nil {
		if errors.Is(err, errHelp) {
			os.Exit(0)
		}
		fmt.Fprintln(os.Stderr, "mastermahjong:", err)
		os.Exit(1)
	}
}

var errHelp = errors.New("help")

func run(args []string) error {
	cfg, res, err := config.Load(config.Options{Args: args})
	if err != nil {
		if errors.Is(err, flagErrHelp()) {
			return errHelp
		}
		return err
	}
	switch {
	case res.Version:
		fmt.Println("mastermahjong", version.Version)
		return nil
	case res.PrintConfig:
		enc := json.NewEncoder(os.Stdout)
		enc.SetIndent("", "  ")
		if err := enc.Encode(cfg); err != nil {
			return err
		}
		tw := tabwriter.NewWriter(os.Stderr, 2, 4, 2, ' ', 0)
		fmt.Fprintln(tw, "\nFLAG\tENV\tVALUE")
		for _, d := range config.Describe(cfg) {
			fmt.Fprintf(tw, "%s\t%s\t%s\n", d[0], d[1], d[2])
		}
		return tw.Flush()
	}

	log := newLogger(cfg)
	if err := os.MkdirAll(cfg.DataDir, 0o700); err != nil {
		return fmt.Errorf("data dir: %w", err)
	}
	if res.CheckOnly {
		fmt.Println("configuration ok")
		return nil
	}

	store, err := scores.Open(cfg.ScoresFile(), cfg.Scores.Keep, scores.Rules{Modes: config.Modes, Difficulties: config.Difficulties})
	if err != nil {
		return fmt.Errorf("scores: %w", err)
	}

	var files fs.FS = web.Files
	if cfg.StaticDir != "" {
		files = os.DirFS(cfg.StaticDir)
		log.Warn("serving the client from disk (development)", "dir", cfg.StaticDir)
	}
	srv := server.New(cfg, log, files, store)

	// TLS: load now (before the sandbox) and reload on SIGHUP
	var certs *certReloader
	if cfg.TLSEnabled() {
		certs, err = newCertReloader(cfg.TLS.Cert, cfg.TLS.Key)
		if err != nil {
			return err
		}
	}

	ln, err := net.Listen("tcp", cfg.Addr())
	if err != nil {
		return err
	}
	var redirectLn net.Listener
	if cfg.TLS.RedirectPort != 0 {
		redirectLn, err = net.Listen("tcp", net.JoinHostPort(cfg.Listen, strconv.Itoa(cfg.TLS.RedirectPort)))
		if err != nil {
			return err
		}
	}

	if cfg.Sandbox.Enabled {
		opt := sandbox.Options{
			NoNewPrivs:       cfg.Sandbox.NoNewPrivs,
			Landlock:         cfg.Sandbox.Landlock,
			Seccomp:          cfg.Sandbox.Seccomp,
			DropCapabilities: cfg.Sandbox.DropCapabilities,
			MaxOpenFiles:     cfg.Sandbox.MaxOpenFiles,
			ReadWrite:        []string{cfg.DataDir},
		}
		for _, p := range []string{cfg.StaticDir, cfg.TLS.ACMEWebroot} {
			if p != "" {
				opt.ReadOnly = append(opt.ReadOnly, p)
			}
		}
		for _, p := range []string{cfg.TLS.Cert, cfg.TLS.Key} {
			if p != "" {
				// certificates are renewed by replacing the file, so keep the directory
				opt.ReadOnly = append(opt.ReadOnly, filepath.Dir(p))
			}
		}
		if err := sandbox.Apply(opt, log); err != nil {
			return fmt.Errorf("sandbox: %w", err)
		}
	}

	httpSrv := &http.Server{
		Handler:           srv.Handler(),
		ReadTimeout:       cfg.ReadTimeout.Duration,
		ReadHeaderTimeout: 10 * time.Second,
		WriteTimeout:      cfg.WriteTimeout.Duration,
		IdleTimeout:       cfg.IdleTimeout.Duration,
		MaxHeaderBytes:    32 << 10,
		ErrorLog:          slog.NewLogLogger(log.Handler(), slog.LevelDebug),
	}
	scheme := "http"
	if certs != nil {
		scheme = "https"
		httpSrv.TLSConfig = &tls.Config{MinVersion: tls.VersionTLS12, GetCertificate: certs.get}
	}

	ctx, stop := signal.NotifyContext(context.Background(), syscall.SIGINT, syscall.SIGTERM)
	defer stop()
	hup := make(chan os.Signal, 1)
	signal.Notify(hup, syscall.SIGHUP)
	go func() {
		for range hup {
			if certs != nil {
				if err := certs.reload(); err != nil {
					log.Error("reloading TLS certificate", "err", err)
				} else {
					log.Info("TLS certificate reloaded")
				}
			}
		}
	}()

	errc := make(chan error, 2)
	go func() {
		if certs != nil {
			errc <- httpSrv.ServeTLS(ln, "", "")
		} else {
			errc <- httpSrv.Serve(ln)
		}
	}()
	var redirectSrv *http.Server
	if redirectLn != nil {
		redirectSrv = &http.Server{Handler: server.RedirectHandler(cfg), ReadHeaderTimeout: 10 * time.Second,
			ReadTimeout: 10 * time.Second, WriteTimeout: 10 * time.Second}
		go func() { errc <- redirectSrv.Serve(redirectLn) }()
	}
	log.Info("Master Mahjong ready", "version", version.Version, "url", scheme+"://"+displayAddr(cfg), "data", cfg.DataDir)

	select {
	case <-ctx.Done():
	case err := <-errc:
		if !errors.Is(err, http.ErrServerClosed) {
			return err
		}
	}
	log.Info("shutting down")
	sctx, cancel := context.WithTimeout(context.Background(), 10*time.Second)
	defer cancel()
	if redirectSrv != nil {
		_ = redirectSrv.Shutdown(sctx)
	}
	return httpSrv.Shutdown(sctx)
}

func flagErrHelp() error { return flagHelp }

func displayAddr(cfg *config.Config) string {
	host := cfg.Listen
	if host == "" || host == "0.0.0.0" || host == "::" {
		host = "localhost"
	}
	return net.JoinHostPort(host, strconv.Itoa(cfg.Port))
}

func newLogger(cfg *config.Config) *slog.Logger {
	var lvl slog.Level
	_ = lvl.UnmarshalText([]byte(cfg.LogLevel))
	opts := &slog.HandlerOptions{Level: lvl}
	if cfg.LogFormat == "json" {
		return slog.New(slog.NewJSONHandler(os.Stderr, opts))
	}
	return slog.New(slog.NewTextHandler(os.Stderr, opts))
}

type certReloader struct {
	certFile, keyFile string
	mu                sync.RWMutex
	cert              *tls.Certificate
}

func newCertReloader(certFile, keyFile string) (*certReloader, error) {
	c := &certReloader{certFile: certFile, keyFile: keyFile}
	return c, c.reload()
}

func (c *certReloader) reload() error {
	cert, err := tls.LoadX509KeyPair(c.certFile, c.keyFile)
	if err != nil {
		return fmt.Errorf("tls: %w", err)
	}
	c.mu.Lock()
	c.cert = &cert
	c.mu.Unlock()
	return nil
}

func (c *certReloader) get(*tls.ClientHelloInfo) (*tls.Certificate, error) {
	c.mu.RLock()
	defer c.mu.RUnlock()
	return c.cert, nil
}

var flagHelp = flag.ErrHelp
