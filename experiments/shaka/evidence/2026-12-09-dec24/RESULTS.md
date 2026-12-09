# DEC-24 HTTPS experiment: results (2026-12-09, Samsung UE50M70HAUXXH, Tizen 10.0)

**Owner approvals (2026-12-09):**
1. Use `hls-test.onlinemenu.al` as it is.
2. Sign and install only `LoriShk001.LORIShakaLab` 0.2.0 with the single-origin profile.
3. Skip N10/N11.
4. The owner switches the Wi-Fi off for the recovery test.

**Not touched:** VPS, nginx, CloudPanel, websites, LORI TV Dev, production. Nothing was pushed or deployed.

## Package verified before install
| Check | Value |
|---|---|
| WGT | `experiments/shaka/Build/signed-net/out/LORIShakaLab.wgt`, sha256 `6f215993e95a4c2bff7c3ee5eb74c910bb663defeff011aba059e745f2647525`, 81 entries |
| Signatures | Author + distributor (`LORI_TV_Development` test profile) cover every file; no unexpected entries (`sign-lab.mjs --net`) |
| Identity | `LoriShk001.LORIShakaLab`, version 0.2.0; neither `LoriDv0001` nor `O12p0Tvvrb` appears |
| Privileges | Exactly `http://tizen.org/privilege/internet` |
| `<access>` | Exactly one: `<access origin="https://hls-test.onlinemenu.al" subdomains="false"/>` |
| CSP | `default-src 'none'; script-src 'self'; style-src 'self'; img-src 'self'; media-src 'self' blob:; connect-src 'self' https://hls-test.onlinemenu.al; base-uri 'none'; form-action 'none'` (exact match) |
| Guard | The same single origin is present in `lab.js`. Shaka 5.3.6 hash equals `vendor.lock.json` |

## Shaka (MSE), measured in the lab on the TV
| Row | Result | Evidence |
|---|---|---|
| SH-01 MSE | PASS. H.264 High/Main, HEVC and AAC supported; `video/mp2t` **not** supported natively (Shaka transmuxes) | `run1-rows.json` |
| SH-02/05/07/11 (offline regression) | PASS. fMP4 and TS VOD at 1080p, seek, release ≤ 28 ms, synthetic live, guard refuses off-policy | `run1-rows.json` |
| **N1** real HTTPS HLS | **Plays: 4/4 loads, 720p, 5 requests, all on the one origin.** The row is FAIL on its startup criterion (< 3 s): load + first frame was 4.6 / 3.8 / 5.9 / 5.7 s | `run1-rows.json`, `all-rows.json` |
| N1 cause | Server-bound. The manifest takes 63 ms, but each 1.3 MB MPEG-TS segment takes 2.1–2.8 s (about 4–5 Mbit/s from this origin to the TV) | Per-request timing through the guard |
| **N2** CORS | INFO: the origin sends **no** `Access-Control-Allow-Origin`, yet Shaka read every response. The Tizen runtime does not apply CORS to this `<access>`-listed origin, so **no server change (option B) is needed**. CORS is therefore not a control here; the guard and the CSP are | `run1-rows.json` |
| **N4** cross-origin child | **PASS.** The `https://other.invalid/…` child was refused with ORIGIN before any request; nothing leaked | `run1-rows.json` |
| **N6** guard bypass via direct `fetch` | **PASS.** `fetch('https://example.org/')` was blocked by the package CSP (TypeError plus a `connect-src` violation). **No unauthorized-origin request escaped** | `run1-rows.json` (`csp`) |
| **N7** 30-min networked soak | 234 cycles, **0 failures, 0 requests off the origin**. **FAIL on memory:** JS heap 32 → 54 MB (+22 MB; the limit is 20). It stays at 54 MB after a forced GC, so it is real retention (about 94 KB per cycle) in the Shaka lab page. 20 segment fetches on the approved origin ended NETWORK, consistent with each cycle destroying the player mid-download (not security refusals) | `n7.json` |
| N8 network loss (first run) | Inconclusive. The 90 s VOD ended at 14:28:34, before the outage (14:32:44–14:34:28). 24 requests, all on the origin, no errors | `n8.json` |
| **N8b** network loss (repeat with load/play cycles) | **PASS.** 19/19 played before. During the outage (14:40:41–14:44:35) every load failed fast and cleanly (Shaka 1001), with no hang. **The first load after reconnect played** (778 ms + 499 ms), then 6/6. No request off the origin. Finding: with no backoff the loop retried about 1,940 times in 4 min, so LORI's retry policy must back off | `n8b.json` |
| **N9** runtime revocation | **PASS.** Refused with ORIGIN; 0 requests | `n9.json` |
| N3, N5 | Not run: they need server test objects, and no VPS change is approved | — |
| N10, N11 | **Skipped by owner decision** (see AVPlay below) | — |

## AVPlay (native), reported separately
- **Not exercised in this lab:** the lab has no AVPlay path, and the owner skipped N10/N11.
- **Existing TV evidence (S1, 2026-12-03, `experiments/samsung-h/README.md`):**
  - H1-A: AVPlay played this same origin;
  - H1-B, H1-R: AVPlay played an origin that was in neither the CSP nor `<access>`, including after runtime narrowing;
  - F1/F2: AVPlay played Internet Archive (it follows the 302), NASA and Blender over HTTPS.
- **Limitation (unchanged):** native AVPlay is **not** restricted by CSP or by the Samsung `<access>` list. For AVPlay the only controls are LORI's own:
  - the in-app origin gate (`mediaOriginApproved`);
  - `net/media-preflight.ts`, which checks the entry URL, the redirect target and the HLS children before the URL reaches the player.

  These are preventive for the entry URL. A server could still change a live playlist after preflight. So **only origins whose rights holder controls the whole delivery chain are approved**.

## Requirement outcome
| Req | Outcome |
|---|---|
| R1 real HTTPS HLS through the guard | PASS functionally; startup target missed (server throughput) |
| R2 CORS | Not needed on Tizen for an `<access>` origin (recorded) |
| R3 redirects, R5 byte caps | Not run (no server objects) |
| R4 cross-origin child refused before request | PASS |
| R6 CSP stops a guard bypass | PASS |
| R7 networked stability | 0 failures, origin-only; **memory +22 MB: FAIL** (Shaka lab) |
| R8 loss and recovery | PASS (N8b); retry backoff required in the product |
| Revocation | PASS |

## Decision
- **No security blocker.** No request reached any origin outside the approved one, and R4, R6 and N9 pass.
- **DEC-24 option 1 is accepted for the Dev identity on this evidence:**
  - `internet` privilege;
  - an explicit origin list identical in CSP, `<access>` and the in-app gate;
  - AVPlay as the engine, under the in-app gate and preflight.
- **Shaka is not bundled in Dev yet.** The memory retention (R7) needs to be explained first, and the slow origin throughput made startup slower than the AVPlay path. Both are package 5 items.
- Production stays network-locked.

## Rollback (done 2026-12-09)
1. Lab 0.2.0 uninstalled.
2. Offline 0.1.0 reinstalled (sha256 `7dae8171…a051`, the pre-experiment package). Verified on the TV: no `__labNet`, and a fetch to the former origin is blocked.
3. SDB forward removed.
4. LORI TV Dev (ec92d40) and production were never touched; both are still installed.
5. No TV setting was changed by Claude. The owner switched the Wi-Fi off twice: N8, then N8b.
