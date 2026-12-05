# Shaka Lab: hardware test plan (UE50M70HAUXXH, Tizen 10)

**Preconditions**
- The vendor file is approved and pinned.
- The lab is staged with `node experiments/shaka/build-lab.mjs`, and signed and installed after approval.
- CDP is attached the same way as for LORI TV Dev, or you read the results on screen.

**Run:** open *LORI Shaka Lab*. With **Run all rows** focused, press OK. Results appear on the right; green is PASS and red is FAIL. Back exits.
- CDP: `await window.__runLab()`, or `window.__lab.rows`.
- Soak: the **Run all + 30 min soak** button.

| Row | What | How it is measured | Pass | Blocking |
|---|---|---|---|---|
| SH-00 | Package fetch under `connect-src 'self'` | First manifest load succeeds via the page-scheme plugin | Manifest loads | **Yes**. If it fails, try `fetch` vs XHR and record the scheme (`file:`/`app:`) |
| SH-01 | MSE and codecs | `MediaSource.isTypeSupported` for avc1 High/Main, hvc1, mp4a, mp2t; `shaka.Player.isBrowserSupported()` | MSE present, avc1 High and mp4a true | **Yes** |
| SH-02 | fMP4 HLS VOD, 1080p | Load time, time to first frame, active height, variant list | First frame under 3 s, height 1080 | **Yes** |
| SH-03 | Seek | Seek to 30 s; `seeked` time | Lands at ≥30 s within 2 s | **Yes** |
| SH-04 | Audio and subtitle tracks | Lab rows `-audio`/`-subs` (they run only when the fixture has them) | Switch without a stall | No (phase 1 fixture has one audio track and no subs; recorded as not exercised) |
| SH-05 | MPEG-TS HLS (transmux) | Same as SH-02 on the TS variant | First frame under 4 s, no stall | **Yes** (most IPTV is TS) |
| SH-06 | Dropped frames | `getVideoPlaybackQuality` after 4 s at 1080p25 (TV reports 0/0); alternative used 2026-12-05: `currentTime` drift and stall count over 25 s, since `requestVideoFrameCallback` delivers no callbacks on the hardware plane | Dropped under 1 %, or by clock: drift under 100 ms and no stall | **Yes** |
| SH-07 | Synthetic live | `lori-lab:` playlist sliding window, 20 s watch | `isLive`, advances ≥15 s, no stall at the loop discontinuity | **Yes** |
| SH-08 | Startup vs AVPlay | Compare SH-02 first frame with the AVPlay pilot (P2 evidence) | Within +1 s of AVPlay | No (informs UX) |
| SH-09 | Back release | `player.destroy()` time per row (`-release`) | Under 1 s, and the video surface is cleared | **Yes** (UI_UX_SPEC Back barrier) |
| SH-10 | 30 min soak | Load, play 5 s and destroy, repeated; JS heap start/end | 0 failures, heap growth under 20 MB | **Yes** |
| SH-11 | Guard refusal | Load `https://unapproved.invalid/…` | Refused with ORIGIN; **no request leaves the TV** (the DevTools Network panel shows none) | **Yes** (the security case) |

**Evidence**
- Save `window.__lab.rows` as JSON, plus one TV screenshot of the results, to `experiments/p2/evidence/<date>/shaka-lab.md`.
- Record any manual observation, such as audio sync or picture tearing.
- No device addresses or DUIDs.

## DEC-24 decision matrix
| Outcome | Decision |
|---|---|
| All blocking rows PASS | Propose phase 2 (one approved test origin, networked) and then integration behind the player port for HLS; AVPlay stays for non-MSE formats. Production gate review uses the guard as the preventive control |
| SH-01/02/05/06 FAIL (codec or performance) | Shaka is not viable on this model; DEC-24 stays on option 2 (AVPlay plus the advisory origin gate) |
| Only SH-05 FAILS | Shaka for fMP4 sources only; TS stays on AVPlay. Note the split in ARCHITECTURE_DECISIONS |
| SH-11 FAILS | Stop: the guard does not bind. Report as a security blocker; nothing widens |
| SH-09/10 FAIL | Fixable lifecycle issue: at most two fix attempts, then report |

## Host pre-check (2026-12-05, Chromium in the Claude desktop app, loopback server, page CSP active)
Not hardware evidence: it only proves the lab code is correct before TV time.

| Row | Result |
|---|---|
| SH-01 | PASS. Shaka v5.3.6; avc1 High/Main, hvc1 and mp4a supported; `video/mp2t` not supported by MSE, as expected (Shaka transmuxes) |
| SH-02 | PASS. Load 71 ms, first frame 240 ms, 1080p; variants 1080p@4706k and 540p@1418k; 0 of 108 frames dropped |
| SH-03 | PASS. Seek to 31.5 s in 52 ms (fMP4) and 77 ms (TS) |
| SH-05 | PASS. Load 51 ms, first frame 725 ms, 16 of 122 frames dropped. The page CSP blocks workers, so transmux ran on the main thread; watch this on armv7 |
| SH-07 | PASS. Live, advanced 20 s across the playlist refreshes |
| SH-09 | PASS. destroy() in 1–6 ms |
| SH-11 | PASS. Refused with ORIGIN; the network log shows only loopback requests and none to `unapproved.invalid` |

Lab bugs found and fixed by this check:
- Shaka 5 removed `getAudioLanguages`;
- the synthetic live response needs `status: 200`;
- ffmpeg writes `init_<n>.mp4` per variant;
- the first-frame timer must measure from the start position (live starts at the edge).
