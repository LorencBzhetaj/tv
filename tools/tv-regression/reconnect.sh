#!/bin/bash
# reconnect.sh : after an SDB drop, re-forward the running app's inspector (port saved by launch.sh) without relaunching.
set -e
: "${LORI_TV:?set LORI_TV=<tv-ip>:<sdb-port>}"
SDB="${LORI_SDB:-$HOME/.tizen-extension-platform/server/sdktools/data/tools/sdb.exe}"; PORT="${LORI_INSPECT_PORT:-9301}"
cd "$(dirname "$0")"
P=$(cat .inspector-remote-port)
"$SDB" connect "$LORI_TV" < /dev/null >/dev/null 2>&1 || true
"$SDB" -s "$LORI_TV" forward --remove "tcp:$PORT" < /dev/null >/dev/null 2>&1 || true; "$SDB" -s "$LORI_TV" forward "tcp:$PORT" "tcp:$P" < /dev/null >/dev/null
node cdp.mjs "$PORT" "document.getElementById('boot-status')?.dataset.state"
