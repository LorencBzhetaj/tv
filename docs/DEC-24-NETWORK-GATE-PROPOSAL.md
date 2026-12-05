# DEC-24 — network gate proposal for LORI TV Dev (for approval; nothing is active)

Production (`O12p0Tvvrb.LORITVProduction`) stays fully closed: no privileges, `connect-src 'none'`, `media-src 'none'`. This proposal changes only the **development identity** (`LoriDv0001.LORITVDev`), and only after approval.

## 1. Exact manifest delta (dev identity)
| Item | Today | Proposed | Why |
|---|---|---|---|
| Privilege | — | `http://tizen.org/privilege/internet` | Required for any network access |
| `connect-src` | `'none'` | `https://<catalog-host>` `wss://<catalog-host>` | Signed catalog, freshness and Remote relay (DEC-19 host; one origin) |
| `img-src` | `'self'` | `'self' https://<catalog-host>` | TMDB posters, backdrops and stills through the catalog API image proxy (metadata only); `image.tmdb.org` is **not** listed (see §1a) |
| `media-src` | `'self'` | `'self'` plus each rights-approved media origin | HTML5 fallback only; AVPlay ignores CSP (S1 H1/H3) |
| `<access origin>` | none | the same origins, `subdomains="false"` | Tizen WARP list; not a player boundary either |

`<catalog-host>` is the DEC-19 choice. No wildcard origins are proposed. Internet Archive needs one decision (§4).

### 1a. Dynamic catalog (services/catalog-api + `content/catalog-client.ts`, 2026-12-05; nothing active)
The dynamic catalog needs **one origin**, the catalog host, for both JSON and images. The exact delta for the dev identity `config.xml` is:

```xml
<tizen:privilege name="http://tizen.org/privilege/internet"/>
<access origin="https://<catalog-host>" subdomains="false"/>
<tizen:content-security-policy>default-src 'none'; script-src 'self'; style-src 'self'; connect-src https://<catalog-host> wss://<catalog-host>; img-src 'self' https://<catalog-host>; media-src 'self'; font-src 'self'</tizen:content-security-policy>
```

- Only `connect-src` and `img-src` change for the catalog. The remaining CSP directives stay exactly as they are in the dev `config.xml` today; the line above shows only where the catalog origin goes.
- `connect-src` covers `GET /v1/rows`, `/v1/rows/<id>`, `/v1/search`, `/v1/title/<key>`, `/v1/title/<key>/season/<n>` and `/v1/manifest` (the signed update feed).
- `img-src` covers `GET /v1/image/<w185|w300|w342|w780>/<file>`. The API fetches from the fixed TMDB image CDN, with no redirects, and checks size and magic bytes.
- `wss://` is listed only for the Remote relay (DEC-19). The catalog itself does not use it.
- The transport exists but is **not wired**: `apps/tv/src/content/catalog-transport.ts`.
  - Requests: pinned origin, GET only, the client's own path shapes, `credentials: 'omit'`, `redirect: 'error'`, `no-referrer`, a timeout, JSON content type and a bounded body.
  - Like media-preflight, it takes the build's `gateOpen()`: while the gate is closed, no request is made.
- Still needed at activation:
  - the catalog host (DEC-19);
  - an approved DEC-10 anchor in the dev trust anchors;
  - an entry-point wiring change, made by the owner of `main-dev.ts` and `screens.ts`.
- Until then, the client's signed-feed check fails closed and the bundled 103-title TMDB part is shown.
- Production (`O12p0Tvvrb.LORITVProduction`) is unchanged: `connect-src 'none'`.

## 2. What is enforced, and by what
| Path | Who fetches | Enforced by | Strength |
|---|---|---|---|
| Catalog, relay, TMDB images | Web engine (`fetch`, WebSocket, `<img>`) | CSP `connect-src` / `img-src` plus the in-app checks | **Enforced:** the engine refuses other origins |
| Media entry URL | AVPlay (native) | `withPreflight`: origin, userinfo, revocation; the final URL after redirects is what AVPlay opens | Enforced at open |
| HLS children at start (variants, renditions, segments, keys, init maps) | AVPlay | Preflight: every child of the master and one level of media playlists | Enforced at open |
| HLS playlists that **change after start** (live) | AVPlay | `createLiveWatchdog`: re-check every 15 s; violation → player released, user told | **Detect and stop only.** Up to ~15 s of off-policy fetches remain possible between checks |
| Redirects issued later (per-segment 302s) | AVPlay | Not visible to the app | **Not enforceable in-app** |
| Lane B user sources (M3U/Xtream) | AVPlay | Source gate plus preflight plus watchdog, with the origins the user added | Same limits; user-chosen origins cannot appear in a static CSP |

**Conclusion:** preflight plus watchdog is a policy check, **not** a native-player network boundary. There are two ways to make HLS enforcement preventive rather than detective. Both need approval:
1. **MSE playback for gated HLS.** The app itself fetches every playlist, segment and key (`fetch`, so CSP `connect-src` binds) and feeds the native decoder through MediaSource. Every request passes the in-app check first.
   - Cost: a JS HLS demux path that must be verified on the TV.
   - Cost: Lane B arbitrary origins would need `connect-src` per source, which a static manifest cannot hold.
   - So this works for Lane A (fixed, reviewed origins) only.
2. **A policy proxy on the DEC-19 host.** AVPlay fetches only from the proxy, and the proxy checks each request.
   - Cost: all video bandwidth goes through the host (not "low-cost"). Rights and terms of each source must allow proxying.

**Recommendation:**
- Lane A HLS: approve option 1 (MSE), after a TV feasibility check.
- Lane A MP4 (single file, final URL pinned): keep AVPlay plus preflight.
- Lane B: accept detect-and-stop as the documented residual risk, because the user chose those sources.

## 3. Verified by tests (host)
- **Gate closed:** no request is made, and remote URLs are refused before the player opens them.
- **Redirects:** checked as the entry URL and the final URL; refused when they lead to an unapproved origin or a revoked URL.
- **HLS at start:** master, variant, rendition, key and init-map children are checked.
- **Bounds:** playlist size, child count and variant limits, plus a timeout.
- **Credentials:** omitted from requests; URLs never appear in errors.
- **Live:** a playlist that later points off-policy stops playback; a 503 does not.

## 4. Decision needed: Internet Archive redirect hosts
`archive.org/download/...` redirects to a storage node such as `iaNNNNNN.us.archive.org`, a different origin each time. Exact-origin policy refuses it (`REDIRECT_ORIGIN`). Options:
- **(a)** approve a single suffix rule `*.us.archive.org` for Lane A only. It is the same rights holder, and the redirect is checked as such.
- **(b)** list each storage node per item at publish time. This breaks when IA moves files.
- **(c)** prefer NASA/Blender direct MP4 origins.

**Recommendation:** (a).

## 5. Acceptance before activation
1. User approval of this delta and §4.
2. A TV run on the dev identity covering:
   - catalog fetch and signature verification;
   - a redirecting MP4;
   - an HLS VOD;
   - a live HLS with a changed playlist, where the watchdog must stop it;
   - Lane B with the user's own source.
3. A regression of the full dev suite on that build.
4. The production gate (S11) is a separate review.

## 6. LORI Remote relay: manifest delta (proposal only; nothing is active)
The relay prototype (`services/remote-relay`, phone PWA `apps/remote`, TV client `apps/tv/src/remote/`) runs only on a local machine today. The TV build is unchanged: the relay client is **not in the production bundle** and **not in the default dev bundle** (a test checks both `app.js` files). It is bundled only when the dev stage is built with `LORI_REMOTE_RELAY=<origin>`. Even then it cannot connect, because the dev CSP stays `connect-src 'none'`.

To let the **dev identity** (`LoriDv0001.LORITVDev`) reach a relay, after approval:

| Item | Today | Needed for the relay | Notes |
|---|---|---|---|
| Privilege | — | `http://tizen.org/privilege/internet` | Same privilege as §1; no extra one |
| `connect-src` | `'none'` | `https://<relay-host>` | `fetch` for the JSON API and `EventSource` (SSE) for delivery. **No `wss:`** is needed: the client uses SSE plus POST. If the relay shares the DEC-19 catalog host, this is the same single origin as §1 |
| `<access origin>` | none | `https://<relay-host>` with `subdomains="false"` | Tizen WARP list |
| Optional key | — | `ColorF2Yellow` (tv.inputdevice, already granted) | Yellow opens "Pair phone" on the TV |
| Build flag | empty | `LORI_REMOTE_RELAY=https://<relay-host>` | `build-dev-stage.mjs` accepts https, or loopback http for local tests only |

The relay itself needs, at deployment time (a separate approval; **no VPS change has been made**):
- TLS in front of it (the bundled server speaks plain HTTP on 127.0.0.1 by default);
- `--tv-origin` set to the TV app's request origin, which must first be **observed on the TV** (a packaged Tizen app may send `Origin: null` or a `file://` origin: not verified). CORS is not the security boundary (bearer tokens are);
- `--public-origin https://<relay-host>`, so the phone API's same-origin check matches;
- `trustProxy` only behind a known reverse proxy (per-IP limits otherwise use the socket address).

Production (`O12p0Tvvrb.LORITVProduction`) stays fully closed: no relay origin, no internet privilege, `connect-src 'none'`.

**Acceptance before activation:** user approval of this delta and the relay host; a TV run on the dev identity covering pair (code and QR), deny, revoke, D-pad, playback keys, search results on the phone, Send to TV with its on-screen confirmation, a kids profile (no results, no Send), and loss of network (stream reconnects with a new ticket).
