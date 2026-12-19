#!/usr/bin/env bash
# Installs Master Mahjong as a hardened systemd service.
#
# Usage: sudo scripts/install.sh [-b BINARY] [-p PORT] [-l ADDRESS] [-s] [-a] [-n]
#   -b BINARY   the server binary            (default: ./bin/mastermahjong, see 'make build')
#   -p PORT     port written to a new config and to the unit (default: 8080)
#   -l ADDRESS  listen address for a new config (default: 0.0.0.0)
#   -s          also load the SELinux module (default: when SELinux is enabled
#               and the policy development files are installed)
#   -a          also load the AppArmor profile (default: when AppArmor is enabled)
#   -n          install only, do not enable / start the service
#
# What it does:
#   * creates the system user and group "mastermahjong"
#   * installs the binary to /usr/local/bin/mastermahjong (root owned)
#   * creates /etc/mastermahjong/config.json from configs/mastermahjong.json
#     (an existing file is never overwritten) with dataDir /var/lib/mastermahjong
#   * installs deploy/systemd/* and sets SocketBindAllow= to the port
#   * loads the SELinux module or the AppArmor profile
#   * enables and starts mastermahjong.service
# Undo with scripts/uninstall.sh.
set -euo pipefail
root=$(cd "$(dirname "$0")/.." && pwd)
[ "$(id -u)" -eq 0 ] || { echo "run as root (sudo)" >&2; exit 1; }

bin=$root/bin/mastermahjong port=8080 listen=0.0.0.0 selinux=auto apparmor=auto start=1
while getopts "b:p:l:sanh" o; do
  case "$o" in
    b) bin=$OPTARG ;;
    p) port=$OPTARG ;;
    l) listen=$OPTARG ;;
    s) selinux=yes ;;
    a) apparmor=yes ;;
    n) start=0 ;;
    *) sed -n '2,22p' "$0"; exit 1 ;;
  esac
done
[ -x "$bin" ] || { echo "binary $bin not found; run 'make build' first" >&2; exit 1; }
[[ "$port" =~ ^[0-9]{1,5}$ ]] && [ "$port" -ge 1 ] && [ "$port" -le 65535 ] || { echo "invalid port: $port" >&2; exit 1; }
[[ "$listen" =~ ^[0-9A-Za-z.:-]+$ ]] || { echo "invalid listen address: $listen" >&2; exit 1; }

if ! getent passwd mastermahjong >/dev/null 2>&1; then
  useradd --system --user-group --no-create-home --home-dir /var/lib/mastermahjong \
    --shell "$(command -v nologin || echo /bin/false)" --comment "Master Mahjong" mastermahjong
  echo "created system user mastermahjong"
fi

install -o root -g root -m 0755 "$bin" /usr/local/bin/mastermahjong.new
mv -f /usr/local/bin/mastermahjong.new /usr/local/bin/mastermahjong
install -d -o root -g mastermahjong -m 0750 /etc/mastermahjong
install -d -o root -g mastermahjong -m 0750 /etc/mastermahjong/tls
install -d -o mastermahjong -g mastermahjong -m 0700 /var/lib/mastermahjong
install -d -o root -g root -m 0755 /var/lib/mastermahjong-acme
install -d -m 0755 /usr/local/share/doc/mastermahjong
for f in README.md docs/*.md; do
  if [ -f "$root/$f" ]; then install -m 0644 "$root/$f" /usr/local/share/doc/mastermahjong/; fi
done

cfg=/etc/mastermahjong/config.json
if [ ! -e "$cfg" ]; then
  tmp=$(mktemp)
  sed -e "s|\"port\": 8080|\"port\": $port|" \
      -e "s|\"listen\": \"0.0.0.0\"|\"listen\": \"$listen\"|" \
      -e "s|\"dataDir\": \"[^\"]*\"|\"dataDir\": \"/var/lib/mastermahjong\"|" \
      "$root/configs/mastermahjong.json" > "$tmp"
  install -o root -g mastermahjong -m 0640 "$tmp" "$cfg"
  rm -f "$tmp"
  echo "wrote $cfg"
else
  echo "kept existing $cfg"
fi
/usr/local/bin/mastermahjong -config "$cfg" -check-config >/dev/null

for u in mastermahjong.service mastermahjong-certs-reload.path mastermahjong-certs-reload.service; do
  install -o root -g root -m 0644 "$root/deploy/systemd/$u" "/etc/systemd/system/$u"
done
sed -i "s|^SocketBindAllow=tcp:8080$|SocketBindAllow=tcp:$port|" /etc/systemd/system/mastermahjong.service
if [ "$port" -lt 1024 ]; then
  echo "note: port $port < 1024 needs CAP_NET_BIND_SERVICE; see the comments in mastermahjong.service"
fi
systemctl daemon-reload

# mandatory access control
if [ "$selinux" = yes ] || { [ "$selinux" = auto ] && command -v getenforce >/dev/null && [ "$(getenforce)" != Disabled ] && [ -f /usr/share/selinux/devel/Makefile ]; }; then
  "$root/deploy/selinux/build.sh" "$port"
fi
if [ "$apparmor" = yes ] || { [ "$apparmor" = auto ] && [ -d /sys/kernel/security/apparmor ] && command -v apparmor_parser >/dev/null; }; then
  install -m 0644 "$root/deploy/apparmor/usr.local.bin.mastermahjong" /etc/apparmor.d/usr.local.bin.mastermahjong
  apparmor_parser -r /etc/apparmor.d/usr.local.bin.mastermahjong
  echo "AppArmor profile loaded"
fi

if [ "$start" -eq 1 ]; then
  systemctl enable --now mastermahjong.service
  systemctl --no-pager --lines=5 status mastermahjong.service || true
fi
cat <<MSG

Master Mahjong is installed.
  configuration  $cfg   (systemctl reload mastermahjong after TLS changes,
                          restart after other changes)
  data           /var/lib/mastermahjong
  logs           journalctl -u mastermahjong
  hardening      systemd-analyze security mastermahjong.service
  HTTPS          scripts/gen-selfsigned.sh -o /etc/mastermahjong/tls   or   scripts/letsencrypt.sh -d example.com
MSG
