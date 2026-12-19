# Master Mahjong: security

Master Mahjong is a game, but it is also a network service on someone's
Linux machine, often on a LAN, a kiosk or a public web server. This
document describes what is protected, from whom, and every layer that does
it. Installation steps are in [INSTALL.md](INSTALL.md).

## 1. Threat model

**Assets.** The host (its files, other services, credentials), the
availability of the game, the integrity of the top 10 tables, and the
players' browsers.

**Attackers.**

1. Anyone on the network who can reach the port: malformed or hostile HTTP
   requests, floods, path traversal, oversized bodies, fake scores.
2. Other web sites a player visits: cross-site requests that submit scores
   in the player's name, framing (clickjacking).
3. A bug in the server, in Go's standard library or in a dependency that
   lets an attacker run code inside the process. The layers in sections 4–8
   exist for this case: even with code execution, the process can read
   only the game's own files, write only its data directory, cannot execute
   programs, open new network connections or gain privileges.

**Out of scope.** Cheating on the client: scores are computed in the
browser, so a determined player can submit any plausible score. The server
bounds what is plausible (section 3) but the top 10 lists are for fun, not
for money. Players have no accounts and the server stores no personal data
except the names typed into the top 10.

## 2. Small attack surface

- One static Go binary (`CGO_ENABLED=0`), no interpreter, no shell-outs, no
  database. The only third-party Go module is `golang.org/x/sys` (system
  call numbers); the client ships three.js and fonts as static files.
- The client is embedded at build time and served read-only from memory.
- Four API endpoints, all JSON: `/healthz`, `/api/config`, `/api/scores`
  (GET and POST) and `/api/scores/qualifies`. Every other path is a static
  file lookup in the embedded file system.

## 3. HTTP layer

| Protection | Details |
|------------|---------|
| Timeouts | read 15 s, header 10 s, write 30 s, idle 2 min (configurable); max header 32 KiB |
| Body limits | score submissions are read through a 4 KiB `LimitReader`; unknown JSON fields are rejected |
| Methods | only GET, HEAD and POST; anything else is 405 |
| Static files | `path.Clean`, no dot files, no `.go` files, no directories; served from an `fs.FS` (embedded or `os.DirFS`), which cannot leave its root |
| Content Security Policy | `default-src 'self'; script-src 'self'` (no inline scripts, no `eval`), `object-src 'none'`, `base-uri 'none'`, `connect-src 'self'`, `frame-ancestors 'self'` plus configured origins |
| Other headers | `X-Content-Type-Options: nosniff`, `Referrer-Policy: strict-origin-when-cross-origin`, `Cross-Origin-Resource-Policy: same-origin`, `Permissions-Policy` (no camera, microphone, geolocation, payment, USB), `X-Frame-Options: SAMEORIGIN` unless framing is configured, HSTS over HTTPS |
| Cross-site requests | `POST /api/scores` needs `Content-Type: application/json` (not sendable by a plain HTML form) and a same-origin `Sec-Fetch-Site` or `Origin` |
| Rate limit | `scores.perMinute` submissions per client address and minute (sliding window; the table of addresses is bounded) |
| Client address | `X-Forwarded-For` is only believed from `trustedProxies`, walking the chain from the right, so clients cannot spoof their address past a proxy |
| Score validation | names are cleaned (letters, digits, a few marks, max 16 runes; control and bidi/zero-width format characters removed); mode and difficulty must be known; score, time and player count must be within plausible bounds |
| Storage | `scores.json` written to a temporary file, fsynced, chmod 0600, renamed atomically; a corrupt file is set aside, not trusted |
| TLS | TLS 1.2+, Go's default cipher suites; certificate hot reload on SIGHUP |
| Panics | recovered per request and logged |

## 4. The built-in sandbox (internal/sandbox)

After the configuration is loaded, the listening sockets are open, the TLS
certificate is loaded and the data directory exists, the server confines
itself. It is on by default (`sandbox.enabled`) and each layer can be
switched off on its own (see INSTALL.md). The layers are best effort: a
mechanism the kernel lacks is logged and skipped, but a supported mechanism
that fails stops the server.

Go starts several threads before `main`, and most of these attributes are
per thread. The package therefore uses `syscall.AllThreadsSyscall` (which
requires a binary without cgo; `make build` sets `CGO_ENABLED=0`) and
`SECCOMP_FILTER_FLAG_TSYNC`. A cgo build logs a warning and applies only the
rlimits, no_new_privs and seccomp.

Before confinement the server also loads the lazily read system files it
needs later (`/etc/localtime`, `/etc/mime.types`), so nothing breaks once
they become unreachable.

### 4.1 Resource limits and dumpability

- `RLIMIT_CORE = 0`: no core dumps with game memory (TLS keys) on disk.
- `RLIMIT_NOFILE = sandbox.maxOpenFiles` (default 4096).
- `PR_SET_DUMPABLE = 0`: other processes of the same user cannot ptrace the
  server or read its `/proc/<pid>/mem`.

### 4.2 No new privileges

`PR_SET_NO_NEW_PRIVS` on every thread: from now on `execve` can never gain
privileges through setuid/setgid binaries or file capabilities. It is also
what allows an unprivileged process to install Landlock and seccomp.

### 4.3 Landlock

Landlock (Linux 5.13+, ABI detected at run time, up to ABI 7 supported)
restricts the process to:

| Path | Rights |
|------|--------|
| `dataDir` | read, write, create, remove files and directories, truncate |
| `staticDir` (only in development) | read |
| the directories of `tls.cert` and `tls.key` | read (renewals replace the files) |
| `tls.acmeWebroot` | read |
| everything else | nothing: no read, no write, no execute, no device ioctl |

On Landlock ABI 4+ the ruleset also handles TCP `bind` and `connect` with
no allowed port: the server keeps accepting on its existing sockets but
cannot open outgoing TCP connections (no SSRF, no callbacks to an
attacker). On ABI 6+ abstract UNIX sockets are scoped. Signal scoping is
not used, because Landlock is applied per thread and the Go runtime signals
its own threads.

### 4.4 Capabilities

All capabilities are dropped on every thread: effective, permitted,
inheritable, ambient and, when the process holds `CAP_SETPCAP`, the
bounding set. This happens after the ports are bound, so the server may be
started with `CAP_NET_BIND_SERVICE` to use ports 80/443 and loses it at
once.

### 4.5 seccomp

A seccomp-bpf filter is installed on all threads (`TSYNC`). It

- kills the process on a foreign architecture (e.g. 32-bit system calls on
  amd64) and rejects the x32 ABI;
- returns `ENOSYS` for `clone3` (its flags cannot be inspected) so the
  runtime falls back to `clone`;
- allows `clone` only with `CLONE_THREAD`: new threads yes, new processes
  (fork) no; `fork` and `vfork` are denied;
- returns `EPERM` for: `execve`, `execveat`; `ptrace`, `process_vm_*`,
  `kcmp`, `pidfd_open`, `pidfd_getfd`; module loading, `kexec_*`, `reboot`;
  `mount` and the new mount API, `pivot_root`, `chroot`, `unshare`, `setns`;
  `bpf`, `perf_event_open`, `userfaultfd`, keyrings, `io_uring_*`,
  `open_by_handle_at`, `fanotify_init`, `quotactl`, `acct`, swap, `syslog`,
  NUMA memory policy calls; clock and host name changes; every `set*uid`,
  `set*gid`, `setgroups`, `capset`, `personality`; and the Landlock system
  calls (the sandbox is sealed); on amd64 also `iopl`, `ioperm`,
  `modify_ldt` and obsolete calls.

Everything else is allowed, which keeps the filter robust across Go
releases while removing the system calls used by kernel exploits and
post-exploitation tooling.

## 5. systemd

`deploy/systemd/mastermahjong.service` runs the server as the dedicated
user `mastermahjong` with (among others):

- `CapabilityBoundingSet=` (empty), `AmbientCapabilities=`,
  `NoNewPrivileges=yes`, `SecureBits=noroot-locked`;
- `ProtectSystem=strict`, `ProtectHome=yes`, `PrivateTmp=yes`,
  `PrivateDevices=yes`, `ProtectProc=invisible`, `ProcSubset=pid`,
  `ReadWritePaths=/var/lib/mastermahjong` only, `InaccessiblePaths=` for
  `/root`, `/home`, `/boot`, `/mnt`, ..., `NoExecPaths=/` with `ExecPaths=`
  only the binary (and `kill` for reload);
- `ProtectKernelTunables/Modules/Logs`, `ProtectControlGroups`,
  `ProtectClock`, `ProtectHostname`, `LockPersonality`,
  `MemoryDenyWriteExecute`, `RestrictRealtime`, `RestrictSUIDSGID`,
  `RemoveIPC`, `PrivateUsers`, `PrivateIPC`, `KeyringMode=private`;
- `RestrictNamespaces=yes`, `RestrictAddressFamilies=AF_INET AF_INET6 AF_UNIX`,
  `SocketBindDeny=any` with `SocketBindAllow=` only the configured port(s);
  optional `IPAddressAllow/Deny` examples to limit clients to the LAN;
- `SystemCallFilter=@system-service` minus `@privileged @resources @mount
  @debug @cpu-emulation @obsolete @raw-io @reboot @swap @module @clock`,
  plus the few calls the built-in sandbox needs to confine itself;
  `SystemCallArchitectures=native`;
- `LimitCORE=0`, `LimitNOFILE`, `TasksMax=256`, `MemoryMax=512M`,
  `CPUQuota=200%`, `UMask=0077`.

`systemd-analyze security mastermahjong.service` rates it **1.3 OK**
(measured with systemd's offline analysis). The remaining points are the
network access a web server needs. Enabling `CAP_NET_BIND_SERVICE` for
ports 80/443 (with `PrivateUsers=no`) raises the score slightly; the
built-in sandbox drops the capability right after binding.

`mastermahjong-certs-reload.path` watches the certificate and reloads the
service (SIGHUP) when it changes, so renewals never need a restart.

## 6. SELinux

`deploy/selinux/` is a targeted policy module. The server runs in
`mastermahjong_t` (entered from `mastermahjong_exec_t` by systemd) and may:

- bind `mastermahjong_port_t` (the configured port, labelled by `build.sh`)
  and `http_port_t` (80/443);
- read `mastermahjong_etc_t` (`/etc/mastermahjong`),
  `mastermahjong_cert_t` (`/etc/mastermahjong/tls`) and
  `mastermahjong_acme_t` (`/var/lib/mastermahjong-acme`, which `certbot_t`
  may write);
- manage `mastermahjong_var_lib_t` (`/var/lib/mastermahjong`);
- map its own binary, but not execute any file, connect to any port or
  read user files.

## 7. AppArmor

`deploy/apparmor/usr.local.bin.mastermahjong` gives the same guarantees
for AppArmor systems: stream sockets only (no raw or packet sockets),
read-only configuration, certificates and ACME webroot, read-write data
directory, `deny /** x` (nothing can be executed), no `sys_admin`,
`sys_ptrace` or DAC override capabilities.

## 8. Container

The Dockerfile builds a `scratch` image with only the static binary,
running as UID 65532. Recommended flags: `--read-only --cap-drop ALL
--security-opt no-new-privileges --pids-limit --memory`. The built-in
sandbox adds Landlock and its own seccomp filter on top of the runtime's
profile.

## 9. Browser side

- The CSP forbids inline scripts and `eval`; all scripts are files from the
  game's own origin. Styles allow `'unsafe-inline'` because the client sets
  styles from JavaScript and draws SVG characters with style attributes.
- Player names in the top 10 lists are cleaned by the server (section 3),
  so they cannot carry markup or direction-changing characters, and the
  CSP would block injected scripts anyway.
- Inside the arcade launcher the game runs in its own origin in a frame;
  it talks to the launcher only through `postMessage`. The server sets no
  cookies.
- Settings stay in the browser's local storage.

## 10. Verifying

While the service runs:

```bash
pid=$(systemctl show -p MainPID --value mastermahjong)
```

```bash
grep -E 'NoNewPrivs|Seccomp|Cap(Inh|Prm|Eff|Bnd|Amb)' /proc/$pid/status
```

Expected: `NoNewPrivs: 1`, `Seccomp: 2` (filter mode), all capability masks
`0000000000000000`.

```bash
getpcaps $pid
```

```bash
journalctl -u mastermahjong | grep 'sandbox applied'
```

The log line lists `landlockABI` (0 = not applied), `capsDropped`,
`seccomp` and the paths that stay reachable.

```bash
systemd-analyze security mastermahjong.service
```

```bash
ps -eZ | grep mastermahjong_t
```

```bash
sudo aa-status | grep mastermahjong
```

The sandbox has its own tests that confine a child process and check that
writing outside the data directory, reading `/etc/passwd`, `execve`,
`ptrace`, `unshare` and outgoing connections fail while the data directory
and the open listener keep working:

```bash
CGO_ENABLED=0 go test -v ./internal/sandbox/
```

## 11. Reporting a vulnerability

Please open a private security advisory on the GitHub repository
(<https://github.com/rom/MasterMahjong/security>) rather than a public
issue.
