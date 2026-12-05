# Shaka Lab on the TV (UE50M70HAUXXH, Tizen 10, Chromium 130), 2026-12-05

**Package**
- `LoriShk001.LORIShakaLab`, sha256 `7dae8171…a051`, 81 entries.
- Signed with the LORI_TV_Development profile via the official Tizen CLI.
- Checked before install:
  - exact file set and hashes; both signatures cover every file;
  - no privileges and no `<access>`;
  - CSP `media-src 'self' blob:; connect-src 'self'`;
  - Shaka 5.3.6 hash matches `vendor.lock.json`; the Apache-2.0 licence and notices are included.
- Installed with owner approval. LORI TV Dev and production were not touched.

**Run:** `__runLab()` over CDP. The page runs from `file:///index.html`.

| Row | Result | Measured |
|---|---|---|
| SH-00 package fetch under `connect-src 'self'` | PASS | Every packaged playlist and segment was fetched through the `lori-pkg` scheme plugin |
| SH-01 MSE and codecs | PASS | MSE present; avc1 High/Main, hvc1 and mp4a supported; `video/mp2t` not supported natively (Shaka transmuxes) |
| SH-02 fMP4 HLS 1080p | PASS | Load 478 ms, first frame 442 ms, 1080p; variants 1080p/540p |
| SH-03 seek | PASS | 222 ms (fMP4), 283 ms (TS), landed at 31.4 s |
| SH-04 audio/subtitle tracks | NOT EXERCISED | The phase-1 fixture has one audio track and no subtitles |
| SH-05 MPEG-TS HLS (main-thread transmux; CSP blocks workers) | PASS | Load 514 ms, first frame 707 ms, 1080p |
| SH-06 dropped frames | PASS by clock; frame count UNMEASURABLE | `getVideoPlaybackQuality()` reports 0/0, and `requestVideoFrameCallback` exists but delivers no frame callbacks (video is on the hardware plane, outside the web compositor). Clock measurement over 25 s at 1080p25: media 25.00 s for wall 25.00 s (drift −1 ms), 0 `waiting` events, Shaka `stallsDetected` 0, buffering 0.31 s at start. A visual check (owner) remains the only frame-level evidence |
| SH-07 synthetic live | PASS | Load 219 ms, first frame 698 ms, advanced 20 s, `isLive` |
| SH-08 startup vs AVPlay | INFO | See the comparison below |
| SH-09 Back/release | PASS | destroy() in 9–39 ms |
| SH-10 30 min soak | PASS | 324 cycles (load, play 5 s, destroy), 0 failures; JS heap 30 → 38 MB (+8 MB, limit 20 MB). After the soak the heap stayed at 38 MB |
| SH-11 guard | PASS | `https://unapproved.invalid/…` refused with ORIGIN before any request. The package has no internet privilege, so nothing could leave in any case |

**Notes**
- CDP screenshots show the video area black, because video is composited on the hardware plane. Visual quality needs a photo or the owner's eyes.
- No device address or DUID is recorded here.

## Evaluation (2026-12-05)
- **Stability:** 324 back-to-back sessions without a failure, plus all functional rows. No error surfaced during the run.
- **Memory:** +8 MB JS heap over 30 minutes, then flat. `performance.memory` covers the JS heap only; native decoder memory is not visible from the page. A longer soak with `sdb` memory sampling would be needed for the native side.
- **Buffering:** 0.31 s initial buffering and no stall in 25 s of steady playback. The packaged media is local, so this says nothing about network buffering, which is part of the DEC-24 HTTPS experiment.
- **Errors:** none in the soak; the guard refusal (SH-11) is the only error by design.
- **Teardown:** `destroy()` 9–39 ms, two orders of magnitude below the 5 s release bound.

## Shaka (MSE) vs AVPlay on the same TV

| Measure | AVPlay (LORI TV Dev, HANDOFF regression) | Shaka 5.3.6 (lab, packaged media) |
|---|---|---|
| Start to first frame | p95 857–880 ms (verified start: 3 s of clock advance) | 442 ms fMP4, 707 ms TS (0.2 s advance) |
| Close / release | p95 170–205 ms; Back release 256 ms | destroy 9–39 ms |
| TS | Native | Main-thread transmux (CSP blocks workers); works at 1080p25 |
| Dropped frames | Not measurable from the page either (hardware plane) | Clock drift −1 ms over 25 s, 0 stalls |
| Request control | None before a request leaves (S1: AVPlay ignores CSP and `<access>`) | Every request passes the guard first (SH-11) |
| Soak | Earlier 1 h soak on AVPlay (P2) | 30 min, 324 cycles, 0 failures |

The two start numbers are not measured the same way: AVPlay's includes LORI's 3 s verification and comes from network sources, while Shaka's uses a 0.2 s advance on packaged media. They show that Shaka is not slower to start, not that it is faster. Both engines stay inside the same SessionController contract.

**Not shown by this lab:** network behaviour, HTTPS origins, redirects, adaptive switching on a real network, DRM. These are DEC-24 rows N1–N8 in `experiments/shaka/DEC24-HTTPS-EXPERIMENT.md`, which need owner approval of networking and an origin.
