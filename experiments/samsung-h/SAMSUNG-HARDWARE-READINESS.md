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
