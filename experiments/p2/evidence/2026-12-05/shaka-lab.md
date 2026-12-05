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
| SH-06 dropped frames | INCONCLUSIVE | `getVideoPlaybackQuality()` reports 0/0 on this TV (video on the hardware plane); needs another method, e.g. visual check or `currentTime` drift |
| SH-07 synthetic live | PASS | Load 219 ms, first frame 698 ms, advanced 20 s, `isLive` |
| SH-08 startup vs AVPlay | INFO | First frame 0.44–0.71 s; AVPlay comparison pending |
| SH-09 Back/release | PASS | destroy() in 9–39 ms |
| SH-10 30 min soak | See below | |
| SH-11 guard | PASS | `https://unapproved.invalid/…` refused with ORIGIN before any request. The package has no internet privilege, so nothing could leave in any case |

**Notes**
- CDP screenshots show the video area black, because video is composited on the hardware plane. Visual quality needs a photo or the owner's eyes.
- No device address or DUID is recorded here.
