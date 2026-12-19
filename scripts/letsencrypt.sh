#!/usr/bin/env bash
# Gets a Let's Encrypt certificate for Master Mahjong and installs a deploy
# hook that copies renewed certificates and reloads the server.
#
# Usage: sudo scripts/letsencrypt.sh -d DOMAIN [-d DOMAIN]... [-m EMAIL] [options]
#   -d DOMAIN  domain name, repeatable (the first one names the certificate)
#   -m EMAIL   account e-mail for expiry notices (recommended)
#   -w DIR     webroot for the HTTP-01 challenge   (default: /var/lib/mastermahjong-acme)
#              Master Mahjong serves it itself on its redirect port:
#                "tls": {"redirectPort": 80, "acmeWebroot": DIR}
#   -S         standalone mode instead: certbot listens on port 80 itself
#              (use when the server is not running or port 80 is free)
#   -t DIR     where the server reads the certificate (default: /etc/mastermahjong/tls)
#   -s         use the Let's Encrypt staging environment (for testing)
#   -r         only (re)install the deploy hook, request nothing
#
# certbot is used when installed, otherwise acme.sh. Renewal runs from their
# own timers; the deploy hook copies the files atomically and sends SIGHUP
# (systemctl reload mastermahjong), which reloads the certificate without
# dropping connections.
set -euo pipefail

domains=() email="" webroot=/var/lib/mastermahjong-acme standalone=0
target=/etc/mastermahjong/tls staging=0 hook_only=0
while getopts "d:m:w:St:srh" o; do
  case "$o" in
    d) domains+=("$OPTARG") ;;
    m) email=$OPTARG ;;
    w) webroot=$OPTARG ;;
    S) standalone=1 ;;
    t) target=$OPTARG ;;
    s) staging=1 ;;
    r) hook_only=1 ;;
    *) sed -n '2,22p' "$0"; exit 1 ;;
  esac
done
[ "$(id -u)" -eq 0 ] || { echo "run as root (sudo)" >&2; exit 1; }
[ ${#domains[@]} -gt 0 ] || { echo "at least one -d DOMAIN is required" >&2; exit 1; }
name_re='^([A-Za-z0-9]([A-Za-z0-9-]{0,61}[A-Za-z0-9])?\.)+[A-Za-z]{2,63}$'
for d in "${domains[@]}"; do [[ "$d" =~ $name_re ]] || { echo "invalid domain: $d" >&2; exit 1; }; done
if [ -n "$email" ] && ! [[ "$email" =~ ^[^[:space:]@]+@[^[:space:]@]+$ ]]; then echo "invalid e-mail: $email" >&2; exit 1; fi
name=${domains[0]}

grp=root
if getent group mastermahjong >/dev/null 2>&1; then grp=mastermahjong; fi
install -d -m 0750 -g "$grp" "$target"

# deploy hook: copies the renewed certificate atomically and reloads the server
hook=/etc/letsencrypt/renewal-hooks/deploy/mastermahjong.sh
install -d /etc/letsencrypt/renewal-hooks/deploy
cat > "$hook" <<HOOK
#!/bin/sh
# Installed by Master Mahjong scripts/letsencrypt.sh
set -e
live=/etc/letsencrypt/live/$name
[ -n "\${RENEWED_LINEAGE:-}" ] && [ "\$RENEWED_LINEAGE" != "\$live" ] && exit 0
umask 077
install -m 0644 "\$live/fullchain.pem" "$target/fullchain.pem.new"
install -m 0640 -g "$grp" "\$live/privkey.pem" "$target/privkey.pem.new"
mv -f "$target/privkey.pem.new" "$target/privkey.pem"
mv -f "$target/fullchain.pem.new" "$target/fullchain.pem"
if command -v restorecon >/dev/null 2>&1; then restorecon -R "$target" || true; fi
systemctl reload mastermahjong.service 2>/dev/null || pkill -HUP -x mastermahjong || true
HOOK
chmod 0755 "$hook"
echo "deploy hook installed: $hook"
if [ "$hook_only" -eq 1 ]; then exit 0; fi

dargs=()
for d in "${domains[@]}"; do dargs+=(-d "$d"); done
echo "requesting a certificate for: ${domains[*]}"
if [ "$standalone" -eq 0 ]; then
  install -d -m 0755 "$webroot/.well-known/acme-challenge"
  if command -v restorecon >/dev/null 2>&1; then restorecon -R "$webroot" || true; fi
fi

if command -v certbot >/dev/null; then
  args=(certonly --non-interactive --agree-tos --keep-until-expiring --expand --cert-name "$name" --key-type ecdsa "${dargs[@]}")
  if [ -n "$email" ]; then args+=(-m "$email"); else args+=(--register-unsafely-without-email); fi
  if [ "$staging" -eq 1 ]; then args+=(--staging); fi
  if [ "$standalone" -eq 1 ]; then args+=(--standalone --preferred-challenges http)
  else args+=(--webroot -w "$webroot"); fi
  certbot "${args[@]}"
  RENEWED_LINEAGE=/etc/letsencrypt/live/$name "$hook"
  echo "Renewal runs from certbot's systemd timer or cron job; the deploy hook reloads the server."
elif command -v acme.sh >/dev/null || [ -x "$HOME/.acme.sh/acme.sh" ]; then
  acme=$(command -v acme.sh || echo "$HOME/.acme.sh/acme.sh")
  args=(--issue "${dargs[@]}" --keylength ec-256 --server letsencrypt)
  if [ "$staging" -eq 1 ]; then args+=(--staging); fi
  if [ "$standalone" -eq 1 ]; then args+=(--standalone); else args+=(-w "$webroot"); fi
  if [ -n "$email" ]; then "$acme" --register-account -m "$email" --server letsencrypt || true; fi
  rc=0
  "$acme" "${args[@]}" || rc=$?
  if [ "$rc" -ne 0 ] && [ "$rc" -ne 2 ]; then exit "$rc"; fi # 2 = not due for renewal
  "$acme" --install-cert -d "$name" --ecc \
    --fullchain-file "$target/fullchain.pem" --key-file "$target/privkey.pem" \
    --reloadcmd "chgrp $grp $target/privkey.pem; chmod 0640 $target/privkey.pem; systemctl reload mastermahjong.service || pkill -HUP -x mastermahjong"
else
  echo "neither certbot nor acme.sh found; install one of them (e.g. apt install certbot)" >&2
  exit 1
fi

cat <<MSG

Certificate installed in $target. In /etc/mastermahjong/config.json set:
  "port": 443,
  "tls": { "cert": "$target/fullchain.pem", "key": "$target/privkey.pem",
           "redirectPort": 80, "acmeWebroot": "$webroot", "hsts": true }
then allow the ports in mastermahjong.service (systemctl edit mastermahjong):
  CapabilityBoundingSet=CAP_NET_BIND_SERVICE
  AmbientCapabilities=CAP_NET_BIND_SERVICE
  PrivateUsers=no
  SocketBindAllow=tcp:443
  SocketBindAllow=tcp:80
and enable the reload watcher:  systemctl enable --now mastermahjong-certs-reload.path
MSG
