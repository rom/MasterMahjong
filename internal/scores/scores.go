// Package scores keeps the top 10 tables of Master Mahjong.
//
// There is one table per game mode and difficulty ("solitaire/normal",
// "table/insane", ...). Every table keeps the best Keep entries. The tables
// are saved to a JSON file by atomic rename after every change, so a crash
// never leaves a half written file.
package scores

import (
	"encoding/json"
	"errors"
	"fmt"
	"os"
	"path/filepath"
	"sort"
	"strings"
	"sync"
	"time"
	"unicode"
)

// Entry is one line of a top list.
type Entry struct {
	Name       string    `json:"name"`
	Score      int       `json:"score"`
	Mode       string    `json:"mode"`
	Difficulty string    `json:"difficulty"`
	Layout     string    `json:"layout,omitempty"`
	Ruleset    string    `json:"ruleset,omitempty"`
	Seconds    int       `json:"seconds"`
	Players    int       `json:"players,omitempty"`
	Date       time.Time `json:"date"`
}

// Submission is what a client sends after a finished game.
type Submission struct {
	Name       string `json:"name"`
	Score      int    `json:"score"`
	Mode       string `json:"mode"`
	Difficulty string `json:"difficulty"`
	Layout     string `json:"layout"`
	Ruleset    string `json:"ruleset"`
	Seconds    int    `json:"seconds"`
	Players    int    `json:"players"`
	// Tiles is the number of tiles of the board (solitaire style modes);
	// it bounds the plausible score.
	Tiles int `json:"tiles"`
}

// Rules says which modes and difficulties exist.
type Rules struct {
	Modes        []string
	Difficulties []string
}

// Store holds all tables.
type Store struct {
	mu     sync.Mutex
	path   string
	keep   int
	rules  Rules
	tables map[string][]Entry
	now    func() time.Time
}

// ErrInvalid is returned for implausible or malformed submissions.
var ErrInvalid = errors.New("invalid score")

// Open loads the tables from path (a missing file is an empty store).
func Open(path string, keep int, rules Rules) (*Store, error) {
	s := &Store{path: path, keep: keep, rules: rules, tables: map[string][]Entry{}, now: time.Now}
	b, err := os.ReadFile(path)
	switch {
	case errors.Is(err, os.ErrNotExist):
		return s, nil
	case err != nil:
		return nil, err
	}
	var file struct {
		Version int                `json:"version"`
		Tables  map[string][]Entry `json:"tables"`
	}
	if err := json.Unmarshal(b, &file); err != nil {
		// keep the broken file for inspection and start over
		_ = os.Rename(path, path+".broken-"+time.Now().Format("20060102-150405"))
		return s, nil
	}
	for k, v := range file.Tables {
		if len(v) > keep {
			v = v[:keep]
		}
		s.tables[k] = v
	}
	return s, nil
}

func key(mode, difficulty string) string { return mode + "/" + difficulty }

func contains(l []string, v string) bool {
	for _, x := range l {
		if x == v {
			return true
		}
	}
	return false
}

// CleanName trims and filters a player name: letters, digits, spaces and
// a few punctuation marks, 1..16 runes. Control and format characters
// (bidi overrides, zero width) are removed.
func CleanName(n string) string {
	var b strings.Builder
	count := 0
	space := false
	for _, r := range strings.TrimSpace(n) {
		if count >= 16 {
			break
		}
		switch {
		case unicode.IsSpace(r):
			if !space && b.Len() > 0 {
				b.WriteRune(' ')
				count++
			}
			space = true
			continue
		case unicode.IsLetter(r) || unicode.IsDigit(r) || strings.ContainsRune("-_.!'", r):
			b.WriteRune(r)
			count++
		default:
			continue
		}
		space = false
	}
	return strings.TrimSpace(b.String())
}

// maxScore bounds what a mode can plausibly score. The client computes
// scores; this only rejects nonsense, it is not an anti-cheat system.
func maxScore(sub Submission) int {
	switch sub.Mode {
	case "table":
		return 5_000_000
	default:
		tiles := sub.Tiles
		if tiles <= 0 || tiles > 400 {
			tiles = 400
		}
		// per pair: base 100, combo x8, difficulty x6, plus time bonus
		return tiles/2*100*8*6 + 2_000_000
	}
}

// Validate cleans a submission and checks that it is plausible.
func (s *Store) Validate(sub *Submission) error {
	sub.Name = CleanName(sub.Name)
	if sub.Name == "" {
		return fmt.Errorf("%w: name is empty", ErrInvalid)
	}
	if !contains(s.rules.Modes, sub.Mode) {
		return fmt.Errorf("%w: unknown mode", ErrInvalid)
	}
	if !contains(s.rules.Difficulties, sub.Difficulty) {
		return fmt.Errorf("%w: unknown difficulty", ErrInvalid)
	}
	if sub.Score <= 0 || sub.Score > maxScore(*sub) {
		return fmt.Errorf("%w: score out of range", ErrInvalid)
	}
	if sub.Seconds < 1 || sub.Seconds > 24*3600 {
		return fmt.Errorf("%w: time out of range", ErrInvalid)
	}
	if sub.Players < 0 || sub.Players > 4 {
		return fmt.Errorf("%w: players out of range", ErrInvalid)
	}
	if len(sub.Layout) > 32 || len(sub.Ruleset) > 32 {
		return fmt.Errorf("%w: layout or ruleset too long", ErrInvalid)
	}
	clean := func(v string) string {
		return strings.Map(func(r rune) rune {
			if r >= 'a' && r <= 'z' || r >= '0' && r <= '9' || r == '-' {
				return r
			}
			return -1
		}, strings.ToLower(v))
	}
	sub.Layout, sub.Ruleset = clean(sub.Layout), clean(sub.Ruleset)
	return nil
}

// Add validates and inserts a submission. It returns the 1-based rank in
// its table, or 0 when the score did not make the list.
func (s *Store) Add(sub Submission) (int, []Entry, error) {
	if err := s.Validate(&sub); err != nil {
		return 0, nil, err
	}
	e := Entry{
		Name: sub.Name, Score: sub.Score, Mode: sub.Mode, Difficulty: sub.Difficulty,
		Layout: sub.Layout, Ruleset: sub.Ruleset, Seconds: sub.Seconds, Players: sub.Players,
		Date: s.now().UTC().Truncate(time.Second),
	}
	s.mu.Lock()
	defer s.mu.Unlock()
	k := key(sub.Mode, sub.Difficulty)
	t := append(s.tables[k], e)
	sortEntries(t)
	rank := 0
	for i := range t {
		if t[i] == e {
			rank = i + 1
			break
		}
	}
	if len(t) > s.keep {
		t = t[:s.keep]
	}
	if rank > s.keep {
		rank = 0
	}
	s.tables[k] = t
	if rank > 0 {
		if err := s.saveLocked(); err != nil {
			return rank, cloneEntries(t), err
		}
	}
	return rank, cloneEntries(t), nil
}

// Qualifies reports whether a score would enter its table.
func (s *Store) Qualifies(mode, difficulty string, score int) bool {
	s.mu.Lock()
	defer s.mu.Unlock()
	t := s.tables[key(mode, difficulty)]
	return score > 0 && (len(t) < s.keep || score > t[len(t)-1].Score)
}

func sortEntries(t []Entry) {
	sort.SliceStable(t, func(i, j int) bool {
		if t[i].Score != t[j].Score {
			return t[i].Score > t[j].Score
		}
		if t[i].Seconds != t[j].Seconds {
			return t[i].Seconds < t[j].Seconds
		}
		return t[i].Date.Before(t[j].Date)
	})
}

func cloneEntries(t []Entry) []Entry { return append([]Entry(nil), t...) }

// Table returns one table.
func (s *Store) Table(mode, difficulty string) []Entry {
	s.mu.Lock()
	defer s.mu.Unlock()
	return cloneEntries(s.tables[key(mode, difficulty)])
}

// Filter returns the entries of all tables matching mode and difficulty
// ("" or "all" match everything), best first, at most limit (0 = no limit).
func (s *Store) Filter(mode, difficulty string, limit int) []Entry {
	s.mu.Lock()
	var out []Entry
	for _, t := range s.tables {
		for _, e := range t {
			if (mode == "" || mode == "all" || e.Mode == mode) && (difficulty == "" || difficulty == "all" || e.Difficulty == difficulty) {
				out = append(out, e)
			}
		}
	}
	s.mu.Unlock()
	sortEntries(out)
	if limit > 0 && len(out) > limit {
		out = out[:limit]
	}
	return out
}

func (s *Store) saveLocked() error {
	file := struct {
		Version int                `json:"version"`
		Tables  map[string][]Entry `json:"tables"`
	}{1, s.tables}
	b, err := json.MarshalIndent(file, "", " ")
	if err != nil {
		return err
	}
	dir := filepath.Dir(s.path)
	if err := os.MkdirAll(dir, 0o700); err != nil {
		return err
	}
	tmp, err := os.CreateTemp(dir, ".scores-*.json")
	if err != nil {
		return err
	}
	if _, err := tmp.Write(b); err != nil {
		tmp.Close()
		os.Remove(tmp.Name())
		return err
	}
	if err := tmp.Sync(); err != nil {
		tmp.Close()
		os.Remove(tmp.Name())
		return err
	}
	if err := tmp.Close(); err != nil {
		os.Remove(tmp.Name())
		return err
	}
	if err := os.Chmod(tmp.Name(), 0o600); err != nil {
		os.Remove(tmp.Name())
		return err
	}
	return os.Rename(tmp.Name(), s.path)
}
