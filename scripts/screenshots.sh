#!/usr/bin/env bash
# Regenerate docs/images/*.jpg and docs/arcade/cover.jpg.
# Starts a throw-away server on a free port, runs tools/screenshots.mjs
# (Node + Playwright with Chromium), then stops the server.
set -euo pipefail
cd "$(dirname "$0")/.."

BIN=${BIN:-bin/mastermahjong}
PORT=${PORT:-18086}
DATA=$(mktemp -d)
trap 'kill "${PID:-}" 2>/dev/null || true; rm -rf "$DATA"' EXIT

[ -x "$BIN" ] || go build -o "$BIN" ./cmd/mastermahjong
"$BIN" -listen 127.0.0.1 -port "$PORT" -data-dir "$DATA" -static-dir web >"$DATA/server.log" 2>&1 &
PID=$!
for _ in $(seq 50); do
  curl -fsS "http://127.0.0.1:$PORT/healthz" >/dev/null 2>&1 && break
  sleep 0.2
done
node tools/screenshots.mjs "http://127.0.0.1:$PORT" docs/images
