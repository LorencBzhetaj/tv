# DEC-24: controlled HTTPS experiment (phase 2 of the Shaka lab) — PREPARED, NOT ACTIVATED

Phase 1 (offline) proved on the TV that Shaka 5.3.6 plays packaged fMP4 HLS, TS HLS and a live window, and that the guard refuses an off-list URL. What it **cannot** prove without networking is in the table below. This document is the exact experiment. Nothing here is built, signed or installed until the owner approves it.

## Open DEC-24 requirements this experiment answers
| # | Requirement | Why phase 1 could not show it |
|---|---|---|
| R1 | Real HTTPS HLS through the guard (manifest, children, init, segments, keys) | No network |
| R2 | CORS: MSE needs readable responses, so the origin must send `Access-Control-Allow-Origin` | AVPlay never needed CORS |
| R3 | Redirects refused (`redirect: 'error'`); a 30x to another host never fetched | Needs a server |
| R4 | A playlist that points to another origin is refused **before** the request | Needs a server |
| R5 | Byte caps hold against an oversized or lying response | Needs a server |
| R6 | Defence in depth: with the guard bypassed (DevTools `fetch`), the package CSP `connect-src` still blocks other origins | Phase 1 had no web origin |
| R7 | Networked stability: 30 min soak, no heap growth, clean destroy | Offline only |
| R8 | Network loss and recovery: retry, no request to unlisted hosts while retrying | Needs a network |

## Lab variant (separate build; same identity `LoriShk001.LORIShakaLab`, version 0.2.0)
- **Origin:** exactly one HTTPS test origin that the owner controls and names. The candidate is the earlier pilot origin `https://hls-test.onlinemenu.al` (10A pilot); the owner must confirm it is still theirs and still serves `/phase10a/v1/index.m3u8`.
- **No VPS change is assumed.** If R2 (CORS headers) or R3/R5 (test redirect and oversized file) need server changes, that is a separate, explicit approval.
- `config.xml`:
  - `<tizen:privilege name="http://tizen.org/privilege/internet"/>`;
  - `<access origin="https://hls-test.onlinemenu.al" subdomains="false"/>`.
- CSP: `default-src 'none'; script-src 'self'; style-src 'self'; img-src 'self'; media-src 'self' blob:; connect-src 'self' https://hls-test.onlinemenu.al; base-uri 'none'; form-action 'none'`.
- Guard: `origins: ['https://hls-test.onlinemenu.al']`, `localSchemes: ['lori-pkg', 'lori-lab']`. Shaka's default HTTP plugin is replaced, so `https` also goes through `fetchChecked`.
- LORI TV Dev and production are not changed.

## Rows
| Row | Action | Pass |
|---|---|---|
| N1 | Load `…/phase10a/v1/index.m3u8` | First frame under 3 s; every request in DevTools Network is on the one origin |
| N2 | Same, and read the response headers | CORS present; if absent, Shaka fails with a network error (record it) and **AVPlay stays the engine for that origin** |
| N3 | Load a URL that answers 30x to another host (only if the owner provides one) | `REDIRECT`/`NETWORK` refusal; no request to the target host |
| N4 | Load a lab-served playlist (`lori-lab:`) whose child URI is `https://other.invalid/…` | Refused with ORIGIN; no request to `other.invalid` |
| N5 | Fetch an object over the manifest cap (only if available) | `TOO_LARGE`, reading stops at the cap |
| N6 | DevTools: `fetch('https://example.org/')` | Blocked by CSP (console CSP error) |
| N7 | 30 min networked soak (load, play 5 s, destroy, repeat) | 0 failures; heap growth under 20 MB |
| N8 | Owner unplugs the router WAN or turns off Wi-Fi for 30 s, then restores it (owner action; no TV setting changed by Claude) | Shaka retries, recovers or reports a clean error; no request to unlisted hosts |

## Server requirements (test origin)
- HTTPS with a publicly trusted certificate (the TV's trust store; no custom CA is installed on the TV).
- Static files only: one fMP4 HLS master with at least two variants, its media playlists, init segments and 2–6 s segments; optionally one TS ladder. Rights: LORI test media or CC0 material already approved.
- `Access-Control-Allow-Origin` for the lab's page origin (`file://` pages send `Origin: null`; record what the TV sends in N2 before any header change).
- Optional test objects (separate VPS approval): `/redirect` → 302 to another host; `/big.m3u8` larger than the 1 MiB manifest cap; `/revoked/` that answers 410.
- No cookies, no authentication, no query tokens; access logs kept for the run only (they show every request the TV made, which is the cross-check for N1/N4).

## Allowed origins and redirects
- Exactly one origin on every layer: guard `origins`, `<access>`, CSP `connect-src`. No subdomains, no wildcard, port 443 only.
- Redirects: refused by `fetchChecked` (`redirect: 'error'`). A 30x is a test failure **unless** it is refused before the target is requested (N3: the server log of the redirect target must show no request).

## Manifest and segment interception (where the guard sits)
- Shaka's HTTP(S) scheme plugin is replaced: every request type (manifest, media playlist, init, segment, key, text) reaches `plugin()` → `fetchChecked()`. The guard decides on the URL **before** `fetch()` runs.
- A request filter (`registerRequestFilter`) checks the same rule again and throws `REQUEST_FILTER_ERROR`; both refusals are counted in `refused[]` (shown on screen and in `window.__lab`).
- Playlists are parsed by Shaka; every child URI is resolved against the parent and goes through the same plugin, so a child on another origin (N4) is refused at request time.
- Byte caps: manifest 1 MiB, segment 32 MiB; `fetchChecked` stops reading at the cap (N5).

## Revocation
- **Lab:** the lab has no remote switch. Revocation = uninstall the lab or install the offline 0.1.0 package again (rollback below).
- **Product (after DEC-24):** `shakaEnabled` stays a build flag; the guard list comes from the signed catalog manifest (DEC-10 key), so removing an origin from the next signed manifest revokes it on the TV's next verified refresh. A revoked origin is refused by the guard **and** by the AVPlay origin gate, so engine fallback cannot reach it (`engineFallbackAllowed` never retries a policy refusal). Test N9 checks this.

## Native bypass tests (AVPlay)
S1 showed AVPlay ignores CSP and `<access>`. The experiment records this on the networked build, so nobody mistakes the Shaka guard for a platform control:
| # | Test | Expected |
|---|---|---|
| N9 | Remove the origin from the guard list at runtime (CDP: `__lab.guard.revoke(origin)`, a hook added only in lab 0.2.0), reload N1 | Shaka refuses with ORIGIN; no request in the server log |
| N10 | CDP: `webapis.avplay.open('https://<origin>/…')` directly (outside LORI's gate) on lab 0.2.0 | If AVPlay plays, record it: **the native player can bypass the page policy**; only LORI's in-app gate (AVPlay engine) and the guard (Shaka engine) stand in the way. This is evidence, not a fix |
| N11 | Same with an origin that is on no list (`https://example.org/…` with a real HLS file only if the owner names one) | Same as N10. Expected: AVPlay fetches it. This is the documented reason the product never hands an unchecked URL to AVPlay |
N10/N11 open AVPlay directly only from the inspector, never from product code.

## Rollback
1. `tizen uninstall -p LoriShk001.LORIShakaLab` or reinstall the offline 0.1.0 WGT (`Build/signed/out/LORIShakaLab.wgt`, sha256 recorded in shaka-lab.md). No TV setting is changed by the experiment, so nothing else needs undoing.
2. Stop serving any optional test objects on the server (if they were approved).
3. LORI TV Dev and production are untouched throughout; no package other than the lab is rebuilt.

## Decision after the run
- **R1, R4 and R6 PASS** (R2 PASS, or CORS fixed by an approved server change): the guard is a real preventive control. Propose DEC-24 option 1 for guarded HLS on LORI TV Dev, behind `shakaEnabled` (dual-engine architecture), with AVPlay as fallback.
- **R4 or R6 FAIL:** stop. This is a security blocker; nothing is widened.
- **R2 FAIL and no server change approved:** option 1 is limited to origins that send CORS; AVPlay with the advisory gate stays for the rest.

## Approvals needed
1. Confirm the test origin.
2. Build, sign and install lab 0.2.0 with the internet privilege and one `<access>` origin. This is the networking activation.
3. Optional: server-side CORS, redirect or oversized test objects (VPS change).
4. N10/N11: opening AVPlay directly from the inspector on the networked lab (evidence of the native bypass).
