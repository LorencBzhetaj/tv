# LORI Shaka Lab: feasibility package (DEC-24 option 1)

**Status (2026-12-05):**
- Shaka **5.3.6** was downloaded with approval and pinned (sha256 `9e8560c7…cc0b`; the npm tarball integrity matched the registry). 5.3.7 was skipped: it was published only the day before.
- The lab is staged, and all 9 rows **PASS in a host Chromium** over loopback (see the test plan).
- **Not signed or installed on the TV.** That needs separate approval. This is a separate, throwaway TV app (`LoriShk001.LORIShakaLab`). It answers one question: can Shaka Player (Apache-2.0), running on MSE inside a Tizen web app, replace AVPlay for HLS on the UE50M70HAUXXH?

## Why it matters
- AVPlay fetches media itself. CSP and WARP do not bind it, so LORI can only *check* a URL before it hands it over (an advisory gate).
- With MSE, the app fetches every playlist, segment, init map and key itself. Every request then passes `src/request-guard.ts` **before** it is made, which makes enforcement preventive:
  - exact https origins only;
  - no userinfo or fragments;
  - redirects refused;
  - no credentials;
  - per-type byte caps.

  That is the security case for DEC-24 option 1.
- Costs to measure: startup time, dropped frames at 1080p, memory, TS transmux CPU on armv7, and whether MSE exposes the codecs we need.

## What is in the package
| File | Purpose |
|---|---|
| `src/request-guard.ts` | Guard and `fetchChecked`, plus `liveWindow` (synthetic live playlist). Host-tested: `apps/tv/tests/shaka-lab.test.mjs` |
| `src/lab.ts` | Lab page. Registers the guard as Shaka's only networking path (request filter plus scheme plugins), runs the rows in `HARDWARE-TEST-PLAN.md` and writes results to the screen and to `window.__lab` |
| `build-lab.mjs` | Stages the unsigned app into `Build/stage` and generates CC0 test HLS with local ffmpeg. **Refuses** unless `vendor/` holds the pinned Shaka file |
| `vendor.lock.json` | Pin: version, file sha256, tarball integrity and the list of notices. `vendor/` itself is not committed; the lock says how to restore it |
| `serve-lab.mjs` | Loopback-only (127.0.0.1) static server for the host check |

### Lab security
- CSP: `default-src 'none'; script-src 'self'; style-src 'self'; img-src 'self'; media-src 'self' blob:; connect-src 'self'; base-uri 'none'; form-action 'none'`.
- No `internet` privilege and no `<access>`. Phase 1 is fully offline: all media is packaged.
- Package files are addressed as `lori-pkg://pkg/<path>`; the plugin maps them to the app's own files. The guard allows only `lori-pkg` and `lori-lab`.
- The guard lists **no web origin**, so row SH-11 proves an off-policy request is refused before fetch.

## Approvals needed (in order)
1. ~~**Download**~~ (done 2026-12-05) `shaka-player` from npm (one pinned version; `dist/shaka-player.compiled.js` only). Place it in `vendor/`, then record its version and sha256 in `vendor.lock.json`.
   - Apache-2.0: keep the LICENSE and NOTICE in `vendor/`. No code is copied into LORI sources.
2. **Sign and install** the lab on the TV with the existing dev certificate, under a separate identity. It does not touch LORI TV Dev or production.
3. Later, only if phase 1 passes: a **networked phase 2** (one approved https test origin added to CSP, `<access>` and the guard). This needs its own approval and is not prepared here.

## Commands
```powershell
node experiments/shaka/build-lab.mjs
```
Signing and installing reuse `apps/tv/scripts/package-dev.mjs` style steps, run only after approval 2.

## Decision rule
See the matrix at the end of `HARDWARE-TEST-PLAN.md`:
- **All blocking rows PASS**: propose integrating Shaka behind the existing player port (`player/avplay-port.ts` shape) for HLS, keeping AVPlay for what MSE cannot play.
- **Any blocking row FAILS**: DEC-24 stays on option 2 (AVPlay plus the advisory origin gate), and the evidence is recorded.
