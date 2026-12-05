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

## Decision after the run
- **R1, R4 and R6 PASS** (R2 PASS, or CORS fixed by an approved server change): the guard is a real preventive control. Propose DEC-24 option 1 for guarded HLS on LORI TV Dev, behind `shakaEnabled` (dual-engine architecture), with AVPlay as fallback.
- **R4 or R6 FAIL:** stop. This is a security blocker; nothing is widened.
- **R2 FAIL and no server change approved:** option 1 is limited to origins that send CORS; AVPlay with the advisory gate stays for the rest.

## Approvals needed
1. Confirm the test origin.
2. Build, sign and install lab 0.2.0 with the internet privilege and one `<access>` origin. This is the networking activation.
3. Optional: server-side CORS, redirect or oversized test objects (VPS change).
