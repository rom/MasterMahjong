#!/usr/bin/env bash
# Builds and installs the Master Mahjong SELinux policy module, labels the
# port and the installed files. Requires selinux-policy-devel (Fedora/RHEL)
# or selinux-policy-dev (Debian).
#
# Usage: sudo deploy/selinux/build.sh [PORTS]
#   PORTS  the game's port or range (default 8080). 80 and 443 are already
#          http_port_t, which the module allows as well.
set -euo pipefail
cd "$(dirname "$0")"

if ! command -v make >/dev/null || [ ! -f /usr/share/selinux/devel/Makefile ]; then
  echo "error: SELinux policy development files not found (install selinux-policy-devel)" >&2
  exit 1
fi
ports=${1:-8080}
if ! [[ "$ports" =~ ^[0-9]{1,5}(-[0-9]{1,5})?$ ]]; then
  echo "error: invalid port or range: $ports" >&2
  exit 1
fi

make -f /usr/share/selinux/devel/Makefile mastermahjong.pp
semodule -i mastermahjong.pp

if [ "$ports" != 80 ] && [ "$ports" != 443 ]; then
  semanage port -a -t mastermahjong_port_t -p tcp "$ports" 2>/dev/null ||
    semanage port -m -t mastermahjong_port_t -p tcp "$ports"
fi

for path in /usr/local/bin/mastermahjong /etc/mastermahjong /var/lib/mastermahjong /var/lib/mastermahjong-acme \
            /etc/systemd/system/mastermahjong.service; do
  if [ -e "$path" ]; then restorecon -RF "$path"; fi
done
echo "SELinux module installed. Check with:"
echo "  semodule -l | grep mastermahjong"
echo "  ps -eZ | grep mastermahjong_t"
echo "  ausearch -m AVC -ts recent -c mastermahjong"
