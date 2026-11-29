# Samsung hardware experiments H1–H11

Isolated development test apps that answer the open platform questions before LORI TV implementation. Nothing here is production code: `apps/tv` and its build are untouched, the production identity `O12p0Tvvrb.LORITVProduction` is never used, and Phase 09B, 10A and 10B packages are not replaced.

Target: Samsung UE50M70HAUXXH, Tizen 10.0 (Chromium M130 per Samsung's Web Engine Specifications).

**Status: prepared, NOT EXECUTED.** Signing, installation on the TV and starting the lab server on the home network each need separate approval. Every "Observed" cell below is PENDING until a person runs the test on the TV.

## Parts

| File | Purpose |
|---|---|
| `app/` | Shared harness: `policy.js` (runtime meta CSP), `boot.js` (boot-time narrowing), `probes.js` (fetch, XHR, video and AVPlay probes with timings), `tests.js` (H1–H11), `harness.js` (D-pad UI, result rows, result upload), `style.css` |
| `build-stage.mjs` | Builds five unsigned stages (Narrow, Access, Wide, Storage and, since 2026-11-29, Launch) into the OS temp folder. The lab address goes only into those stages |
| `lab-server.mjs` | Test server bound to one address: synthetic media, a hanging endpoint, a slow endpoint, Xtream-style credentials, Basic auth, a results drop and a request log (`requests.jsonl`) with credentials redacted |
| `gen-media.mjs` | Synthetic media with local ffmpeg: 20 s VOD HLS, MP4, 60 s MPEG-TS, MP4 with two audio and one text track, HLS with two audio renditions and a WebVTT rendition |

## Test apps

| Variant | Application id | `config.xml` CSP (beyond `default-src 'none'`, `script/style/img/object-src 'self'`) | `<access>` | Privileges | Purpose |
|---|---|---|---|---|---|
| Narrow | `LoriXpN001.LORIExpNarrow` | `connect-src` and `media-src` A only | A only | `internet` | Today's production-style policy: does it bind AVPlay? Can a meta tag expand it? |
| Access | `LoriXpX001.LORIExpAccess` | `connect-src https: http:`, `media-src https: http:` | A only | `internet` | Isolates WARP `<access>` from CSP |
| Wide | `LoriXpW001.LORIExpWide` | Same as Access (the proposed ceiling) | `*`, subdomains | `internet`, `filesystem.read`, Samsung `widgetdata` | Runtime narrowing, LAN, TLS, release timing, hung prepare, Xtream, tracks, storage isolation |
| Storage | `LoriXpS001.LORIExpStorage` | `connect-src 'none'`, `media-src 'none'` | none | `keymanager`, Samsung `widgetdata` | Credential storage |

Origins used by the tests:
- **A**: `https://hls-test.onlinemenu.al/phase10a/v1/index.m3u8`, the already published Phase 10A feed. Read only; nothing is published.
- **B**: Apple's public BipBop gear1 HLS, the Phase 00 R8 reference. It is never in a narrow list.
- **L**: `http://<pc-lan-ip>:8090`, the lab server over plain HTTP.
- **LS**: `https://<pc-lan-ip>:8443`, the lab server with a self-signed certificate.

## Procedure (after approval)

1. `node experiments/samsung-h/gen-media.mjs --out <empty scratch folder>`
2. Create the self-signed certificate: `MSYS_NO_PATHCONV=1 openssl req -x509 -newkey rsa:2048 -nodes -days 30 -subj "/CN=lori-exp-lab" -keyout key.pem -out cert.pem`
3. `node experiments/samsung-h/build-stage.mjs --lab http://<pc-lan-ip>:8090 --lab-tls https://<pc-lan-ip>:8443`
4. **Approval needed:** sign each stage with the existing `LORI_TV_Development` profile (`tz pack-chain --proj-dir=<stage>`), then record each WGT's SHA-256.
5. **Approval needed:** start `lab-server.mjs --host <pc-lan-ip> …` on the home network. Windows may ask for a firewall rule; allow only private networks.
6. **Approval needed:** install the four test apps on the TV. Production, 09B, 10A and 10B stay installed and unchanged.
7. Run the tests in the order of the table below. Photograph each result screen. The Wide app also posts results to the lab server; the Narrow, Access and Storage apps may be blocked from doing so by design, so the photo is their record.
8. After the session: uninstall the four test apps, stop the lab server, and remove the firewall rule.

Rules while testing:
- Run one test at a time.
- If the screen freezes, write down the test id and leave with Samsung Home.
- Restart tests (H8-3, H9-3) need a full exit from the app (Back twice), then a relaunch.

## Experiments

Each row lists the configuration, the expectation, what would change in the architecture, and the security meaning. "Observed" is PENDING.

### H1 — Is AVPlay bound by the page CSP and `<access>`?

| Test | Config | Expected | Observed |
|---|---|---|---|
| H1-A | Narrow, Access, Wide: AVPlay plays A | READY and the clock advances (control) | PENDING |
| H1-B | Narrow: AVPlay plays B (not in CSP or `<access>`) | Unknown | PENDING |
| H1-B | Access: B allowed by CSP, not by `<access>` | Unknown | PENDING |
| H1-L | Narrow and Access: AVPlay plays L; compare with the lab request log | Unknown | PENDING |
| H1-R | Wide after H2-2 narrowing: AVPlay plays B | Unknown | PENDING |

- **Architecture impact:**
  - If AVPlay ignores CSP and `<access>`, media can never be restricted by policy, so origin control for playback must stay in the resolver (it already validates URLs and origins).
  - If AVPlay obeys the package policy but not a runtime meta, runtime narrowing protects fetches only.
- **Security:** an AVPlay that ignores policy means a compromised page could play any URL. The resolver allowlist becomes the only guard for media.

### H2 — What can a runtime meta CSP really do?

| Test | Config | Expected | Observed |
|---|---|---|---|
| H2-1 | Wide, before narrowing: fetch A, B and L | All load | PENDING |
| H2-2 | Wide: insert meta allowing A and L | A and L load; B blocked with a `connect-src` violation | PENDING |
| H2-3 | Wide: a second meta re-allowing B | B still blocked | PENDING |
| H2-4 | Wide: remove every meta element | B still blocked | PENDING |
| H2-5 | Wide, narrowed: XHR and HTML5 video to B | Both blocked | PENDING |
| H2-6/7 | Wide, reloaded with narrowing in `boot.js` | A and L load, B blocked | PENDING |
| H2-N1 | Narrow: fetch A and B | A loads; B blocked by `config.xml` CSP | PENDING |
| H2-N2 | Narrow: meta trying to allow B | B still blocked, A becomes blocked too | PENDING |

- **Architecture impact:** the "package ceiling plus runtime narrowing" design for user sources stands only if H2-2 through H2-7 and H2-N2 pass. If H2-N2 fails (a meta expands the policy), the package policy is not a ceiling and the design is rejected. If H2-2 or H2-7 fails, narrowing does not work and the fallback applies (public HTTPS only, or a per-host build).
- **Security:** a meta CSP can only add restrictions, never relax the package policy. The wider package ceiling is a real weakening for the time before narrowing is applied, and on any page that does not run `boot.js`. This needs a security review even if every test passes.

### H3 — What does `<access>` (WARP) control on Tizen 10?

| Test | Config | Expected | Observed |
|---|---|---|---|
| H3-1 | Access: fetch, XHR and video to B (CSP allows, `<access>` does not) | Unknown | PENDING |
| H3-2 | Access and Narrow: fetch L | Unknown; compare with the lab log | PENDING |

- **Architecture impact:** if `<access>` blocks requests, the Wide app's `<access origin="*">` is part of the weakening and must be justified. If it blocks nothing beyond CSP, CSP is the only effective control.

### H4 — Plain HTTP on the local network

| Test | Config | Expected | Observed |
|---|---|---|---|
| H4-1 | Wide: CORS fetch to `L/ping` | `ok` | PENDING |
| H4-2 | Wide: AVPlay HLS from L | Plays | PENDING |
| H4-3 | Wide: AVPlay MP4 from L | Plays | PENDING |

- **Architecture impact:** a failure (for example Chromium private-network checks) rules out LAN Jellyfin without HTTPS.
- **Security:** plain HTTP on the LAN exposes credentials and tokens to the home network. Allow it only for user-approved RFC 1918 hosts, and warn the user.

### H5 — HTTPS on the LAN with a self-signed certificate

| Test | Config | Expected | Observed |
|---|---|---|---|
| H5-1 | Wide: fetch `LS/ping` | Unknown (likely rejected) | PENDING |
| H5-2 | Wide: AVPlay HLS from LS | Unknown (likely error) | PENDING |

- **Architecture impact:** if rejected, LAN HTTPS needs a certificate the TV trusts; LORI must never offer a "trust anyway" bypass.

### H6 — Release timing

| Test | Config | Expected | Observed |
|---|---|---|---|
| H6-1 | Wide: 20 × play A, then Stop and Close | Every release reaches NONE; record stop and close times | PENDING |
| H6-2 | Wide: 20 × play L, then release | Same | PENDING |
| H6-3 | Wide: 20 × READY without play, then release | Same | PENDING |

- **Architecture impact:** sets the resolver's release bound. The 5 s proposal stands if p95 of stop plus close is well under 5 s; otherwise the budget is recalculated.

### H7 — Preparation that never settles

| Test | Config | Expected | Observed |
|---|---|---|---|
| H7-1 | Wide: open the hanging endpoint, prepare 5 s, then Close, then play A | Close reaches NONE and A plays | PENDING |
| H7-2 | Wide: hanging endpoint, wait 90 s | Unknown: does AVPlay fail on its own, and when? | PENDING |
| H7-3 | Wide: slow endpoint (25 s) | Unknown: ready late, or native timeout | PENDING |

- **Architecture impact:**
  - If H7-1 passes, the controller can close during a stuck prepare. This removes the A3 wedge, so the resolver can continue after a hang instead of stopping.
  - If Close fails or freezes, the A3 rule stays: stop the resolution and ask for an app restart.

### H8 — WidgetData secure storage

| Test | Config | Expected | Observed |
|---|---|---|---|
| H8-1 | Storage and Wide: API shape | `read`, `write`, `remove` present | PENDING |
| H8-2 | Storage: write a marker, read it back | Same value | PENDING |
| H8-3 | Storage: read after a full restart | Survives | PENDING |
| H8-4 | Storage: 20 000 and 20 001 characters | First accepted, second rejected | PENDING |
| H8-5 | Wide: read the Storage app's marker | Not readable (app-private) | PENDING |
| H8-6 | Storage: remove | Removed | PENDING |

- **Architecture impact:** if H8-2, H8-3 and H8-5 pass, WidgetData becomes the credential store, with only tokens kept and at most 20 000 characters.
- **Limit:** Samsung documents the data as encrypted, but not how or with which key. That stays a documented limitation.

### H9 — Tizen KeyManager

| Test | Config | Expected | Observed |
|---|---|---|---|
| H9-1 | Storage: API shape | `saveData`, `getData`, `removeData` | PENDING |
| H9-2 | Storage: save and read | Same value | PENDING |
| H9-3 | Storage: read after a full restart | Survives | PENDING |
| H9-4 | Storage: remove | Removed | PENDING |

- **Architecture impact:** this is the fallback store if WidgetData fails.
- **Package risk:** if the TV rejects the `keymanager` privilege at install time, rebuild Storage without it to finish H8, and record H9 as unavailable.

### H10 — Xtream-style sources

| Test | Config | Expected | Observed |
|---|---|---|---|
| H10-1 | Wide: credentials in the path, HLS | Plays | PENDING |
| H10-2 | Wide: credentials in the path, MPEG-TS over HTTP (a 60 s static file, not a true live stream) | Unknown | PENDING |
| H10-3 | Wide: wrong credentials | Controlled error, release reaches NONE | PENDING |
| H10-4 | Wide: `user:pass@host` URL | Unknown; the lab log shows 200 (Basic auth sent) or 401 | PENDING |
| H10-5 | Wide: credentials in the query string | Plays | PENDING |

- **Architecture impact:** decides which Xtream URL forms user scope supports, and whether raw TS needs its own format profile.
- **Security:** credential-bearing URLs must never be logged. The lab log redacts them; LORI must do the same.

### H11 — Audio and subtitle tracks

| Test | Config | Expected | Observed |
|---|---|---|---|
| H11-1 | Wide: HLS with two audio renditions and WebVTT | 2 audio and 1 text track listed; audio switch accepted; subtitle events | PENDING |
| H11-2 | Wide: MP4 with two audio tracks and `mov_text` | Same | PENDING |
| H11-3 | Wide: external SRT from the package on a LAN MP4 | Subtitle events | PENDING |

- **Architecture impact:** decides whether `tracks.ts` uses in-stream tracks, external subtitles, or both.
- **Media note:** the WebVTT rendition is written by `gen-media.mjs` directly, because the local ffmpeg could not mux it.

### S1 additions for Final-Spec-03 (2026-11-29)

| Test | App | Question | Observed |
|---|---|---|---|
| F1-1, F1-2 | Wide | Does AVPlay play Blender QuickTime `.mov` (H.264/AAC) from a public HTTPS host? | PENDING |
| F1-3 | Wide | Does AVPlay play `.mkv` (Sintel; the server ignores Range)? | PENDING |
| F2-1 | Wide | Does AVPlay follow Internet Archive's 302 to a `dn*.archive.org` mirror? | PENDING |
| F2-2 | Wide | NASA `~small.mp4`, direct HTTPS | PENDING |
| A1-1 / A1-2 | Wide | Static JSON on GitHub Pages is readable under CORS before narrowing, and blocked after H2-2 | PENDING |
| K1-1 | Wide, Storage | Does the Samsung IME Done key reach the page as keyCode 65376? | PENDING |
| S1-1 … S1-4 | Storage | IndexedDB: committed write, restart, power cycle, delete | PENDING |
| L1-1 … L1-4 | **Launch** | `getAppsInfo` and plain launch of Tubi, Plex, Samsung TV Plus | PENDING |
| L1-5 | Launch | Plex title payload via the undocumented `eden_resume` operation; disabled unless built with `--allow-eden-resume` after explicit approval | PENDING |

The fifth app, `LoriXpL001.LORIExpLaunch`, has no network (`connect-src 'none'`, `media-src 'none'`, no `<access>`) and only the `application.launch` and `application.info` privileges.

Host coverage: `tests/s1-additions.test.mjs`. The full procedure is in [SAMSUNG-HARDWARE-READINESS](SAMSUNG-HARDWARE-READINESS.md) §6.

## Decision record (fill in after the session)

| Question | Decision rule | Result |
|---|---|---|
| Formats (FR-P9) | From F1: MOV/MKV are added to `PlaybackSource.format` only if they play | PENDING |
| Internet Archive origin (DEC-29) | From F2-1: pin resolved mirrors at publish time if AVPlay follows the 302 | PENDING |
| Add-on transport (FR-A1) | From A1-1/A1-2 together with H2 | PENDING |
| IME Done (FR-S2) | From K1-1 | PENDING |
| Durable store (DEC-08) | From S1-1 … S1-3 | PENDING |
| Handoff (DEC-22) | From L1; payload use only if L1-5 is approved and succeeds | PENDING |
| User-source policy (D1) | Ceiling plus runtime narrowing only if H2 passes completely and security review accepts the ceiling; otherwise public HTTPS only, plus per-host builds | PENDING |
| Media origin control | From H1: whether policy or only the resolver can restrict AVPlay | PENDING |
| Release bound | From H6 p95 | PENDING |
| Stuck prepare | From H7-1 | PENDING |
| Credential store (D3) | WidgetData if H8 passes, else KeyManager if H9 passes, else no persistence | PENDING |
| Xtream forms | From H10 | PENDING |
| Tracks | From H11 | PENDING |
