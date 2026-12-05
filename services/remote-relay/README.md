# LORI Remote relay (local prototype)

Pairs a phone (the `apps/remote` PWA) with one LORI TV and forwards validated remote commands to that TV over Server-Sent Events. `node:http` only, no dependencies, memory-only state. **Not deployed**: no VPS, no production network activation.

```
node services/remote-relay/bin/relay.mjs --port 8788            # http://127.0.0.1:8788/ serves the PWA
node --test services/remote-relay/tests/*.test.mjs
```

## Flow
1. TV `POST /api/v1/tv/register` gets a TV token and an 8-symbol code (5 min, single use). The TV shows the code and a QR of `<relay>/#pair=<code>`. The fragment never reaches server logs.
2. TV `POST /api/v1/tv/stream-ticket`, then `GET /api/v1/tv/events?ticket=…`: a single-use 30 s ticket, because a browser `EventSource` cannot send headers.
3. Phone `POST /api/v1/phone/pair {code, deviceName}` gets a *pending* session token. The TV receives `pair-request` (or sees it in `ready` if its stream opened later) and asks on screen.
4. TV `POST /api/v1/tv/decision {sessionId, allow}`. Only after Allow can the phone send commands (session: 8 h, absolute).
5. Phone `POST /api/v1/phone/command` → TV `command` event. TV `POST /api/v1/tv/revoke` ends one or all phones at once. The phone can `unpair`.

## Rules
- **Messages:** exact-shape schemas (`src/schema.mjs`): `nav` (up/down/left/right/ok/back/home), `playback` (play/pause/stop/seek ±1..3600 s/ch+/ch-), `search` (1–80 chars, no control or bidi characters), `send` (a catalog WorkKey only; URLs are refused). Search results going back to the phone carry titles only.
- **Scope:** a session belongs to one TV. Other TVs cannot see, decide or revoke it. Commands to a TV that is not listening are refused (409), never queued.
- **Secrets:** tokens are `<type>.<id>.<secret>`. Only SHA-256 of the secret is kept, and it is compared with `timingSafeEqual`. Codes are stored hashed and compared in constant time. The log shows event names only.
- **Limits:** per IP, 60 API calls (refilling 2/s); code submissions and registrations, 5/min per IP and 30 burst globally; per phone session, 20 burst (10/s); per TV, 30 burst. Plus caps on TVs, sessions per TV, listeners and streams; 4 KiB bodies; `application/json` only.
- **Browser hygiene:** the phone API refuses other origins. TV CORS is only for configured `--tv-origin` values. The PWA is served from a fixed file list with a strict CSP (`connect-src 'self'`, no inline script or style), `nosniff`, `DENY` framing and no referrer.
- **No outbound requests:** the relay never fetches anything, so it has no SSRF surface.

## Known limits
- Memory only: a restart drops all pairings.
- Single process: a multi-instance deployment needs shared state.
- Plain HTTP: put TLS in front before anything leaves loopback.
- Voice search uses the phone browser's Web Speech service, which may send audio to the browser vendor. The PWA says so when listening.

## Local ports
The local services listen on separate default ports, so they can run side by side:
- LORI Manager: 8787.
- Remote relay: 8788.
- Catalog API: 8789.

Each one accepts `--port`.
