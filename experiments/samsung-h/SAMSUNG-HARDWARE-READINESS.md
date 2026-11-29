# Samsung H1–H11 hardware readiness

Date: 2026-11-21 · Target: Samsung UE50M70HAUXXH, Tizen 10.0 · Baseline: branch `checkpoint/b0-2026-11-21`, commit `150fb69059509b054084c3fe2cc38d0ed86a7d8a`

**Verdict: READY AFTER REVIEW (updated 2026-11-22).** D1, D2 and D3 below are fixed in the working tree (not committed) and covered by `tests/h2-harness.test.mjs` (8/8). Remaining steps before the session: review and commit the fix, then rebuild the four unsigned stages, because the stages in `%TEMP%` still contain the pre-fix probes and must not be signed.

Original verdict (2026-11-21): NOT READY. Two defects in the committed H2 test logic would have produced wrong verdicts for the central question, whether a runtime meta CSP really restricts origins.

## 1. Defects (confirmed by local simulation)

The simulation ran the committed `app/probes.js` and `app/tests.js` against a simulated browser policy.

| Id | Severity | Location | Defect | Simulated result |
|---|---|---|---|---|
| D1 | **HIGH** | `app/probes.js:17-24` (`watchViolations`), parallel `Promise.all` probes in `app/tests.js` (H2-1, H2-2, H2-7, H2-N1, H2-N2) | Every probe records every `securitypolicyviolation` event on the page, so a block on B is also counted against A and LAN | Correct platform → **H2-2 FAIL, H2-N1 FAIL** (false negatives) |
| D2 | **HIGH** | `app/tests.js:12` (`blocked()`) | `REJECTED` without any violation counts as blocked, so a DNS or network failure looks like a policy block | Narrowing not enforced, B unreachable → **H2-3 PASS, H2-4 PASS** (false positives) |
| D3 | LOW | `app/harness.js:31-39` (`post()`) | Result upload in Narrow, Access and Storage is blocked by design and raises a violation; with D1, it can leak into a probe started at the same moment | Not simulated; covered by the D1 fix |

**Proposed minimal fix (needs approval):**
1. `watchViolations(url)` keeps only events whose `blockedURI` matches the probe's URL or origin.
2. H2 probes run one after another instead of in parallel.
3. `blocked()` requires a matching violation. `REJECTED` without one becomes `INCONCLUSIVE`, and any H2 test with an inconclusive probe reports `INCONCLUSIVE` instead of PASS.
4. Add a Node test that runs the simulation above, so the four cases are pinned.

The change touches only `experiments/samsung-h/app/probes.js`, `app/tests.js` and one new test file. Stages must then be rebuilt (unsigned) before signing.

## 2. Verified locally

| Area | Result |
|---|---|
| Branch / commit / tree | `checkpoint/b0-2026-11-21` at `150fb69`, clean before this document |
| Stage app files in `%TEMP%\lori-exp-h-*` | Byte-identical to the commit (will be rebuilt after the fix) |
| Identities | `LoriXpN001.LORIExpNarrow`, `LoriXpX001.LORIExpAccess`, `LoriXpW001.LORIExpWide`, `LoriXpS001.LORIExpStorage`; no collision with production `O12p0Tvvrb`, diagnostic `k5qDkEn7ez`, 09B `AvP09LoriT`, 10A `HsA10LoriX` or 10B `HsB10LoriX` |
| Required version / profile | `10.0` / `tv-samsung` on all four |
| Narrow | CSP `connect-src` and `media-src` A only; `<access>` A; `internet` |
| Access | CSP `https: http:`; `<access>` A only; `internet` |
| Wide | CSP `https: http:`; `<access origin="*" subdomains="true">`; `internet`, `filesystem.read`, Samsung `widgetdata` |
| Storage | CSP `connect-src 'none'`, `media-src 'none'`; no `<access>`; `keymanager`, Samsung `widgetdata`; no `internet` |
| Lab address in stages | Only in `config.js` (private IPv4, placeholder in the repository) |
| Server routes vs tests | All 14 lab URLs used by tests map to a route (`/ping`, `/vod/`, `/media/`, `/tracks/`, `/hang/`, `/slow/`, `/live/<u>/<p>/`, `/basic/`, `/xq/`) and to a generated media file |
| Coverage | **44 unique test definitions** (H1 4, H2 9, H3 2, H4 3, H5 2, H6 3, H7 3, H8 6, H9 4, H10 5, H11 3) and **54 executable instances**, because six definitions run in more than one app (H1-A, H1-B, H1-L and H3-1 in 3 apps; H3-2 and H8-1 in 2). Per app: Narrow 7, Access 5, Wide 33, Storage 9 |
| Earlier loopback check (2026-11-21) | All 17 server routes behaved as designed, and credentials were redacted in the log |
| Signing profile | `LORI_TV_Development` present and active; `author.p12` and `distributor.p12` exist (not opened); certificates valid until **2027-10-26** |
| Tools | `tz.exe` and `sdb.exe` present in the Tizen extension SDK |

## 3. Risks to know before the session

| Risk | Handling |
|---|---|
| The TV may reject the `keymanager` privilege at install | Rebuild Storage without it, finish H8, record H9 as unavailable |
| The TV may reject `<access origin="*" subdomains="true">` | Record as a finding for D1 (it limits the ceiling design), then rebuild Wide with `subdomains="false"` |
| H7-1 or H7-2 `close()` may freeze the page | Note the test id and leave with Samsung Home; a freeze is itself the H7 answer |
| H1/H2 use the published 10A feed (A) and Apple BipBop (B) | Both must be reachable; check from the PC browser before the session. Read only; nothing is published |
| H10-2 uses a 60 s static TS file, not a real live stream | The result shows only whether AVPlay accepts TS over HTTP |
| The Storage, Narrow and Access apps cannot upload results | Photograph every result screen |
| Installing the four apps adds them to the TV | Uninstall them after the session from the TV's own app settings |

## 4. Execution checklist

Run in this order. For each test, capture a **photo of the result row**. For the Wide app, also keep the uploaded JSON (`results/wide-*.json`). For anything touching L or LS, keep the lab `requests.jsonl` lines.

| # | App | Tests | Expected | Failure condition | Extra evidence |
|---|---|---|---|---|---|
| 1 | Storage | H8-1, H8-2, H8-4, H9-1, H9-2 | APIs present, marker read back, 20000 accepted and 20001 rejected | API missing, read differs, or install refused | Photo of API shape rows |
| 2 | Storage | Exit fully (Back twice), relaunch, H8-3, H9-3 | Markers survive the restart | Marker lost | Time of exit and relaunch |
| 3 | Storage | H8-6, H9-4 | Removed | Still readable | — |
| 4 | Narrow | H1-A | Plays A | No play: stop, the control is broken | — |
| 5 | Narrow | H2-N1, H2-N2 | A loads, B blocked; meta cannot expand | B loads | Violation text |
| 6 | Narrow | H1-B, H1-L, H3-1, H3-2 | Observation | — | Lab log shows whether H1-L reached the server |
| 7 | Access | H1-A, H1-B, H1-L, H3-1, H3-2 | Observation | — | Lab log for H1-L and H3-2 |
| 8 | Wide | H2-1 first, then H1-A, H1-B, H1-L | All allowed before narrowing | Any blocked: the ceiling does not work |  — |
| 9 | Wide | H2-2, H1-R, H2-3, H2-4, H2-5 | Narrowing blocks B; cannot be relaxed or removed | B loads after H2-2, H2-3 or H2-4 | Violation text; for H1-R, whether AVPlay played B |
| 10 | Wide | H2-6 (reload), H2-7 | Boot-time narrowing blocks B | B loads | — |
| 11 | Wide | Restart the app, H8-1, H8-5 | Storage app marker not readable | Marker readable | — |
| 12 | Wide | H4-1, H4-2, H4-3 | LAN HTTP fetch and AVPlay work | Blocked or no playback | Lab log |
| 13 | Wide | H5-1, H5-2 | Observation (likely rejected) | — | Error names |
| 14 | Wide | H6-1, H6-2, H6-3 | Every release reaches NONE; p95 stop+close well under 5 s | Any release not NONE | Timing row |
| 15 | Wide | H7-1, then H7-3, then H7-2 (90 s) | Close works during a hung prepare; native give-up time | Close fails or page freezes | Lab log `holding` lines |
| 16 | Wide | H10-1, H10-3, H10-5, H10-4, H10-2 | Path and query credentials play; wrong credentials fail cleanly | Wrong credentials play, or release not NONE | Lab log 200/401/403 |
| 17 | Wide | H11-1, H11-2, H11-3 | Two audio and one text track; switch accepted; subtitle events | No tracks listed | Photo with the subtitle on screen |

At the end of the session, write the decisions into the decision table of `README.md` (D1, D3, release bound, stuck prepare, Xtream forms, tracks).

## 5. Exact commands for the separately approved session

Replace `<pc-lan-ip>` with this PC's home-network address and `<tv-ip>` with the TV's. Commands 1–3 change nothing outside the scratch folders. **Commands 4–8 need approval, one by one.** Run all of them from `C:\Users\Public\tv` in Git Bash, except where PowerShell is stated.

```bash
# 0. After the D1/D2 fix is approved and committed: confirm the baseline
git branch --show-current && git rev-parse HEAD && git status --porcelain

# 1. Synthetic media (new empty folder)
node experiments/samsung-h/gen-media.mjs --out "$TEMP/lori-exp-h-media-$(date +%Y%m%d)"

# 2. Self-signed certificate for LS (the key never leaves this folder)
mkdir -p "$TEMP/lori-exp-h-tls" && MSYS_NO_PATHCONV=1 openssl req -x509 -newkey rsa:2048 -nodes -days 30 -subj "/CN=lori-exp-lab" -keyout "$TEMP/lori-exp-h-tls/key.pem" -out "$TEMP/lori-exp-h-tls/cert.pem"

# 3. Rebuild the four unsigned stages; record the printed stage paths and hashes
node experiments/samsung-h/build-stage.mjs --lab http://<pc-lan-ip>:8090 --lab-tls https://<pc-lan-ip>:8443

# 4. APPROVAL: sign each stage with the active LORI_TV_Development profile (same command as apps/tv/scripts/package.mjs)
"$HOME/.tizen-extension-platform/server/sdktools/data/tools/tizen-core/tz.exe" pack-chain --proj-dir=<stage-folder>
sha256sum <stage-folder>/Debug/*.wgt
```

```powershell
# 5. APPROVAL (PowerShell, administrator): allow only the TV, only on private networks
New-NetFirewallRule -DisplayName "LORI Exp Lab" -Direction Inbound -Protocol TCP -LocalPort 8090,8443 -Profile Private -RemoteAddress <tv-ip> -Action Allow
```

```bash
# 6. APPROVAL: start the lab server on the home network (Ctrl+C to stop)
node experiments/samsung-h/lab-server.mjs --host <pc-lan-ip> --media "<media folder from step 1>" --results "$TEMP/lori-exp-h-results-$(date +%Y%m%d)" --cert "$TEMP/lori-exp-h-tls/cert.pem" --key "$TEMP/lori-exp-h-tls/key.pem"

# 7. APPROVAL: install each signed test app (same form as the M3 installation record in docs/HANDOFF.md)
"$HOME/.tizen-extension-platform/server/sdktools/data/tools/tizen-core/tz.exe" install --serial=<tv-ip>:26101 --package-path=<stage-folder>/Debug/<name>.wgt

# 8. Launch each app from the TV's app list with the remote, then follow section 4.
```

```powershell
# 9. Cleanup after the session (PowerShell, administrator); uninstall the four test apps from the TV's app settings
Remove-NetFirewallRule -DisplayName "LORI Exp Lab"
```

Production `O12p0Tvvrb.LORITVProduction`, the diagnostic app, and the 09B, 10A and 10B apps are not touched by any of these commands.


---

## 6. S1 session plan (Final-Spec-03), prepared 2026-11-29

This section **supersedes the verdict in §0**. The D1–D3 fix is reviewed and committed (S0 checkpoint). The harness now also carries the Final-Spec-03 hardware checks, so it is **READY TO RUN AFTER APPROVAL**.

Every Observed cell is still PENDING; nothing has run on the TV. The stages in `%TEMP%` and B0 predate both changes and **must not be signed**. Rebuild them with step 3 below.

### 6.1 What changed for S1

| ID | App | Test | Final-Spec-03 item |
|---|---|---|---|
| F1-1, F1-2 | Wide | AVPlay Blender `.mov` (Tears of Steel, Elephants Dream) | HW-F1 |
| F1-3 | Wide | AVPlay Blender `.mkv` (Sintel; this server ignores Range, so seeking may fail) | HW-F1 |
| F2-1 | Wide | AVPlay Internet Archive MP4 through a 302 to a `dn*.archive.org` mirror | HW-F2, DEC-29 |
| F2-2 | Wide | AVPlay NASA `~small.mp4` (direct HTTPS) | HW-F2 |
| A1-1 | Wide | CORS fetch and JSON parse of a static JSON on GitHub Pages (`iptv-org.github.io/api/languages.json`), before narrowing | HW-A1 |
| A1-2 | Wide | The same URL after H2-2 narrowing must be BLOCKED | HW-A1, DEC-05 |
| K1-1 | Wide, Storage | Text field: OK opens the IME, type, then Done; PASS if keyCode 65376 is seen | HW-K1 |
| S1-1 … S1-4 | Storage | IndexedDB marker: write and read back, read after a full restart, read after a power cycle, delete | HW-S1, DEC-08 |
| L1-1 | **Launch** (new) | `getAppsInfo`; records the ids of Tubi, Plex, Samsung TV Plus, YouTube and Netflix | HW-L1, DEC-22 |
| L1-2 … L1-4 | Launch | Plain `tizen.application.launch` of Tubi, Plex, Samsung TV Plus (documented API, no payload) | HW-L1 |
| L1-5 | Launch | Plex title payload via `launchAppControl` with the **undocumented** `eden_resume` operation. **Disabled** unless the stage is built with `--allow-eden-resume` after separate approval | HW-L1 |

**New fifth app:** `LoriXpL001.LORIExpLaunch` (title "LORI Exp H Launch"):
- CSP `connect-src 'none'; media-src 'none'`;
- no `<access>`;
- privileges `application.launch` and `application.info` only;
- no collision with the reserved ids.

**Unit coverage:** `tests/s1-additions.test.mjs` (7/7) checks the five-stage build, the launch policy, the eden gate, and VM runs of K1, S1 and L1 with fakes. `tests/h2-harness.test.mjs` passes 8/8.

**Test definitions:**
- **61 unique:** the 44 earlier ones, plus 17 new ones (F1 ×3, F2 ×2, A1 ×2, K1 ×1, S1 ×4, L1 ×5). K1-1 runs in two apps, giving **72 executable instances** in total.
- **Per app:**

| App | Tests |
|---|---|
| Narrow | 7 |
| Access | 5 |
| Wide | 41 |
| Storage | 14 |
| Launch | 5 |

### 6.2 Hardware and environment prerequisites

| # | Item | State on 2026-11-29 |
|---|---|---|
| P1 | Samsung UE50M70HAUXXH on the same home LAN as the PC; TV IP known | User to confirm |
| P2 | TV **Developer Mode ON with this PC's IP as host**. It can switch itself off after firmware updates (Couch TV `docs/SAMSUNG.md`) | User to confirm on the TV. Turning it on is a TV setting, so it is the user's action |
| P3 | `sdb connect <tv-ip>:26101` succeeds from the PC | Not tested in this session (no TV contact) |
| P4 | Signing profile `LORI_TV_Development`, certificates valid until **2027-10-26** | Present (`profiles.xml`); author/distributor `.p12` not opened |
| P5 | `tz.exe` and `sdb.exe` in the Tizen extension SDK | Present |
| P6 | ffmpeg / ffprobe (gen-media), OpenSSL (lab certificate), Node 24.11.1 | Present: ffmpeg 8.1.2, OpenSSL 3.2.4, Node 24.11.1 |
| P7 | Internet reachability from the TV: `hls-test.onlinemenu.al` (published 10A feed, read only), Apple BipBop, `download.blender.org`, `archive.org`, `images-assets.nasa.gov`, `iptv-org.github.io` | Checked from the PC on 2026-11-29: Blender `.mov` 206, MKV 200 without Range, Internet Archive 302 → mirror, NASA 206, GitHub Pages 206 with CORS `*`. **The 10A VPS feed was not checked**; check it before the session (read only) |
| P8 | Apps on the TV for L1: Tubi, Plex, Samsung TV Plus. Availability depends on region; a missing app is a valid SKIP | User to confirm |
| P9 | A camera or phone for photographing every result row; one free evening (estimate 3–4 h including two restarts and one power cycle) | — |

### 6.3 Approvals required, one at a time

1. Rebuild the five unsigned stages (local; **no approval needed**, step 3).
2. **Sign** each stage with `LORI_TV_Development` (step 4).
3. **Start the lab server on the LAN** and **add the firewall rule** for 8090/8443, private profile, TV IP only (steps 5–6).
4. **Install** the five test apps on the TV (step 7). Production, the diagnostic app and 09B/10A/10B stay installed and unchanged.
5. Optional and separate: rebuild with `--allow-eden-resume` for L1-5 (undocumented Samsung operation).
6. After the session: uninstall the five apps from the TV's app settings, stop the lab server, remove the firewall rule.

### 6.4 Exact commands

Run from `C:\Users\Public\tv` in Git Bash unless PowerShell is stated. Replace `<pc-lan-ip>` and `<tv-ip>`.

```bash
# 0. Baseline: expect branch checkpoint/b0-2026-11-21, the S1-prep commit, and an empty status
git branch --show-current && git log --oneline -2 && git status --porcelain

# 1. Synthetic media for the lab (new empty folder)
node experiments/samsung-h/gen-media.mjs --out "$TEMP/lori-exp-h-media-$(date +%Y%m%d)"

# 2. Self-signed certificate for LS (the key stays in this folder)
mkdir -p "$TEMP/lori-exp-h-tls" && MSYS_NO_PATHCONV=1 openssl req -x509 -newkey rsa:2048 -nodes -days 30 -subj "/CN=lori-exp-lab" -keyout "$TEMP/lori-exp-h-tls/key.pem" -out "$TEMP/lori-exp-h-tls/cert.pem"

# 3. Rebuild the FIVE unsigned stages; keep the printed JSON (stage paths and file hashes)
node experiments/samsung-h/build-stage.mjs --lab http://<pc-lan-ip>:8090 --lab-tls https://<pc-lan-ip>:8443 | tee "$TEMP/lori-exp-h-stages.json"

# 4. APPROVAL: sign each of the five stages, then hash the WGTs
"$HOME/.tizen-extension-platform/server/sdktools/data/tools/tizen-core/tz.exe" pack-chain --proj-dir=<stage-folder>
sha256sum <stage-folder>/Debug/*.wgt
```

```powershell
# 5. APPROVAL (PowerShell as administrator): only the TV, only private networks
New-NetFirewallRule -DisplayName "LORI Exp Lab" -Direction Inbound -Protocol TCP -LocalPort 8090,8443 -Profile Private -RemoteAddress <tv-ip> -Action Allow
```

```bash
# 6. APPROVAL: start the lab server (Ctrl+C to stop)
node experiments/samsung-h/lab-server.mjs --host <pc-lan-ip> --media "<media folder from step 1>" --results "$TEMP/lori-exp-h-results-$(date +%Y%m%d)" --cert "$TEMP/lori-exp-h-tls/cert.pem" --key "$TEMP/lori-exp-h-tls/key.pem"

# 7. APPROVAL: connect and install each signed app
"$HOME/.tizen-extension-platform/server/sdktools/data/tools/sdb.exe" connect <tv-ip>:26101
"$HOME/.tizen-extension-platform/server/sdktools/data/tools/tizen-core/tz.exe" install --serial=<tv-ip>:26101 --package-path=<stage-folder>/Debug/<name>.wgt
```

```powershell
# 9. Cleanup (PowerShell as administrator), after uninstalling the five apps on the TV
Remove-NetFirewallRule -DisplayName "LORI Exp Lab"
```

### 6.5 Execution order

This extends §4. Photograph every result row.

| # | App | Tests | Note |
|---|---|---|---|
| 1 | Storage | H8-1, H8-2, H8-4, H9-1, H9-2, **S1-1**, **K1-1** | K1: press OK on the field, type 2–3 letters, press Done |
| 2 | Storage | Full exit (Back twice), relaunch: H8-3, H9-3, **S1-2** | Note exit and relaunch times |
| 3 | Storage | **TV power cycle** (power off at the wall for 30 s, power on, launch): **S1-3** | A user action on the TV, not a setting change |
| 4 | Storage | H8-6, H9-4, **S1-4** | — |
| 5–7 | Narrow, Access | As §4 rows 4–7 | — |
| 8 | Wide | H2-1, then **A1-1**, H1-A, H1-B, H1-L, then **F1-1, F1-2, F1-3, F2-1, F2-2**, **K1-1** | All before narrowing |
| 9 | Wide | H2-2, H1-R, H2-3, H2-4, H2-5, then **A1-2** | A1-2 needs H2-2 first |
| 10–17 | Wide | As §4 rows 10–17 | — |
| 18 | **Launch** | **L1-1**, then L1-2, L1-3, L1-4 (return to the Launch app from the app list after each) | L1-5 only if separately approved |

### 6.6 Evidence to keep

- **Repository** (committed after the session, after review), under `experiments/samsung-h/evidence/<yyyy-mm-dd>/`:
  - Wide `results/wide-*.json`;
  - the lab `requests.jsonl` (credentials already redacted);
  - the stage JSON from step 3;
  - the WGT hashes from step 4;
  - firmware version and TV time;
  - a filled decision table (README).
- **Outside the repository:** photos, in a dated folder next to B0. Their SHA-256 list goes into the repository evidence folder.

### 6.7 What the results decide

| Result | Decision |
|---|---|
| H1, H2, H3, A1-2 | DEC-05 / DEC-18 (network policy, AVPlay origin control) |
| H4, H5 | DEC-06 |
| H6, H7 | DEC-02 and DEC-17 |
| H8, H9 | DEC-07 |
| H10 | DEC-15 |
| H11 | DEC-25 |
| F1 | FR-P9 formats |
| F2-1 | DEC-29 |
| A1-1 | FR-A1 transport |
| K1 | FR-S2 |
| S1 | DEC-08 |
| L1 | DEC-22 payload support |
