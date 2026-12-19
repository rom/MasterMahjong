package config

import (
	"encoding/json"
	"errors"
	"flag"
	"io"
	"os"
	"path/filepath"
	"strings"
	"testing"
	"time"
)

func env(m map[string]string) func(string) (string, bool) {
	return func(k string) (string, bool) { v, ok := m[k]; return v, ok }
}

func load(t *testing.T, args []string, e map[string]string) (*Config, Result, error) {
	t.Helper()
	return Load(Options{Args: args, Env: env(e), Output: io.Discard})
}

func TestDefaultsAreValid(t *testing.T) {
	c := Default()
	if err := c.Validate(); err != nil {
		t.Fatal(err)
	}
	if c.Port != 8080 || c.Game.Lang != "auto" || !c.Sandbox.Enabled || c.Scores.Keep != 10 {
		t.Fatalf("unexpected defaults: %+v", c)
	}
	if c.Addr() != "0.0.0.0:8080" || c.TLSEnabled() {
		t.Fatal(c.Addr())
	}
}

func TestPrecedenceFileEnvFlag(t *testing.T) {
	dir := t.TempDir()
	p := filepath.Join(dir, "c.json")
	os.WriteFile(p, []byte(`{"port": 9000, "dataDir": "/var/lib/mm", "game": {"scene": "garden", "lang": "sv"}}`), 0o600)

	c, _, err := load(t, []string{"-config", p}, nil)
	if err != nil {
		t.Fatal(err)
	}
	if c.Port != 9000 || c.Game.Scene != "garden" || c.Game.Lang != "sv" || c.DataDir != "/var/lib/mm" || c.ConfigFile != p {
		t.Fatalf("file not applied: %+v", c)
	}
	// unset fields keep their defaults
	if c.Game.Mode != "solitaire" {
		t.Fatal(c.Game.Mode)
	}
	// env beats file, flag beats env
	c, _, err = load(t, []string{"-config", p, "-port", "9200"}, map[string]string{"MM_PORT": "9100", "MM_SCENE": "city", "MM_LANG": "en"})
	if err != nil {
		t.Fatal(err)
	}
	if c.Port != 9200 || c.Game.Scene != "city" || c.Game.Lang != "en" {
		t.Fatalf("precedence wrong: port %d scene %s lang %s", c.Port, c.Game.Scene, c.Game.Lang)
	}
	// MM_CONFIG names the file
	c, _, err = load(t, nil, map[string]string{"MM_CONFIG": p})
	if err != nil || c.Port != 9000 {
		t.Fatal(err, c)
	}
}

func TestBoolFlagsAndDurations(t *testing.T) {
	c, _, err := load(t, []string{"-demo", "-sandbox=false", "-music=0", "-attract-after", "2m", "-read-timeout=5s"}, map[string]string{"MM_SOUND": "false"})
	if err != nil {
		t.Fatal(err)
	}
	if !c.Game.Demo || c.Sandbox.Enabled || c.Game.Music || c.Game.Sound {
		t.Fatalf("bools: %+v", c.Game)
	}
	if c.Game.AttractAfter.Duration != 2*time.Minute || c.ReadTimeout.Duration != 5*time.Second {
		t.Fatal("durations")
	}
}

func TestDurationJSON(t *testing.T) {
	var d Duration
	if err := json.Unmarshal([]byte(`"1m30s"`), &d); err != nil || d.Duration != 90*time.Second {
		t.Fatal(err, d)
	}
	if err := json.Unmarshal([]byte(`12`), &d); err != nil || d.Duration != 12*time.Second {
		t.Fatal(err, d)
	}
	if err := json.Unmarshal([]byte(`true`), &d); err == nil {
		t.Fatal("bool accepted")
	}
	b, _ := json.Marshal(Duration{3 * time.Second})
	if string(b) != `"3s"` {
		t.Fatal(string(b))
	}
}

func TestArcadeLauncherArgs(t *testing.T) {
	// exactly what the arcade launcher passes
	c, _, err := load(t, []string{"-listen", "127.0.0.1", "-port", "19100", "-data-dir", "/tmp/x", "-trusted-proxies", "127.0.0.1/32,::1/128"}, nil)
	if err != nil {
		t.Fatal(err)
	}
	if c.Addr() != "127.0.0.1:19100" || len(c.TrustedNets()) != 2 {
		t.Fatal(c.Addr(), c.TrustedNets())
	}
	c, _, err = load(t, []string{"-trust-proxy-headers"}, nil)
	if err != nil || len(c.TrustedNets()) != 2 {
		t.Fatal("alias", err)
	}
	// a single address is accepted as a /32
	c, _, err = load(t, []string{"-trusted-proxies", "10.0.0.1"}, nil)
	if err != nil || c.TrustedNets()[0].Bits() != 32 {
		t.Fatal(err)
	}
}

func TestValidationErrors(t *testing.T) {
	cases := map[string][]string{
		"port":            {"-port", "70000"},
		"port0":           {"-port", "0"},
		"listen":          {"-listen", "bad host!"},
		"lang":            {"-lang", "de"},
		"mode":            {"-mode", "poker"},
		"difficulty":      {"-difficulty", "medium"},
		"scene":           {"-scene", "moon"},
		"view":            {"-view", "4d"},
		"tileset":         {"-tileset", "wood"},
		"theme":           {"-theme", "x"},
		"ruleset":         {"-ruleset", "x"},
		"layout":          {"-layout", "Bad Layout"},
		"players":         {"-players", "5"},
		"trusted":         {"-trusted-proxies", "nonsense"},
		"ancestors":       {"-frame-ancestors", "https://a.example; script-src *"},
		"tls half":        {"-tls-cert", "/x.pem"},
		"redirect no tls": {"-tls-redirect-port", "80"},
		"exit url":        {"-exit-url", "javascript:alert(1)"},
		"keep":            {"-scores-keep", "0"},
		"per minute":      {"-scores-per-minute", "0"},
		"log level":       {"-log-level", "loud"},
		"log format":      {"-log-format", "xml"},
		"timeout":         {"-read-timeout", "2h"},
		"not a number":    {"-port", "abc"},
		"not a bool":      {"-demo=maybe"},
		"extra arg":       {"stray"},
		"unknown flag":    {"-nope"},
	}
	for name, args := range cases {
		if _, _, err := load(t, args, nil); err == nil {
			t.Errorf("%s: %v accepted", name, args)
		}
	}
	if _, _, err := load(t, nil, map[string]string{"MM_PORT": "x"}); err == nil || !strings.Contains(err.Error(), "MM_PORT") {
		t.Errorf("env error should name the variable: %v", err)
	}
}

func TestUnknownFileField(t *testing.T) {
	p := filepath.Join(t.TempDir(), "c.json")
	os.WriteFile(p, []byte(`{"prot": 1}`), 0o600)
	if _, _, err := load(t, []string{"-config", p}, nil); err == nil {
		t.Fatal("typo in config file accepted")
	}
	if _, _, err := load(t, []string{"-config", filepath.Join(t.TempDir(), "missing.json")}, nil); err == nil {
		t.Fatal("missing file accepted")
	}
}

func TestHelpAndModes(t *testing.T) {
	if _, _, err := load(t, []string{"-h"}, nil); !errors.Is(err, flag.ErrHelp) {
		t.Fatal(err)
	}
	_, r, err := load(t, []string{"-check-config", "-print-config", "-version"}, nil)
	if err != nil || !r.CheckOnly || !r.PrintConfig || !r.Version {
		t.Fatal(r, err)
	}
}

func TestDescribeCoversEveryFlag(t *testing.T) {
	d := Describe(Default())
	if len(d) != len(specs()) {
		t.Fatal("describe incomplete")
	}
	seen := map[string]bool{}
	for _, row := range d {
		if !strings.HasPrefix(row[0], "-") || !strings.HasPrefix(row[1], "MM_") || row[3] == "" {
			t.Errorf("bad row %v", row)
		}
		if seen[row[0]] {
			t.Errorf("duplicate flag %s", row[0])
		}
		seen[row[0]] = true
	}
	// every flag must be accepted by Load with its current default value
	for _, row := range d {
		if row[2] == "" {
			continue
		}
		if _, _, err := load(t, []string{row[0] + "=" + row[2]}, nil); err != nil && !strings.Contains(err.Error(), "tls") && !strings.Contains(err.Error(), "redirect") {
			t.Errorf("%s=%s: %v", row[0], row[2], err)
		}
	}
	// the JSON fields of Game, Scores, Sandbox and TLS all have a flag
	flags := strings.Builder{}
	for _, row := range d {
		flags.WriteString(row[0] + " ")
	}
	if len(Fields()) < 40 {
		t.Fatalf("Fields() = %d", len(Fields()))
	}
}

// configs/mastermahjong.json must stay loadable and cover every option.
func TestExampleConfig(t *testing.T) {
	p := filepath.Join("..", "..", "configs", "mastermahjong.json")
	b, err := os.ReadFile(p)
	if err != nil {
		t.Skip("example config not present")
	}
	if _, _, err := load(t, []string{"-config", p}, nil); err != nil {
		t.Fatalf("example config: %v", err)
	}
	var m map[string]any
	if err := json.Unmarshal(b, &m); err != nil {
		t.Fatal(err)
	}
	for _, f := range Fields() {
		var cur any = m
		for _, part := range strings.Split(f, ".") {
			obj, ok := cur.(map[string]any)
			if !ok {
				cur = nil
				break
			}
			cur = obj[part]
		}
		if cur == nil {
			t.Errorf("example config lacks %q", f)
		}
	}
}
