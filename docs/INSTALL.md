# Master Mahjong: installation and operation

Master Mahjong is one static Go binary. The browser client (HTML, CSS,
JavaScript, fonts, three.js) is embedded, so a single file is all you need
to run the game. This document covers building, running, configuring,
HTTPS, running as a hardened service, containers, reverse proxies and the
arcade launcher. The hardening layers are explained in
[SECURITY.md](SECURITY.md).

- [Requirements](#requirements)
- [Build](#build)
- [Run](#run)
- [Configuration](#configuration)
- [HTTPS](#https)
- [Hardened systemd service](#hardened-systemd-service)
- [SELinux and AppArmor](#selinux-and-apparmor)
- [Docker / Podman](#docker--podman)
- [Behind a reverse proxy](#behind-a-reverse-proxy)
- [Arcade launcher](#arcade-launcher)
- [Data, backups and logs](#data-backups-and-logs)
- [Troubleshooting](#troubleshooting)

## Requirements

- To build: Go 1.24 or newer, `make`, `git`.
- To run: Linux (amd64 or arm64) for the full sandbox. The server also runs
  on macOS, Windows and the BSDs, without the Linux confinement.
- A current browser with WebGL for the 3D view (Chrome, Edge, Firefox,
  Safari, also on phones, tablets and TVs). The 2D view works everywhere.

## Build

```bash
make build
```

This writes `bin/mastermahjong`, a statically linked binary (`CGO_ENABLED=0`,
`-trimpath`, version from `git describe`). Other targets:

| Target | Does |
|--------|------|
| `make test` | `go vet` and all tests, including the sandbox tests |
| `make run` | runs from source and serves `web/` from disk, for development (sandbox off) |
| `make release` | static binaries for linux/amd64 and linux/arm64 in `dist/` with `SHA256SUMS` |
| `make install` | builds and runs `scripts/install.sh` (needs sudo) |
| `make certs` | self-signed certificate in `./tls` |
| `make docker` | container image `mastermahjong:<version>` |
| `make screenshots` | regenerates the README pictures (Playwright) |

Cross compiling needs nothing else, for example
`GOOS=linux GOARCH=arm64 make build` for a Raspberry Pi.

## Run

```bash
bin/mastermahjong
```

Open <http://localhost:8080/>. Stop it with Ctrl-C. Top 10 tables are kept
in `./data/scores.json`.

Change the port:

```bash
bin/mastermahjong -port 9000
```

```bash
MM_PORT=9000 bin/mastermahjong
```

Only the local machine:

```bash
bin/mastermahjong -listen 127.0.0.1
```

Start straight into the demo (attract) mode, for a kiosk or TV:

```bash
bin/mastermahjong -demo -music=false
```

Useful one-shot commands:

```bash
bin/mastermahjong -check-config -config /etc/mastermahjong/config.json
```

```bash
bin/mastermahjong -print-config
```

`-print-config` prints the effective configuration as JSON on stdout and a
table of every flag, its environment variable and its value on stderr.
`-version` prints the version, `-help` lists all flags.

## Configuration

Every option can be set in four places. Later ones win:

1. the built-in defaults,
2. a JSON file (`-config FILE` or `MM_CONFIG=FILE`),
3. environment variables `MM_*`,
4. command line flags.

Unknown keys in the JSON file are errors (so typos do not go unnoticed),
and every value is validated at start. A complete example with every key is
[configs/mastermahjong.json](../configs/mastermahjong.json).

### Server

| JSON key | Flag | Environment | Default | Meaning |
|----------|------|-------------|---------|---------|
| `listen` | `-listen` | `MM_LISTEN` | `0.0.0.0` | listen address (IP or host name); `127.0.0.1` for local only, `::` for IPv6 |
| `port` | `-port` | `MM_PORT` | `8080` | TCP port |
| `dataDir` | `-data-dir` | `MM_DATA_DIR` | `data` | directory of `scores.json` (must be writable) |
| `staticDir` | `-static-dir` | `MM_STATIC_DIR` | | serve the client from this directory instead of the embedded copy (development) |
| `logLevel` | `-log-level` | `MM_LOG_LEVEL` | `info` | `debug`, `info`, `warn`, `error` |
| `logFormat` | `-log-format` | `MM_LOG_FORMAT` | `text` | `text` or `json` |
| `trustedProxies` | `-trusted-proxies` | `MM_TRUSTED_PROXIES` | | CIDRs (comma separated) whose `X-Forwarded-For` is believed |
| | `-trust-proxy-headers` | | | shortcut for `-trusted-proxies 127.0.0.1/32,::1/128` |
| `frameAncestors` | `-frame-ancestors` | `MM_FRAME_ANCESTORS` | | origins that may show the game in a frame (CSP `frame-ancestors`); the game's own origin always may |
| `readTimeout` | `-read-timeout` | `MM_READ_TIMEOUT` | `15s` | HTTP read timeout |
| `writeTimeout` | `-write-timeout` | `MM_WRITE_TIMEOUT` | `30s` | HTTP write timeout |
| `idleTimeout` | `-idle-timeout` | `MM_IDLE_TIMEOUT` | `2m` | keep-alive idle timeout |

### HTTPS

| JSON key | Flag | Environment | Default | Meaning |
|----------|------|-------------|---------|---------|
| `tls.cert` | `-tls-cert` | `MM_TLS_CERT` | | certificate chain (PEM); HTTPS is on when cert and key are set |
| `tls.key` | `-tls-key` | `MM_TLS_KEY` | | private key (PEM) |
| `tls.redirectPort` | `-tls-redirect-port` | `MM_TLS_REDIRECT_PORT` | `0` | extra plain HTTP port that redirects to HTTPS and serves ACME challenges (0 = off) |
| `tls.acmeWebroot` | `-acme-webroot` | `MM_ACME_WEBROOT` | | directory containing `.well-known/acme-challenge/` (Let's Encrypt HTTP-01) |
| `tls.hsts` | `-hsts` | `MM_HSTS` | `true` | send `Strict-Transport-Security` over HTTPS |

### Sandbox

| JSON key | Flag | Environment | Default | Meaning |
|----------|------|-------------|---------|---------|
| `sandbox.enabled` | `-sandbox` | `MM_SANDBOX` | `true` | confine the process after start (Linux) |
| `sandbox.noNewPrivs` | `-sandbox-no-new-privs` | `MM_SANDBOX_NO_NEW_PRIVS` | `true` | `PR_SET_NO_NEW_PRIVS` |
| `sandbox.landlock` | `-sandbox-landlock` | `MM_SANDBOX_LANDLOCK` | `true` | Landlock file system and network rules |
| `sandbox.seccomp` | `-sandbox-seccomp` | `MM_SANDBOX_SECCOMP` | `true` | seccomp system call filter |
| `sandbox.dropCapabilities` | `-sandbox-drop-caps` | `MM_SANDBOX_DROP_CAPS` | `true` | drop all capabilities after binding the ports |
| `sandbox.maxOpenFiles` | `-max-open-files` | `MM_MAX_OPEN_FILES` | `4096` | `RLIMIT_NOFILE` (0 = unchanged) |

### Game defaults

These are the operator's defaults for a first visit. Every player can
change them in the in-game settings (stored in their browser).

| JSON key | Flag | Environment | Default | Values |
|----------|------|-------------|---------|--------|
| `game.lang` | `-lang` | `MM_LANG` | `auto` | language for browsers that prefer neither English nor Swedish: `auto` (English), `en`, `sv` |
| `game.mode` | `-mode` | `MM_MODE` | `solitaire` | `solitaire`, `timed`, `connect`, `gravity`, `triples`, `memory`, `zen`, `daily`, `race`, `table` |
| `game.layout` | `-layout` | `MM_LAYOUT` | `turtle` | a solitaire layout id |
| `game.difficulty` | `-difficulty` | `MM_DIFFICULTY` | `normal` | `supereasy`, `easy`, `normal`, `hard`, `superhard`, `insane` |
| `game.tileset` | `-tileset` | `MM_TILESET` | `ivory` | `ivory`, `jade`, `porcelain`, `ebony`, `neon`, `lacquer`, `parchment`, `bigprint` |
| `game.scene` | `-scene` | `MM_SCENE` | `room` | `club`, `market`, `room`, `garden`, `city` |
| `game.view` | `-view` | `MM_VIEW` | `3d` | `2d`, `3d` |
| `game.theme` | `-theme` | `MM_THEME` | `imperial` | `imperial`, `jade`, `sakura`, `midnight`, `neon`, `ink`, `contrast` |
| `game.ruleset` | `-ruleset` | `MM_RULESET` | `hongkong` | `hongkong`, `riichi`, `chinese`, `classic`, `chicken` (table game scoring) |
| `game.players` | `-players` | `MM_PLAYERS` | `4` | `2`, `3`, `4` seats at the table game |
| `game.music` | `-music` | `MM_MUSIC` | `true` | background music on |
| `game.sound` | `-sound` | `MM_SOUND` | `true` | sound effects on |
| `game.intro` | `-intro` | `MM_INTRO` | `true` | play the opening film sequence |
| `game.demo` | `-demo` | `MM_DEMO` | `false` | start in demo mode |
| `game.attractAfter` | `-attract-after` | `MM_ATTRACT_AFTER` | `90s` | start the demo after this idle time on the title screen (`0` = never) |
| `game.exitURL` | `-exit-url` | `MM_EXIT_URL` | | where **Exit** goes when the game is not inside the arcade launcher (empty hides the button) |

The client user interface is available in **English** and **Swedish**
(svenska). It follows the browser's language; players can switch with the
flags in the top right corner or in the settings at any time.

### Top 10 lists

| JSON key | Flag | Environment | Default | Meaning |
|----------|------|-------------|---------|---------|
| `scores.keep` | `-scores-keep` | `MM_SCORES_KEEP` | `10` | entries per table (one table per mode and difficulty) |
| `scores.perMinute` | `-scores-per-minute` | `MM_SCORES_PER_MINUTE` | `12` | submissions per client address and minute |
| `scores.readOnly` | `-scores-read-only` | `MM_SCORES_READ_ONLY` | `false` | show the lists but accept no new entries |

Booleans accept `true/false/1/0`; a bare flag (`-demo`) means true.
Durations use Go syntax (`90s`, `5m`, `1h30m`); in the JSON file a number
means seconds. Lists in flags and environment variables are comma
separated.

### HTTP API

| Endpoint | Purpose |
|----------|---------|
| `GET /healthz` | `{"status":"ok","version":...,"uptime":...}` for health checks |
| `GET /api/config` | the game defaults above, for the client |
| `GET /api/scores?mode=M&difficulty=D` | one top 10 table; `mode=all` and/or `difficulty=all` merge tables (best first, up to 100) |
| `POST /api/scores` | submit a finished game (`application/json`, same origin only, rate limited) |
| `GET /api/scores/qualifies?mode=M&difficulty=D&score=N` | would this score enter the table? |

## HTTPS

### Self-signed (LAN, testing)

```bash
scripts/gen-selfsigned.sh -o tls -n mahjong.lan -i 192.168.1.20
```

It creates a small local CA (`tls/ca.pem`, reused on later runs) and an
ECDSA P-256 server certificate with the given names and addresses (default:
`localhost`, the host name, `127.0.0.1`, `::1`). Import `tls/ca.pem` into
the browser or the operating system to avoid the warning. `-k rsa` makes an
RSA key, `-D` sets the validity in days. Then:

```bash
bin/mastermahjong -port 8443 -tls-cert tls/fullchain.pem -tls-key tls/privkey.pem
```

### Let's Encrypt

The server can answer the HTTP-01 challenge itself on its redirect port, so
no other web server is needed:

```bash
sudo scripts/letsencrypt.sh -d mahjong.example.com -m you@example.com
```

The script uses certbot (or acme.sh) in webroot mode with
`/var/lib/mastermahjong-acme`, installs the certificate to
`/etc/mastermahjong/tls/` and installs a deploy hook that copies renewed
certificates atomically and runs `systemctl reload mastermahjong` (SIGHUP:
the certificate is reloaded without dropping connections). `-S` uses
certbot's standalone mode instead (port 80 must then be free), `-s` the
staging environment. Configuration:

```json
{
  "port": 443,
  "tls": {
    "cert": "/etc/mastermahjong/tls/fullchain.pem",
    "key": "/etc/mastermahjong/tls/privkey.pem",
    "redirectPort": 80,
    "acmeWebroot": "/var/lib/mastermahjong-acme",
    "hsts": true
  }
}
```

Ports 80 and 443 need `CAP_NET_BIND_SERVICE`. In the systemd unit enable it
with `systemctl edit mastermahjong`:

```ini
[Service]
CapabilityBoundingSet=CAP_NET_BIND_SERVICE
AmbientCapabilities=CAP_NET_BIND_SERVICE
PrivateUsers=no
SocketBindAllow=tcp:443
SocketBindAllow=tcp:80
```

The server drops the capability as soon as the ports are bound. Also enable
the certificate watcher, which reloads the server whenever
`/etc/mastermahjong/tls/fullchain.pem` changes:

```bash
sudo systemctl enable --now mastermahjong-certs-reload.path
```

## Hardened systemd service

```bash
make build
```

```bash
sudo scripts/install.sh -p 8080
```

`install.sh`:

- creates the system user and group `mastermahjong`;
- installs `/usr/local/bin/mastermahjong`;
- writes `/etc/mastermahjong/config.json` from the example (an existing file
  is kept) with `dataDir` `/var/lib/mastermahjong`;
- installs `mastermahjong.service` and the certificate reload units from
  `deploy/systemd/`, with `SocketBindAllow=` set to the port;
- loads the SELinux module (when SELinux is enabled and
  `selinux-policy-devel` is installed, or with `-s`) or the AppArmor profile
  (when AppArmor is enabled, or with `-a`);
- enables and starts the service (`-n` skips that).

Day to day:

```bash
systemctl status mastermahjong
```

```bash
journalctl -u mastermahjong -f
```

```bash
sudo systemctl reload mastermahjong
```

```bash
systemd-analyze security mastermahjong.service
```

Reload re-reads the TLS certificate; other configuration changes need
`systemctl restart`. **Changing the port** of the service: edit `port` in
`/etc/mastermahjong/config.json` and the `SocketBindAllow=tcp:...` line
(`systemctl edit --full mastermahjong`), then restart; with SELinux also
run `sudo deploy/selinux/build.sh NEWPORT`.

Remove the service with `sudo scripts/uninstall.sh` (configuration and
scores are kept; `-p` purges them too).

## SELinux and AppArmor

SELinux (Fedora, RHEL, Alma, Rocky):

```bash
sudo dnf install selinux-policy-devel
```

```bash
sudo deploy/selinux/build.sh 8080
```

The module puts the server in its own domain `mastermahjong_t` and labels
the port (`mastermahjong_port_t`), the configuration, the certificates, the
data directory and the ACME webroot. Check with `ps -eZ | grep
mastermahjong_t` and `ausearch -m AVC -ts recent`.

AppArmor (Debian, Ubuntu, SUSE):

```bash
sudo cp deploy/apparmor/usr.local.bin.mastermahjong /etc/apparmor.d/
```

```bash
sudo apparmor_parser -r /etc/apparmor.d/usr.local.bin.mastermahjong
```

Check with `sudo aa-status | grep mastermahjong`.

## Docker / Podman

```bash
docker build -t mastermahjong .
```

```bash
docker run -d --name mahjong -p 8080:8080 -v mahjong-data:/data \
  --read-only --cap-drop ALL --security-opt no-new-privileges \
  --memory 256m --pids-limit 128 mastermahjong
```

The image is `scratch` with only the static binary (user 65532, data in the
`/data` volume). Configure it with `MM_*` variables (`-e MM_SCENE=city`) or
flags after the image name (`mastermahjong -demo`). The image has no shell,
so there is no `HEALTHCHECK`; point your orchestrator's HTTP probe at
`/healthz`. Inside a container the built-in sandbox still applies Landlock,
seccomp and the capability drop as far as the container runtime allows (it
logs what it skipped).

## Behind a reverse proxy

Tell the server which proxy addresses to trust, so rate limits and logs see
the real client address (`X-Forwarded-For` from anyone else is ignored):

```bash
bin/mastermahjong -listen 127.0.0.1 -port 8080 -trusted-proxies 127.0.0.1/32,::1/128
```

nginx:

```nginx
server {
    listen 443 ssl http2;
    server_name mahjong.example.com;
    ssl_certificate     /etc/letsencrypt/live/mahjong.example.com/fullchain.pem;
    ssl_certificate_key /etc/letsencrypt/live/mahjong.example.com/privkey.pem;

    location / {
        proxy_pass http://127.0.0.1:8080;
        proxy_set_header Host $host;
        proxy_set_header X-Forwarded-For $proxy_add_x_forwarded_for;
        proxy_set_header X-Forwarded-Proto $scheme;
    }
}
```

Caddy (automatic HTTPS):

```caddy
mahjong.example.com {
    reverse_proxy 127.0.0.1:8080
}
```

Caddy sets `X-Forwarded-For` itself. The game sends its own security
headers (CSP and others); keep the proxy from overriding them. To embed the
game in a page on another origin, add that origin with `-frame-ancestors`.

## Arcade launcher

Master Mahjong runs as one of the games of
[rom/arcadelauncher](https://github.com/rom/arcadelauncher): the launcher
starts the server, frames it, shows its top 10 in the hall of fame and
leaves it on hold-Esc (or the in-game **Exit** button). The game accepts
exactly the launcher's arguments (`-listen`, `-port`, `-data-dir`,
`-trusted-proxies`), serves `/healthz`, lists scores at
`/api/scores?difficulty=all` as `{"entries":[{"name","score","date","difficulty",...}]}`
and takes new ones with `POST /api/scores`, which the launcher's bridge
watches to detect the end of a round.

Add this entry to the `games` array of the launcher's `configs/arcade.json`:

```json
{
  "id": "mastermahjong",
  "title": "Master Mahjong",
  "tagline": "Tiles, tea and a thousand layouts",
  "description": "Mahjong solitaire on dozens of layouts, Connect, Triples, Memory and Zen variants, and the four-seat table game against characters with Hong Kong, Riichi, Chinese and classic scoring. 2D and 3D views, five scenes from a smoky club to a neon city, six difficulties from Super Easy to Insane.",
  "genre": "Puzzle / tile game",
  "color": "#d4a947",
  "cover": "mastermahjong.jpg",
  "players": "1-4",
  "tags": ["mahjong", "solitaire", "2D / 3D", "6 difficulties"],
  "command": "mastermahjong",
  "args": ["-listen", "{address}", "-port", "{port}", "-data-dir", "{data}", "-trusted-proxies", "127.0.0.1/32,::1/128"],
  "healthPath": "/healthz",
  "highScores": {
    "paths": ["/api/scores?difficulty=all"],
    "list": "entries", "name": "name", "score": "score", "date": "date", "detail": "difficulty",
    "submitPath": "/api/scores"
  },
  "controls": [
    { "keys": "Mouse / touch", "action": "Pick tiles" },
    { "keys": "Arrows + Space", "action": "Cursor and select" },
    { "keys": "H", "action": "Hint" },
    { "keys": "Z / R", "action": "Undo / shuffle" },
    { "keys": "V", "action": "2D / 3D view" },
    { "keys": "Esc / P", "action": "Pause" }
  ],
  "keys": { "up": "ArrowUp", "down": "ArrowDown", "left": "ArrowLeft", "right": "ArrowRight", "a": "Space", "b": "KeyH", "x": "KeyZ", "y": "KeyR", "start": "Enter", "select": "Escape" },
  "source": { "repo": "https://github.com/rom/MasterMahjong", "build": "make build", "install": ["bin/mastermahjong:mastermahjong"] }
}
```

Copy the 960 × 600 cover [docs/arcade/cover.jpg](arcade/cover.jpg) to the
launcher's `web/img/covers/mastermahjong.jpg`, then build the game with the
launcher's `scripts/build-games.sh mastermahjong`. Inside the launcher,
the launcher's sandbox, ports and TLS apply; the game's own sandbox also
stays on (both are compatible: the game never executes programs).

## Data, backups and logs

- `DATADIR/scores.json` holds every top 10 table. It is written by atomic
  rename (never half written) with mode 0600. Back it up by copying it; a
  damaged file is moved aside as `scores.json.broken-<time>` and the game
  starts with empty tables.
- Player settings (keys, theme, volume, language) live in each browser's
  local storage, not on the server.
- Logs go to stderr (journald under systemd), as text or JSON
  (`-log-format json`). `-log-level debug` logs every request.

## Troubleshooting

| Symptom | Fix |
|---------|-----|
| `bind: address already in use` | another program uses the port; pick another with `-port` |
| `bind: permission denied` on port 80/443 | needs `CAP_NET_BIND_SERVICE` (see [HTTPS](#lets-encrypt)) or a port above 1024 |
| log `Landlock is not supported` | kernel older than 5.13 or Landlock not in `lsm=`; the other layers still apply |
| log `binary built with cgo` | build with `make build` (`CGO_ENABLED=0`) to get Landlock and the capability drop |
| scores are not saved | `dataDir` must be writable by the service user; check `journalctl -u mastermahjong` |
| blank page inside an iframe on another site | allow that origin with `-frame-ancestors https://site.example` |
| rate limit (429) behind a proxy for everyone | set `-trusted-proxies` to the proxy's address |
| sandbox suspected of breaking something | try once with `-sandbox=false` (or a single layer off, e.g. `-sandbox-seccomp=false`) and report it |
