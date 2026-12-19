package scores

import (
	"errors"
	"os"
	"path/filepath"
	"testing"
	"time"
)

var rules = Rules{Modes: []string{"solitaire", "table"}, Difficulties: []string{"easy", "normal", "insane"}}

func open(t *testing.T, keep int) (*Store, string) {
	t.Helper()
	p := filepath.Join(t.TempDir(), "sub", "scores.json")
	s, err := Open(p, keep, rules)
	if err != nil {
		t.Fatal(err)
	}
	return s, p
}

func sub(name string, score, secs int) Submission {
	return Submission{Name: name, Score: score, Mode: "solitaire", Difficulty: "normal", Layout: "turtle", Seconds: secs, Tiles: 144}
}

func TestOrderingAndKeep(t *testing.T) {
	s, _ := open(t, 3)
	for i, sc := range []int{500, 900, 700} {
		rank, _, err := s.Add(sub("p", sc, 100+i))
		if err != nil || rank == 0 {
			t.Fatal(rank, err)
		}
	}
	// ties are broken by time: faster first
	rank, tbl, err := s.Add(sub("fast", 700, 50))
	if err != nil || rank != 2 {
		t.Fatalf("rank %d err %v", rank, err)
	}
	if len(tbl) != 3 || tbl[0].Score != 900 || tbl[1].Name != "fast" || tbl[2].Score != 700 {
		t.Fatalf("table %+v", tbl)
	}
	// too low for a full table
	rank, _, err = s.Add(sub("low", 100, 10))
	if err != nil || rank != 0 {
		t.Fatal(rank, err)
	}
	if s.Qualifies("solitaire", "normal", 100) || !s.Qualifies("solitaire", "normal", 10000) || !s.Qualifies("solitaire", "easy", 1) {
		t.Fatal("qualifies")
	}
	if s.Qualifies("solitaire", "easy", 0) {
		t.Fatal("zero qualifies")
	}
}

func TestPersistenceRoundTrip(t *testing.T) {
	s, p := open(t, 10)
	s.now = func() time.Time { return time.Date(2026, 1, 2, 3, 4, 5, 6, time.UTC) }
	if _, _, err := s.Add(sub("Ada", 1234, 99)); err != nil {
		t.Fatal(err)
	}
	if _, _, err := s.Add(Submission{Name: "Bo", Score: 800, Mode: "table", Difficulty: "insane", Ruleset: "riichi", Players: 4, Seconds: 600}); err != nil {
		t.Fatal(err)
	}
	st, err := os.Stat(p)
	if err != nil || st.Mode().Perm() != 0o600 {
		t.Fatalf("file mode %v %v", st, err)
	}
	// no temp files left behind
	entries, _ := os.ReadDir(filepath.Dir(p))
	if len(entries) != 1 {
		t.Fatalf("leftover files: %v", entries)
	}
	s2, err := Open(p, 10, rules)
	if err != nil {
		t.Fatal(err)
	}
	got := s2.Table("solitaire", "normal")
	if len(got) != 1 || got[0].Name != "Ada" || got[0].Layout != "turtle" || !got[0].Date.Equal(time.Date(2026, 1, 2, 3, 4, 5, 0, time.UTC)) {
		t.Fatalf("%+v", got)
	}
	all := s2.Filter("all", "all", 0)
	if len(all) != 2 || all[0].Name != "Ada" {
		t.Fatalf("%+v", all)
	}
	if f := s2.Filter("", "insane", 0); len(f) != 1 || f[0].Ruleset != "riichi" {
		t.Fatalf("%+v", f)
	}
	if f := s2.Filter("all", "all", 1); len(f) != 1 {
		t.Fatal("limit")
	}
	// a smaller keep truncates on load
	s3, _ := Open(p, 1, rules)
	if len(s3.Filter("all", "all", 0)) != 2 {
		t.Fatal("tables are per mode/difficulty")
	}
}

func TestBrokenFileIsSetAside(t *testing.T) {
	p := filepath.Join(t.TempDir(), "scores.json")
	os.WriteFile(p, []byte("{not json"), 0o600)
	s, err := Open(p, 10, rules)
	if err != nil || len(s.Filter("", "", 0)) != 0 {
		t.Fatal(err)
	}
	m, _ := filepath.Glob(p + ".broken-*")
	if len(m) != 1 {
		t.Fatal("broken file not kept")
	}
}

func TestCleanName(t *testing.T) {
	cases := map[string]string{
		"  Ada  ":                    "Ada",
		"Ada\u202eLovelace":          "AdaLovelace", // bidi override
		"zero\u200bwidth":            "zerowidth",
		"a   b\tc":                   "a b c",
		"<script>x</script>":         "scriptxscript",
		"Åsa Öberg":                  "Åsa Öberg",
		"abcdefghijklmnopqrstuvwxyz": "abcdefghijklmnop",
		"\x00\x01":                   "",
		"李小龍":                        "李小龍",
		"O'Neil-Smith_2.0!":          "O'Neil-Smith_2.0",
	}
	for in, want := range cases {
		if got := CleanName(in); got != want {
			t.Errorf("CleanName(%q) = %q, want %q", in, got, want)
		}
	}
}

func TestRejects(t *testing.T) {
	s, _ := open(t, 10)
	bad := []Submission{
		{Name: "", Score: 10, Mode: "solitaire", Difficulty: "normal", Seconds: 10},
		{Name: "\u200b", Score: 10, Mode: "solitaire", Difficulty: "normal", Seconds: 10},
		{Name: "x", Score: 10, Mode: "poker", Difficulty: "normal", Seconds: 10},
		{Name: "x", Score: 10, Mode: "solitaire", Difficulty: "medium", Seconds: 10},
		{Name: "x", Score: 0, Mode: "solitaire", Difficulty: "normal", Seconds: 10},
		{Name: "x", Score: -5, Mode: "solitaire", Difficulty: "normal", Seconds: 10},
		{Name: "x", Score: 1 << 30, Mode: "solitaire", Difficulty: "normal", Seconds: 10, Tiles: 144},
		{Name: "x", Score: 6_000_000, Mode: "table", Difficulty: "normal", Seconds: 10},
		{Name: "x", Score: 10, Mode: "solitaire", Difficulty: "normal", Seconds: 0},
		{Name: "x", Score: 10, Mode: "solitaire", Difficulty: "normal", Seconds: 90000},
		{Name: "x", Score: 10, Mode: "solitaire", Difficulty: "normal", Seconds: 10, Players: 7},
		{Name: "x", Score: 10, Mode: "solitaire", Difficulty: "normal", Seconds: 10, Layout: "aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa"},
	}
	for i, b := range bad {
		if _, _, err := s.Add(b); !errors.Is(err, ErrInvalid) {
			t.Errorf("case %d accepted: %v", i, err)
		}
	}
	// layout and ruleset are normalised
	_, tbl, err := s.Add(Submission{Name: "x", Score: 10, Mode: "solitaire", Difficulty: "normal", Seconds: 10, Layout: "Turtle<b>", Ruleset: "HK!"})
	if err != nil || tbl[0].Layout != "turtleb" || tbl[0].Ruleset != "hk" {
		t.Fatalf("%+v %v", tbl, err)
	}
}
