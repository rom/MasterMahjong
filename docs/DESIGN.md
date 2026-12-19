# Master Mahjong: design and architecture

Master Mahjong is one Go program that serves a browser game. The Go side is
small and boring on purpose: it serves files, keeps the top 10 lists and
locks itself down. Everything you see and hear is made in the browser, at
run time, from code: tile faces, scenes, characters, films and music. There
are no bitmaps or audio files to download apart from a few font subsets.

```
 browser                                         server (one static binary)
┌──────────────────────────────────────────┐    ┌─────────────────────────────┐
│ index.html  ─ ES modules, no build step  │    │ cmd/mastermahjong           │
│                                          │    │   config ▸ listeners ▸      │
│  main.js (app) ─┬─ ui/ screens, hud,     │    │   sandbox ▸ http.Server     │
│                 │       input (keys/pad) │◀──▶│ internal/server             │
│                 ├─ solitaire/ engine,    │HTTP│   static files (embedded,   │
│                 │       modes, layouts   │    │   gzip, ETag), /healthz,    │
│                 ├─ table/ four-wind game │    │   /api/config, /api/scores  │
│                 ├─ render/ 2D canvas,    │    │ internal/scores  (JSON file)│
│                 │       3D three.js      │    │ internal/config             │
│                 ├─ scenes/ backgrounds   │    │ internal/sandbox (Landlock, │
│                 ├─ characters/, cinema/  │    │   seccomp, caps, rlimits)   │
│                 ├─ audio/ synth + score  │    └─────────────────────────────┘
│                 └─ core/ settings, i18n, │
│                         bus, rng, api    │
└──────────────────────────────────────────┘
```

## Goals and the choices they led to

| Goal | Choice |
|------|--------|
| One file to install, easy to harden | Go, standard library only (plus `x/sys`), client embedded with `go:embed`. |
| Runs in any browser, nothing to build | Plain ES modules; the only library is a vendored, minified three.js. |
| Sharp graphics from a phone to a 4K TV | Tile faces, characters and scenes are drawn as vectors or on canvases sized to the device pixel ratio; nothing is upscaled. |
| Small download | Procedural art and music; CJK fonts cut down to the ~180 glyphs used. |
| Strict Content Security Policy | No inline scripts, no `eval`, no third-party hosts; styles are the one `unsafe-inline` allowance. |
| Works in the arcade launcher and alone | Launcher flags and endpoints, a bridge for exit, and graceful fallbacks when there is no server. |

## Server

`cmd/mastermahjong/main.go` wires the pieces together:

1. **Config** (`internal/config`): defaults, then a JSON file (`-config` or
   `MM_CONFIG`), then `MM_*` environment variables, then flags. Every field has
   one definition that drives the flag, the variable, `-print-config` and
   validation (`-check-config`).
2. **Listeners** are opened first (HTTP, optional HTTPS, optional HTTP→HTTPS
   redirect that also serves ACME challenges).
3. **Sandbox** (`internal/sandbox`) is applied after the sockets are bound and
   files are open: resource limits, `PR_SET_NO_NEW_PRIVS`, Landlock (read-only
   client, certificates and ACME directories; read-write data directory),
   dropping every capability, and a seccomp allow-list. See
   [SECURITY.md](SECURITY.md).
4. **HTTP server** (`internal/server`) with timeouts, TLS 1.2+, security
   headers on every response, certificates reloaded on `SIGHUP`, graceful
   shutdown on `SIGTERM`.

Routes:

| Route | Purpose |
|-------|---------|
| `GET /healthz` | Liveness for systemd, Docker and the arcade launcher. |
| `GET /api/config` | Version and the operator's game defaults (language, mode, scene…). |
| `GET /api/scores?mode=&difficulty=&limit=` | Top lists; `difficulty=all` merges them (launcher format). |
| `GET /api/scores/qualifies?…&score=` | Would this score enter the list? |
| `POST /api/scores` | Add a score. Same-origin only, JSON only, rate limited, names cleaned, implausible scores refused. |
| everything else | The client, compressed once and cached with ETags. |

The top lists (`internal/scores`) live in one JSON file in the data directory,
written atomically (temporary file, `fsync`, rename).

## Client

### Start-up (`main.js`)
`boot()` fetches `/api/config`, merges the operator's defaults under the
player's saved settings, sets the language, loads optional modules (scenes,
characters, cinema, audio) with guarded dynamic imports so that a failure in
one never stops the game, loads the fonts and then shows the opening film or
the title screen. `?demo=1`, `?play=<mode>` and `?intro=0` change the start.

The page is a stack of layers:

| Layer | Content |
|-------|---------|
| `#bg` | The animated scene (canvas 2D). |
| `#stage` | The board: a 2D canvas or a three.js WebGL canvas. |
| `#fx` | Particles and score pop-ups. |
| `#hud` | Score, time, tiles, buttons. |
| `#screens` | Menus and dialogs (a stack; Esc pops). |
| `#cinema` | Films, above everything. |

Modules talk through a small event bus (`core/bus.js`) and through the `app`
object; game controllers report back with `onEvent` and `onEnd` callbacks.

### Tiles (`core/tiles.js`, `tiles/`)
A set has 144 tiles: three suits (dots, bamboo, characters) 1–9, four winds,
three dragons, four flowers and four seasons. Kinds are short ids (`b5`,
`wE`, `rR`, `f2`…). `tiles/faces.js` paints each face on a canvas: dot
rosettes, bamboo sticks and the bird, brush-written numerals, winds and
dragons, and small illustrations for flowers and seasons, with optional
corner indices. Eight tile sets change colours, inks, body layers and backs.
Faces are cached per set and size and drawn at the real pixel size.

### Solitaire engine (`solitaire/`)
* `layouts.js`: 29 layouts written as small generators (rows, pyramids,
  shapes) in half-tile units, then normalised: every tile is supported,
  nothing overlaps and the count is a multiple of the group size (2 or 3).
* `engine.js`:
  * `StackBoard` for stacked layouts: free-tile rules, matching,
    undo/redo (shuffles included), hints, "no moves left" detection.
    **Solvable deals** are made backwards: a random legal removal order is
    found first, then the tiles are dealt into that order in pairs, so the
    deal can always be cleared. Insane and super hard deal at random.
  * `ConnectBoard` for Connect and Gravity: a grid with an empty border and
    a breadth-first search for paths with at most two turns; gravity drops
    columns after each match.
* `modes.js`: each mode is a set of flags (timed, scored, memory, race…);
  each difficulty is a row of numbers (hints, shuffles, undo, time per tile,
  grid size, score multiplier…).
* `game.js`: the controller that joins board, view, mode, timer, scoring,
  sound and the demo autoplayer.

Tests: `node --test web/js/solitaire/test/*.test.mjs`.

### Mahjong table (`table/`)
* `engine.js`, `hand.js`: wall, dead wall, dealing, the turn and claim
  cycle, hand decomposition into sets and pairs, waits, and special hands.
* `rules/`: one module per scoring system (Hong Kong, riichi, Chinese
  official, classic, chicken) with the same interface: which hands win,
  what they are worth and how payments are settled.
* `ai.js`: computer players. They count useful tiles (shanten), decide which
  claims to make, read discards for safety, and get stronger and faster with
  difficulty. Each character has a style (fast, defensive, greedy…).
* `view2d.js`, `view3d.js`, `layout.js`, `ui.js`: the table drawn from
  above (2D) or in perspective (3D), with racks, discards, claim buttons and
  the score sheet.
* `sim.js` plays whole games without graphics; the tests use it.

### Rendering (`render/`)
* **2D** (`board2d.js`): one canvas. Tiles are pre-rendered sprites with a
  body, edge and shadow; a slight offset per level gives depth. Positions
  are eased each frame, and removals, connect paths, shuffles, hints and
  victory bursts are animated.
* **3D** (`board3d.js`, `tile3d.js`): three.js. Each tile is an extruded
  rounded body in two layers with the face as a textured plane, lit by a key
  light with shadows, a fill and a rim. The board sits on a felt table with a
  wooden frame sized to the layout. The camera is fitted numerically: the
  board's corners are projected and the distance is solved so that it fills
  the space left by the HUD, whatever the screen shape (in portrait the board
  is turned a quarter if that makes it larger). Picking uses ray casting.
* Quality (low / medium / high / auto) changes pixel ratio, shadows and
  particle counts.

### Scenes (`scenes/`)
Five painted, animated backgrounds drawn with canvas 2D in layers (far, mid,
near, weather and light): the club, the night market, the scholar's room,
the moon garden and the neon city. Each is built for the current size and
pixel ratio, draws static layers once to off-screen canvases and animates
only the moving parts (lanterns, rain, steam, petals, crowds, signs). Each
exports a palette that the HUD and table use.

### Characters and films (`characters/`, `cinema/`)
The cast (Master Long, Mei, Bao, Zhou, Kenta, Fong) is original. Each is an
SVG rig: separate head, eyes, brows, mouth shapes, arms, hands and props,
moved by one shared animation ticker. A character has ten expressions, ten
gestures, blinking, glances, breathing and lip-sync with a speech bubble.
Being vector art, they stay crisp at any size.

Films (`cinema/index.js`) are short scripted sequences on a time line:
camera moves over a scene, characters acting and speaking, titles and
subtitles, letterboxing and particles (`fx.js`: petals, flying tiles, sparks,
fireworks, lanterns, dust). There is an opening film, victory and defeat
films, a chapter film for each scene, and a demo film. Any input skips.

### Audio (`audio/`)
Everything is synthesised with Web Audio. `instruments.js` models plucked
strings (guzheng, pipa), flute, bells, woodblocks, drums and pads;
`composer.js` writes music from a seed with pentatonic modes per scene and a
variation per level; `engine.js` schedules it ahead of time and handles
volumes, ducking under speech and pausing when the page is hidden; `sfx.js`
makes tile clicks, matches, combos, shuffles and fanfares. Audio starts on
the first user gesture as browsers require.

### Settings, input and language (`core/`, `ui/`)
* `settings.js` keeps everything in `localStorage` with defaults from the
  server, and emits changes on the bus.
* `ui/input.js` maps keys (rebindable) and game pads to actions; menus use
  spatial navigation so everything works without a mouse.
* `core/i18n.js` has `t(key, vars)`, plurals and number and date formats;
  catalogs live in `js/i18n/` per area, in English and Swedish. A test checks
  that both languages have the same keys and placeholders:
  `node --test web/js/i18n/test/*.test.mjs`. Adding a language means adding
  it to `LANGUAGES` and giving each catalog a new block.
* Themes are CSS custom properties on `html[data-theme]`.

### Responsive layout
CSS uses `clamp()` and viewport units, so the interface scales from 360 px
phones to 3840 px televisions; the HUD folds into a bottom bar on narrow
screens and tells the renderers how much room is left (`insets`). Touch
targets are at least 44 px. Reduced motion is honoured.

## Arcade launcher integration

The launcher starts games with `-listen`, `-port`, `-data-dir` and
`-trusted-proxies`, checks `/healthz`, reads
`/api/scores?difficulty=all`, and shows the game in a frame. The game:

* notices that it is framed (`core/arcade.js`), hides its own Exit and
  full-screen buttons where the launcher provides them, and skips the
  opening film;
* exits by posting `{source: 'arcade-bridge', type: 'exit'}` to the
  launcher's origin; holding Esc does the same through the launcher's
  bridge;
* allows framing only by the origins in `-frame-ancestors`.

Standalone, Exit goes to `-exit-url` (or a `?return=` link) and is hidden
when there is nowhere to go.

## Repository map

```
cmd/mastermahjong/   main program
internal/            config, server, scores, sandbox, version
web/                 the client (embedded): index.html, css/, js/, fonts/, vendor/
configs/             example configuration
deploy/              systemd units, SELinux policy, AppArmor profile
scripts/             install, certificates, screenshots
tools/               font subsetting, screenshot automation
docs/                this documentation and the README pictures
```
