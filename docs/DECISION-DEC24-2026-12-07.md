# Next owner decision: DEC-24 HTTPS experiment — 2026-12-07

**Why this one is next:** it is #2 in `APPROVALS-PENDING-2026-12-06.md`, and it is the only decision that unblocks code paths already built:
- catalog refresh, Lane B sources and the quality menu;
- Shaka on real HLS;
- the Remote/Cast relay transport;
- the M8 gates G2 and G7, and through them M9.

DEC-10, DEC-19, DEC-09 and DEC-29 matter only once a networked build exists.

## The decision
Approve the experiment exactly as written in `experiments/shaka/DEC24-HTTPS-EXPERIMENT.md`:
- a separate lab build, `LoriShk001.LORIShakaLab` 0.2.0;
- the `internet` privilege;
- exactly one `<access>` origin and the same single origin in CSP `connect-src` and the Shaka guard;
- rows N1–N11, then rollback.

LORI TV Dev and production are not changed.

## Options
| Option | What happens | Implications | Risks |
|---|---|---|---|
| **A (recommended): run the experiment on the existing pilot origin `https://hls-test.onlinemenu.al`, no server change at first** | Lab 0.2.0 built, signed, installed (one approval), rows N1, N2, N4, N6–N11 run; N3/N5 skipped unless you later approve test objects | Answers whether the guard is a real preventive control (N4, N6) and what the native player bypasses (N10/N11). Evidence decides DEC-24 option 1 for Dev | See CORS below. Network use is limited to one origin you control; the lab can be uninstalled at once (rollback) |
| B: A plus server test objects (CORS header, `/redirect`, `/big.m3u8`, `/revoked/`) | Same, plus N3/N5 and CORS fixed up front | Complete R1–R8 in one session | A VPS change on your server (nginx config); needs your explicit approval and access |
| C: defer | Nothing changes | Every networked feature stays loopback-only; M8/M9 cannot start | The project stalls on the critical path |

## Pre-check done today (read-only, from this PC, not the TV)
`GET /phase10a/v1/index.m3u8` with `Origin: null` returns:
- HTTP 200, `application/vnd.apple.mpegurl`, 900 bytes, last modified 2026-11-15;
- **no `Access-Control-Allow-Origin` header.**

So:
- **AVPlay** is unaffected: it does not use CORS, and the 10A pilot already played this origin.
- **Shaka (MSE)** needs readable responses. N2 shows whether the Tizen runtime relaxes CORS for an `<access>`-listed origin.
  - If it does not, Shaka fails on this origin with a network error, and that row is recorded as the finding.
  - The fix is one nginx header on the test path only: `add_header Access-Control-Allow-Origin *;`. The files there are public and credential-free. `null` is avoided because any sandboxed page also sends `Origin: null`. This is option B's VPS change, approved separately.

## What I need from you to start option A
1. **Confirm** that `hls-test.onlinemenu.al` is still yours and may be used for this test.
2. **Approve** building, signing and installing lab 0.2.0 with the internet privilege and that one origin. This is the networking activation, limited to the lab app.
3. **Approve** N10/N11: opening AVPlay directly from the inspector, as evidence of the native bypass. For N11 also name an outside HLS URL, or let me skip N11.
4. During N8, you turn the router's WAN or the Wi-Fi off for 30 s and back on. I change no TV setting.

## What happens next
- **Pass** (R1, R4, R6, and R2 or an approved CORS fix): I propose DEC-24 option 1, Shaka behind `shakaEnabled` in LORI TV Dev, with AVPlay as fallback. That is the #9 approval. The guard origins later come from the signed catalog (DEC-10).
- **R4 or R6 fail:** I stop and report a security blocker. Nothing is widened.
- **R2 fail, and no CORS fix:** Shaka is limited to origins that send CORS. AVPlay with the in-app origin gate stays for every other origin.

Estimated TV time: about 1.5 h, including the 30-minute networked soak (N7).
