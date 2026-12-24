// Package config loads the Master Mahjong server configuration.
//
// Settings are resolved in this order (later wins):
//
//  1. built-in defaults (Default),
//  2. a JSON configuration file (-config or MM_CONFIG),
//  3. MM_* environment variables,
//  4. command line flags.
//
// Every option has a flag, an environment variable and a JSON key, so the
// server can be configured the way that suits the deployment: a config
// file for systemd, flags for the arcade launcher, env vars for containers.
package config

import (
	"encoding/json"
	"errors"
	"flag"
	"fmt"
	"io"
	"net"
	"net/netip"
	"os"
	"path/filepath"
	"reflect"
	"strconv"
	"strings"
	"time"
)

// Duration is a time.Duration that reads and writes as "30s", "5m".
type Duration struct{ time.Duration }

// MarshalJSON writes the duration as a string.
func (d Duration) MarshalJSON() ([]byte, error) { return json.Marshal(d.String()) }

// UnmarshalJSON accepts "30s" style strings or a number of seconds.
func (d *Duration) UnmarshalJSON(b []byte) error {
	var s string
	if err := json.Unmarshal(b, &s); err == nil {
		v, err := time.ParseDuration(s)
		if err != nil {
			return err
		}
		d.Duration = v
		return nil
	}
	var n float64
	if err := json.Unmarshal(b, &n); err != nil {
		return fmt.Errorf("duration must be a string like \"30s\" or a number of seconds")
	}
	d.Duration = time.Duration(n * float64(time.Second))
	return nil
}

// TLS holds the HTTPS settings.
type TLS struct {
	// Cert and Key enable HTTPS when both are set.
	Cert string `json:"cert"`
	Key  string `json:"key"`
	// RedirectPort, when not 0, opens a plain HTTP listener that redirects
	// to HTTPS and serves ACME HTTP-01 challenges from ACMEWebroot.
	RedirectPort int    `json:"redirectPort"`
	ACMEWebroot  string `json:"acmeWebroot"`
	// HSTS sends Strict-Transport-Security when serving HTTPS.
	HSTS bool `json:"hsts"`
}

// Sandbox controls the self-confinement applied after the listeners are open.
type Sandbox struct {
	Enabled          bool `json:"enabled"`
	NoNewPrivs       bool `json:"noNewPrivs"`
	Landlock         bool `json:"landlock"`
	Seccomp          bool `json:"seccomp"`
	DropCapabilities bool `json:"dropCapabilities"`
	// MaxOpenFiles is the RLIMIT_NOFILE applied to the process (0 = keep).
	MaxOpenFiles int `json:"maxOpenFiles"`
}

// Game holds the defaults the client starts with. Players can change all of
// them in the settings screen; these are only the operator's choice for a
// first visit.
type Game struct {
	Lang       string `json:"lang"`       // auto, en or sv
	Mode       string `json:"mode"`       // solitaire, connect, triples, memory, zen, table
	Layout     string `json:"layout"`     // solitaire layout id
	Difficulty string `json:"difficulty"` // supereasy, easy, normal, hard, superhard, insane
	Tileset    string `json:"tileset"`
	Scene      string `json:"scene"` // club, market, room, garden, city
	View       string `json:"view"`  // 2d or 3d
	Theme      string `json:"theme"`
	Ruleset    string `json:"ruleset"` // table game scoring system
	Players    int    `json:"players"` // table game seats (2..4)
	Music      bool   `json:"music"`
	Sound      bool   `json:"sound"`
	Intro      bool   `json:"intro"` // play the opening film sequence
	// Demo starts the client in demo (attract) mode.
	Demo bool `json:"demo"`
	// AttractAfter starts the demo after this long without input on the
	// title screen (0 disables).
	AttractAfter Duration `json:"attractAfter"`
	// ExitURL is where "Exit" goes when the game is not inside the arcade
	// launcher (empty hides the button).
	ExitURL string `json:"exitURL"`
}

// Scores controls the top 10 tables.
type Scores struct {
	// Keep is the number of entries per table (default 10).
	Keep int `json:"keep"`
	// PerMinute limits submissions per client address.
	PerMinute int `json:"perMinute"`
	// ReadOnly disables new submissions (e.g. for a kiosk).
	ReadOnly bool `json:"readOnly"`
}

// Config is the complete server configuration.
type Config struct {
	Listen string `json:"listen"`
	Port   int    `json:"port"`
	// DataDir holds scores.json. It must be writable.
	DataDir string `json:"dataDir"`
	// StaticDir serves the client from disk instead of the embedded copy
	// (development).
	StaticDir string `json:"staticDir"`
	LogLevel  string `json:"logLevel"`
	LogFormat string `json:"logFormat"` // text or json
	// TrustedProxies are CIDRs whose X-Forwarded-For is believed.
	TrustedProxies []string `json:"trustedProxies"`
	// FrameAncestors are origins allowed to frame the game (CSP
	// frame-ancestors). "'self'" is always allowed.
	FrameAncestors []string `json:"frameAncestors"`
	ReadTimeout    Duration `json:"readTimeout"`
	WriteTimeout   Duration `json:"writeTimeout"`
	IdleTimeout    Duration `json:"idleTimeout"`
	TLS            TLS      `json:"tls"`
	Sandbox        Sandbox  `json:"sandbox"`
	Game           Game     `json:"game"`
	Scores         Scores   `json:"scores"`

	// set by Load, not configurable
	ConfigFile  string `json:"-"`
	trustedNets []netip.Prefix
}

// Allowed values, shared with the client (see web/js/core/constants.js).
var (
	Modes        = []string{"solitaire", "timed", "connect", "gravity", "triples", "memory", "zen", "daily", "race", "table"}
	Difficulties = []string{"supereasy", "easy", "normal", "hard", "superhard", "insane"}
	Scenes       = []string{"club", "market", "room", "garden", "city"}
	Views        = []string{"2d", "3d"}
	Tilesets     = []string{"ivory", "jade", "porcelain", "ebony", "neon", "lacquer", "parchment", "bigprint"}
	Themes       = []string{"imperial", "jade", "sakura", "midnight", "neon", "ink", "contrast"}
	Languages    = []string{"auto", "en", "sv"}
	Rulesets     = []string{"hongkong", "riichi", "chinese", "classic", "chicken"}
)

// Default returns the built-in configuration.
func Default() *Config {
	return &Config{
		Listen:       "0.0.0.0",
		Port:         8080,
		DataDir:      "data",
		LogLevel:     "info",
		LogFormat:    "text",
		ReadTimeout:  Duration{15 * time.Second},
		WriteTimeout: Duration{30 * time.Second},
		IdleTimeout:  Duration{120 * time.Second},
		TLS:          TLS{HSTS: true},
		Sandbox: Sandbox{
			Enabled: true, NoNewPrivs: true, Landlock: true, Seccomp: true,
			DropCapabilities: true, MaxOpenFiles: 4096,
		},
		Game: Game{
			Lang: "auto", Mode: "solitaire", Layout: "turtle", Difficulty: "normal", Tileset: "ivory",
			Scene: "room", View: "3d", Theme: "imperial", Ruleset: "hongkong", Players: 4,
			Music: true, Sound: true, Intro: true, AttractAfter: Duration{90 * time.Second},
		},
		Scores: Scores{Keep: 10, PerMinute: 12},
	}
}

// flagSpec binds one option to its flag, env var and setter.
type flagSpec struct {
	name, env, usage string
	set              func(cfg *Config, v string) error
	get              func(cfg *Config) string
	isBool           bool
}

func str(p func(*Config) *string) (func(*Config, string) error, func(*Config) string) {
	return func(c *Config, v string) error { *p(c) = v; return nil },
		func(c *Config) string { return *p(c) }
}

func integer(p func(*Config) *int) (func(*Config, string) error, func(*Config) string) {
	return func(c *Config, v string) error {
			n, err := strconv.Atoi(strings.TrimSpace(v))
			if err != nil {
				return fmt.Errorf("not a number: %q", v)
			}
			*p(c) = n
			return nil
		},
		func(c *Config) string { return strconv.Itoa(*p(c)) }
}

func boolean(p func(*Config) *bool) (func(*Config, string) error, func(*Config) string) {
	return func(c *Config, v string) error {
			b, err := strconv.ParseBool(strings.TrimSpace(v))
			if err != nil {
				return fmt.Errorf("not a boolean: %q", v)
			}
			*p(c) = b
			return nil
		},
		func(c *Config) string { return strconv.FormatBool(*p(c)) }
}

func duration(p func(*Config) *Duration) (func(*Config, string) error, func(*Config) string) {
	return func(c *Config, v string) error {
			d, err := time.ParseDuration(strings.TrimSpace(v))
			if err != nil {
				return fmt.Errorf("not a duration: %q", v)
			}
			p(c).Duration = d
			return nil
		},
		func(c *Config) string { return p(c).String() }
}

func list(p func(*Config) *[]string) (func(*Config, string) error, func(*Config) string) {
	return func(c *Config, v string) error {
			var out []string
			for _, s := range strings.Split(v, ",") {
				if s = strings.TrimSpace(s); s != "" {
					out = append(out, s)
				}
			}
			*p(c) = out
			return nil
		},
		func(c *Config) string { return strings.Join(*p(c), ",") }
}

func spec(name, usage string, set func(*Config, string) error, get func(*Config) string) flagSpec {
	env := "MM_" + strings.ToUpper(strings.NewReplacer("-", "_", ".", "_").Replace(name))
	return flagSpec{name: name, env: env, usage: usage, set: set, get: get}
}

func bspec(name, usage string, set func(*Config, string) error, get func(*Config) string) flagSpec {
	s := spec(name, usage, set, get)
	s.isBool = true
	return s
}

func specs() []flagSpec {
	s := func(name, usage string, p func(*Config) *string) flagSpec {
		set, get := str(p)
		return spec(name, usage, set, get)
	}
	i := func(name, usage string, p func(*Config) *int) flagSpec {
		set, get := integer(p)
		return spec(name, usage, set, get)
	}
	b := func(name, usage string, p func(*Config) *bool) flagSpec {
		set, get := boolean(p)
		return bspec(name, usage, set, get)
	}
	d := func(name, usage string, p func(*Config) *Duration) flagSpec {
		set, get := duration(p)
		return spec(name, usage, set, get)
	}
	l := func(name, usage string, p func(*Config) *[]string) flagSpec {
		set, get := list(p)
		return spec(name, usage, set, get)
	}
	return []flagSpec{
		s("listen", "listen address (IP or host name)", func(c *Config) *string { return &c.Listen }),
		i("port", "TCP port of the web server", func(c *Config) *int { return &c.Port }),
		s("data-dir", "directory for the top 10 tables", func(c *Config) *string { return &c.DataDir }),
		s("static-dir", "serve the client from this directory instead of the embedded copy", func(c *Config) *string { return &c.StaticDir }),
		s("log-level", "debug, info, warn or error", func(c *Config) *string { return &c.LogLevel }),
		s("log-format", "text or json", func(c *Config) *string { return &c.LogFormat }),
		l("trusted-proxies", "comma separated CIDRs whose X-Forwarded-For is trusted", func(c *Config) *[]string { return &c.TrustedProxies }),
		l("frame-ancestors", "comma separated origins allowed to frame the game", func(c *Config) *[]string { return &c.FrameAncestors }),
		d("read-timeout", "HTTP read timeout", func(c *Config) *Duration { return &c.ReadTimeout }),
		d("write-timeout", "HTTP write timeout", func(c *Config) *Duration { return &c.WriteTimeout }),
		d("idle-timeout", "HTTP keep-alive idle timeout", func(c *Config) *Duration { return &c.IdleTimeout }),
		s("tls-cert", "TLS certificate (PEM); enables HTTPS together with -tls-key", func(c *Config) *string { return &c.TLS.Cert }),
		s("tls-key", "TLS private key (PEM)", func(c *Config) *string { return &c.TLS.Key }),
		i("tls-redirect-port", "plain HTTP port that redirects to HTTPS and serves ACME challenges (0 = off)", func(c *Config) *int { return &c.TLS.RedirectPort }),
		s("acme-webroot", "directory with .well-known/acme-challenge for Let's Encrypt", func(c *Config) *string { return &c.TLS.ACMEWebroot }),
		b("hsts", "send Strict-Transport-Security over HTTPS", func(c *Config) *bool { return &c.TLS.HSTS }),
		b("sandbox", "confine the process (Landlock, seccomp, capabilities)", func(c *Config) *bool { return &c.Sandbox.Enabled }),
		b("sandbox-landlock", "restrict file system access with Landlock", func(c *Config) *bool { return &c.Sandbox.Landlock }),
		b("sandbox-seccomp", "install the seccomp system call filter", func(c *Config) *bool { return &c.Sandbox.Seccomp }),
		b("sandbox-no-new-privs", "set PR_SET_NO_NEW_PRIVS", func(c *Config) *bool { return &c.Sandbox.NoNewPrivs }),
		b("sandbox-drop-caps", "drop all Linux capabilities after binding", func(c *Config) *bool { return &c.Sandbox.DropCapabilities }),
		i("max-open-files", "RLIMIT_NOFILE for the process (0 = unchanged)", func(c *Config) *int { return &c.Sandbox.MaxOpenFiles }),
		s("lang", "language for browsers that prefer neither English nor Swedish: auto (English), en or sv", func(c *Config) *string { return &c.Game.Lang }),
		s("mode", "default game mode", func(c *Config) *string { return &c.Game.Mode }),
		s("layout", "default solitaire layout", func(c *Config) *string { return &c.Game.Layout }),
		s("difficulty", "default difficulty: supereasy, easy, normal, hard, superhard, insane", func(c *Config) *string { return &c.Game.Difficulty }),
		s("tileset", "default tile set", func(c *Config) *string { return &c.Game.Tileset }),
		s("scene", "default background scene: club, market, room, garden, city", func(c *Config) *string { return &c.Game.Scene }),
		s("view", "default view: 2d or 3d", func(c *Config) *string { return &c.Game.View }),
		s("theme", "default colour theme", func(c *Config) *string { return &c.Game.Theme }),
		s("ruleset", "default scoring system of the table game", func(c *Config) *string { return &c.Game.Ruleset }),
		i("players", "default number of seats at the table game (2-4)", func(c *Config) *int { return &c.Game.Players }),
		b("music", "background music on by default", func(c *Config) *bool { return &c.Game.Music }),
		b("sound", "sound effects on by default", func(c *Config) *bool { return &c.Game.Sound }),
		b("intro", "play the opening film sequence", func(c *Config) *bool { return &c.Game.Intro }),
		b("demo", "start in demo mode", func(c *Config) *bool { return &c.Game.Demo }),
		d("attract-after", "start the demo after this idle time on the title screen (0 = never)", func(c *Config) *Duration { return &c.Game.AttractAfter }),
		s("exit-url", "where the Exit button goes when not running inside the arcade launcher", func(c *Config) *string { return &c.Game.ExitURL }),
		i("scores-keep", "entries per top list", func(c *Config) *int { return &c.Scores.Keep }),
		i("scores-per-minute", "score submissions per client and minute", func(c *Config) *int { return &c.Scores.PerMinute }),
		b("scores-read-only", "do not accept new scores", func(c *Config) *bool { return &c.Scores.ReadOnly }),
	}
}

// Options of Load.
type Options struct {
	Args   []string
	Env    func(string) (string, bool)
	Output io.Writer // usage output; nil = os.Stderr
}

// Result is what Load returns besides the configuration.
type Result struct {
	CheckOnly   bool // -check-config
	PrintConfig bool // -print-config
	Version     bool // -version
}

// Load builds the configuration from defaults, file, environment and flags.
func Load(opt Options) (*Config, Result, error) {
	var res Result
	if opt.Env == nil {
		opt.Env = os.LookupEnv
	}
	out := opt.Output
	if out == nil {
		out = os.Stderr
	}
	cfg := Default()
	all := specs()

	fs := flag.NewFlagSet("mastermahjong", flag.ContinueOnError)
	fs.SetOutput(out)
	configFile := fs.String("config", "", "JSON configuration file (env MM_CONFIG)")
	fs.BoolVar(&res.CheckOnly, "check-config", false, "validate the configuration and exit")
	fs.BoolVar(&res.PrintConfig, "print-config", false, "print the effective configuration as JSON and exit")
	fs.BoolVar(&res.Version, "version", false, "print the version and exit")
	// arcade launcher compatibility alias
	trustHeaders := fs.Bool("trust-proxy-headers", false, "trust X-Forwarded-For from loopback (same as -trusted-proxies 127.0.0.1/32,::1/128)")

	setByFlag := map[string]string{}
	for _, sp := range all {
		sp := sp
		if sp.isBool {
			fs.Func(sp.name, sp.usage+" (env "+sp.env+")", func(v string) error { setByFlag[sp.name] = v; return nil })
			// allow "-demo" without "=true"
			f := fs.Lookup(sp.name)
			f.Value = &boolFlag{name: sp.name, m: setByFlag}
		} else {
			fs.Func(sp.name, sp.usage+" (env "+sp.env+")", func(v string) error { setByFlag[sp.name] = v; return nil })
		}
	}
	fs.Usage = func() {
		fmt.Fprintf(out, "Master Mahjong server\n\nUsage: mastermahjong [flags]\n\nFlags:\n")
		fs.PrintDefaults()
	}
	if err := fs.Parse(opt.Args); err != nil {
		return nil, res, err
	}
	if fs.NArg() > 0 {
		return nil, res, fmt.Errorf("unexpected argument %q", fs.Arg(0))
	}

	// 2. file
	path := *configFile
	if path == "" {
		if v, ok := opt.Env("MM_CONFIG"); ok {
			path = v
		}
	}
	if path != "" {
		if err := loadFile(cfg, path); err != nil {
			return nil, res, err
		}
		cfg.ConfigFile = path
	}
	// 3. environment
	for _, sp := range all {
		if v, ok := opt.Env(sp.env); ok {
			if err := sp.set(cfg, v); err != nil {
				return nil, res, fmt.Errorf("%s: %w", sp.env, err)
			}
		}
	}
	// 4. flags
	for _, sp := range all {
		if v, ok := setByFlag[sp.name]; ok {
			if err := sp.set(cfg, v); err != nil {
				return nil, res, fmt.Errorf("-%s: %w", sp.name, err)
			}
		}
	}
	if *trustHeaders {
		cfg.TrustedProxies = appendUnique(cfg.TrustedProxies, "127.0.0.1/32", "::1/128")
	}
	if err := cfg.Validate(); err != nil {
		return nil, res, err
	}
	return cfg, res, nil
}

type boolFlag struct {
	name string
	m    map[string]string
}

func (b *boolFlag) String() string   { return "" }
func (b *boolFlag) IsBoolFlag() bool { return true }
func (b *boolFlag) Set(v string) error {
	b.m[b.name] = v
	return nil
}

func appendUnique(l []string, v ...string) []string {
	for _, x := range v {
		found := false
		for _, y := range l {
			if x == y {
				found = true
			}
		}
		if !found {
			l = append(l, x)
		}
	}
	return l
}

func loadFile(cfg *Config, path string) error {
	f, err := os.Open(path)
	if err != nil {
		return fmt.Errorf("config file: %w", err)
	}
	defer f.Close()
	dec := json.NewDecoder(io.LimitReader(f, 1<<20))
	dec.DisallowUnknownFields()
	if err := dec.Decode(cfg); err != nil {
		return fmt.Errorf("config file %s: %w", path, err)
	}
	return nil
}

func oneOf(field, v string, allowed []string) error {
	for _, a := range allowed {
		if v == a {
			return nil
		}
	}
	return fmt.Errorf("%s: %q is not one of %s", field, v, strings.Join(allowed, ", "))
}

// Validate checks the configuration and prepares derived values.
func (c *Config) Validate() error {
	var errs []error
	add := func(err error) {
		if err != nil {
			errs = append(errs, err)
		}
	}
	if c.Port < 1 || c.Port > 65535 {
		add(fmt.Errorf("port: %d out of range", c.Port))
	}
	if c.Listen != "" && net.ParseIP(c.Listen) == nil && !validHost(c.Listen) {
		add(fmt.Errorf("listen: %q is not an IP address or host name", c.Listen))
	}
	if c.DataDir == "" {
		add(errors.New("dataDir: must not be empty"))
	}
	add(oneOf("logLevel", c.LogLevel, []string{"debug", "info", "warn", "error"}))
	add(oneOf("logFormat", c.LogFormat, []string{"text", "json"}))
	c.trustedNets = nil
	for _, p := range c.TrustedProxies {
		pfx, err := netip.ParsePrefix(p)
		if err != nil {
			if a, err2 := netip.ParseAddr(p); err2 == nil {
				pfx = netip.PrefixFrom(a, a.BitLen())
			} else {
				add(fmt.Errorf("trustedProxies: %q is not a CIDR", p))
				continue
			}
		}
		c.trustedNets = append(c.trustedNets, pfx.Masked())
	}
	for _, o := range c.FrameAncestors {
		if strings.ContainsAny(o, " ;,'\"") {
			add(fmt.Errorf("frameAncestors: %q is not a valid origin", o))
		}
	}
	if (c.TLS.Cert == "") != (c.TLS.Key == "") {
		add(errors.New("tls: cert and key must be set together"))
	}
	if c.TLS.RedirectPort < 0 || c.TLS.RedirectPort > 65535 || (c.TLS.RedirectPort != 0 && c.TLS.RedirectPort == c.Port) {
		add(fmt.Errorf("tls.redirectPort: %d is invalid", c.TLS.RedirectPort))
	}
	if c.TLS.RedirectPort != 0 && c.TLS.Cert == "" {
		add(errors.New("tls.redirectPort needs tls.cert and tls.key"))
	}
	for _, d := range []struct {
		n string
		v Duration
	}{{"readTimeout", c.ReadTimeout}, {"writeTimeout", c.WriteTimeout}, {"idleTimeout", c.IdleTimeout}} {
		if d.v.Duration <= 0 || d.v.Duration > time.Hour {
			add(fmt.Errorf("%s: %s out of range", d.n, d.v))
		}
	}
	g := &c.Game
	add(oneOf("game.lang", g.Lang, Languages))
	add(oneOf("game.mode", g.Mode, Modes))
	add(oneOf("game.difficulty", g.Difficulty, Difficulties))
	add(oneOf("game.scene", g.Scene, Scenes))
	add(oneOf("game.view", g.View, Views))
	add(oneOf("game.tileset", g.Tileset, Tilesets))
	add(oneOf("game.theme", g.Theme, Themes))
	add(oneOf("game.ruleset", g.Ruleset, Rulesets))
	if !validID(g.Layout) {
		add(fmt.Errorf("game.layout: %q is not a valid layout id", g.Layout))
	}
	if g.Players < 2 || g.Players > 4 {
		add(fmt.Errorf("game.players: %d must be 2, 3 or 4", g.Players))
	}
	if g.AttractAfter.Duration < 0 {
		add(errors.New("game.attractAfter: must not be negative"))
	}
	if g.ExitURL != "" && !(strings.HasPrefix(g.ExitURL, "https://") || strings.HasPrefix(g.ExitURL, "http://") || strings.HasPrefix(g.ExitURL, "/")) {
		add(fmt.Errorf("game.exitURL: %q must be an http(s) URL or an absolute path", g.ExitURL))
	}
	if c.Scores.Keep < 1 || c.Scores.Keep > 100 {
		add(fmt.Errorf("scores.keep: %d must be 1..100", c.Scores.Keep))
	}
	if c.Scores.PerMinute < 1 || c.Scores.PerMinute > 600 {
		add(fmt.Errorf("scores.perMinute: %d must be 1..600", c.Scores.PerMinute))
	}
	if c.Sandbox.MaxOpenFiles < 0 {
		add(errors.New("sandbox.maxOpenFiles: must not be negative"))
	}
	return errors.Join(errs...)
}

func validID(s string) bool {
	if s == "" || len(s) > 32 {
		return false
	}
	for _, r := range s {
		if !(r >= 'a' && r <= 'z' || r >= '0' && r <= '9' || r == '-') {
			return false
		}
	}
	return true
}

func validHost(s string) bool {
	if len(s) > 253 {
		return false
	}
	for _, part := range strings.Split(s, ".") {
		if part == "" || len(part) > 63 {
			return false
		}
		for _, r := range part {
			if !(r >= 'a' && r <= 'z' || r >= 'A' && r <= 'Z' || r >= '0' && r <= '9' || r == '-') {
				return false
			}
		}
	}
	return true
}

// Addr is the host:port of the main listener.
func (c *Config) Addr() string { return net.JoinHostPort(c.Listen, strconv.Itoa(c.Port)) }

// TLSEnabled reports whether HTTPS is configured.
func (c *Config) TLSEnabled() bool { return c.TLS.Cert != "" && c.TLS.Key != "" }

// TrustedNets are the parsed TrustedProxies.
func (c *Config) TrustedNets() []netip.Prefix { return c.trustedNets }

// ScoresFile is the path of the persisted top 10 tables.
func (c *Config) ScoresFile() string { return filepath.Join(c.DataDir, "scores.json") }

// Describe lists every option with its flag, env var and current value.
func Describe(c *Config) [][4]string {
	var out [][4]string
	for _, sp := range specs() {
		out = append(out, [4]string{"-" + sp.name, sp.env, sp.get(c), sp.usage})
	}
	return out
}

// Fields returns the JSON keys of Config, used by tests to make sure every
// option is documented.
func Fields() []string {
	var out []string
	var walk func(t reflect.Type, prefix string)
	walk = func(t reflect.Type, prefix string) {
		for i := 0; i < t.NumField(); i++ {
			f := t.Field(i)
			tag := strings.Split(f.Tag.Get("json"), ",")[0]
			if tag == "" || tag == "-" {
				continue
			}
			if f.Type.Kind() == reflect.Struct && f.Type != reflect.TypeOf(Duration{}) {
				walk(f.Type, prefix+tag+".")
				continue
			}
			out = append(out, prefix+tag)
		}
	}
	walk(reflect.TypeOf(Config{}), "")
	return out
}
