#!/bin/bash
# launch.sh : debug-launch LORI TV Dev and forward its inspector to 127.0.0.1:${LORI_INSPECT_PORT:-9301}.
# The TV address comes from the environment (never committed): LORI_TV=<ip>:<port> bash launch.sh
set -e
: "${LORI_TV:?set LORI_TV=<tv-ip>:<sdb-port>}"
SDB="${LORI_SDB:-$HOME/.tizen-extension-platform/server/sdktools/data/tools/sdb.exe}"; PORT="${LORI_INSPECT_PORT:-9301}"; APP="${LORI_APP:-LoriDv0001.LORITVDev}"
cd "$(dirname "$0")"
"$SDB" connect "$LORI_TV" < /dev/null >/dev/null 2>&1 || true
"$SDB" -s "$LORI_TV" shell 0 kill "${APP%%.*}" < /dev/null >/dev/null 2>&1 || true; sleep 2
P=$(timeout 60 "$SDB" -s "$LORI_TV" shell 0 debug "$APP" < /dev/null 2>&1 | grep -o "port: [0-9]*" | grep -o "[0-9]*")
[ -n "$P" ] && echo "$P" > .inspector-remote-port
"$SDB" -s "$LORI_TV" forward --remove "tcp:$PORT" < /dev/null >/dev/null 2>&1 || true; "$SDB" -s "$LORI_TV" forward "tcp:$PORT" "tcp:$P" < /dev/null >/dev/null
for i in $(seq 1 30); do node cdp.mjs "$PORT" "document.getElementById('boot-status')?.dataset.state" 2>/dev/null | grep -q ready && break; sleep 1; done
echo "inspector on 127.0.0.1:$PORT at $(date -u +%H:%M:%SZ)"
