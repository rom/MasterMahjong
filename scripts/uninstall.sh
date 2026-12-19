#!/usr/bin/env bash
# Removes the Master Mahjong service installed by scripts/install.sh.
#
# Usage: sudo scripts/uninstall.sh [-p]
#   -p   purge: also remove /etc/mastermahjong, /var/lib/mastermahjong (the top
#        10 tables), the ACME webroot, the Let's Encrypt deploy hook and the user
set -euo pipefail
[ "$(id -u)" -eq 0 ] || { echo "run as root (sudo)" >&2; exit 1; }
purge=0
while getopts "ph" o; do
  case "$o" in
    p) purge=1 ;;
    *) sed -n '2,7p' "$0"; exit 1 ;;
  esac
done

systemctl disable --now mastermahjong.service mastermahjong-certs-reload.path 2>/dev/null || true
for u in mastermahjong.service mastermahjong-certs-reload.path mastermahjong-certs-reload.service; do
  rm -f "/etc/systemd/system/$u"
done
rm -rf /etc/systemd/system/mastermahjong.service.d
systemctl daemon-reload
rm -f /usr/local/bin/mastermahjong
rm -rf /usr/local/share/doc/mastermahjong
if command -v semodule >/dev/null && grep -q '^mastermahjong' <<<"$(semodule -l 2>/dev/null)"; then
  semodule -r mastermahjong || true
fi
if [ -f /etc/apparmor.d/usr.local.bin.mastermahjong ]; then
  apparmor_parser -R /etc/apparmor.d/usr.local.bin.mastermahjong 2>/dev/null || true
  rm -f /etc/apparmor.d/usr.local.bin.mastermahjong
fi
if [ "$purge" -eq 1 ]; then
  rm -rf /etc/mastermahjong /var/lib/mastermahjong /var/lib/mastermahjong-acme
  rm -f /etc/letsencrypt/renewal-hooks/deploy/mastermahjong.sh
  if getent passwd mastermahjong >/dev/null 2>&1; then userdel mastermahjong || true; fi
  echo "Uninstalled and purged."
else
  echo "Uninstalled. Configuration (/etc/mastermahjong) and scores (/var/lib/mastermahjong) were kept; use -p to purge."
fi
