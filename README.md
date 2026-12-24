# Master Mahjong

**麻將大師** — Mahjong solitaire in its many forms, and the real four-player
table game, with hand-drawn tiles, animated scenes, a cast of characters,
short films and music. It is one Go program that runs in any web browser,
from a phone to a 4K television, in 2D or 3D, in English or Swedish.

![Title screen](docs/images/title.jpg)

| | |
|---|---|
| ![Solitaire in 3D at the club](docs/images/solitaire-3d.jpg) | ![Solitaire in 2D in the garden, jade tiles](docs/images/solitaire-2d.jpg) |
| ![The night market](docs/images/market-3d.jpg) | ![The neon city at night](docs/images/city-night.jpg) |
| ![Connect mode](docs/images/connect.jpg) | ![The four-player table](docs/images/table.jpg) |
| ![Choosing a game](docs/images/setup.jpg) | ![Settings in Swedish](docs/images/settings-sv.jpg) |
| ![The characters](docs/images/characters.jpg) | ![The opening film](docs/images/film.jpg) |

<img src="docs/images/phone.jpg" alt="On a phone" width="260">

## What is in it

* **Ten ways to play**: classic solitaire, time attack, connect (Shisen-style
  paths), gravity, triples, memory, zen, a daily challenge, a hot-seat race
  for 2–4 players, and the **Mahjong table** for 2–4 seats against computer
  opponents.
* **Five scoring systems** at the table: Hong Kong, Japanese riichi, Chinese
  official, classic Western and simple "chicken".
* **29 layouts**: turtle, dragon, fortress, pyramid, bridge, cat, crab,
  butterfly, spider, castle and many more, dealt so that they can always be
  solved (except on the hardest levels).
* **Six difficulty levels**: super easy, easy, normal, hard, super hard and
  insane.
* **2D and 3D** views, switchable at any time; the 3D camera can be turned and
  zoomed.
* **Five animated scenes**: a club, an Asian night market, a scholar's room,
  a moon garden and a city at night, each with its own music, which changes
  with every level.
* **Characters and films**: an original cast with expressions, gestures and
  speech, in an opening film, chapter films and victory and defeat scenes.
* **Eight tile sets** and **seven colour themes**, all drawn in code, sharp at
  any size.
* **Top 10 lists** per mode and difficulty.
* **Demo mode** that plays every mode, scene and view by itself.
* **Settings** for language, keys (all rebindable), colours, sound, animation
  speed, reduced motion and more. Mouse, touch, keyboard and game pads.
* **English and Swedish**, switched with the flags in the top right corner, with room for more languages.
* **Hardened for Linux**: Landlock, seccomp, no capabilities, systemd
  sandboxing, SELinux and AppArmor policies, HTTPS with self-signed or
  Let's Encrypt certificates.
* **Arcade launcher ready**: starts, reports scores to and exits back to
  [arcadelauncher](https://github.com/rom/arcadelauncher).

## Quick start

You need Go 1.24 or later.

```bash
make build
```

```bash
bin/mastermahjong -port 8080
```

Then open <http://localhost:8080>. Everything the game needs is inside the
one binary. Every setting can be given as a flag, an `MM_*` environment
variable or in a JSON file:

```bash
bin/mastermahjong -config configs/mastermahjong.json -port 9000 -lang sv -scene garden
```

```bash
bin/mastermahjong -h
```

Useful links: `/?demo=1` starts the demo, `/?play=connect` starts a game at
once.

## Documentation

* [docs/USAGE.md](docs/USAGE.md): how to play, modes, scoring, controls and settings.
* [docs/INSTALL.md](docs/INSTALL.md): building, configuration, HTTPS, systemd,
  SELinux, Docker, reverse proxies and the arcade launcher.
* [docs/SECURITY.md](docs/SECURITY.md): the threat model and every hardening
  layer.
* [docs/DESIGN.md](docs/DESIGN.md): design and architecture.

## Development

```bash
make test
```

```bash
bin/mastermahjong -static-dir web
```

With `-static-dir web` the client is served from disk, so changes show on
reload. The client is plain JavaScript modules with no build step.
`make screenshots` regenerates the pictures above (needs Node and Playwright).

## Licence and credits

Game code and art: GNU GPL v3, see [LICENSE](LICENSE). Bundled third-party parts:
[three.js](https://threejs.org) (MIT), and the fonts Ma Shan Zheng,
Noto Serif SC and Cinzel (SIL Open Font License); their licences are next to
them in `web/vendor` and `web/fonts`.
