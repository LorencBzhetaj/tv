# Integrated hardware regression: LORI TV Dev @ 0399cb4 on the UE50M70HAUXXH (2026-12-05)

## Package (verified before install; owner approval 2026-12-05)
- Built from commit `0399cb4` with `scripts/package-dev.mjs --signer cli --tmdb`, signed by the official Tizen CLI with the `LORI_TV_Development` profile.
- WGT sha256 `8a51abebe25c71a7be56e8c2f3931b9312c861f4a01809922512356202280180`, 218 entries. The script reported no problems.
- Independent check of the extracted WGT:
  - id `LoriDv0001.LORITVDev`;
  - the same five privileges: filesystem.read, tv.inputdevice, application.launch, application.info, keymanager;
  - **no** `internet`, no `<access>`;
  - CSP unchanged (`connect-src 'none'; media-src 'self'`);
  - author signature 217 and distributor 218 references (all 216 content files);
  - no tokens, keys, `api.themoviedb.org`, device addresses or relay client in the bundle.
- DEC-24 is not active, and no remote networking was enabled. The production app was not touched, and the Shaka lab stays installed.

## Results (raw inspector output in `run-*.txt`; screenshots `tv-*.png`)

| Area | Result | Evidence |
|---|---|---|
| Boot, remote keys, Home rails | PASS | run-1 `boot`, `remote` (JS heap 11 MB) |
| Movies, Series, Watchlist, Details, metadata-only titles | PASS | run-1 `screens`, `detailsWatchlist` |
| Search (LORI keyboard, results, Back restores query and focus) | PASS | run-1 `search`; run-4 `searchBack` (query "Track" and focus `result-playable-0` restored) |
| AVPlay playback, audio eng→sqi, subtitles, pause/resume, ±10 s seek | PASS | run-1 `play` |
| Sleep timer, Back release | PASS | run-1 (release 257 ms to NONE) |
| Continue Watching and resume after app restart | PASS | run-2 (resume start 707 ms, close 190 ms) |
| Back during prepare (0–600 ms) | **FAIL → fixed (3e1b60c)** | Back pressed before the player opened left AVPlay starting **hidden** (NONE→IDLE→READY→PLAYING). Also present in builds 586fc95a and b54f89d5. Fix: a cancellation epoch in the playback engine. A host test fails without the fix; it needs the next install to verify on the TV |
| Stability: 40 Details round trips, 30 play/close cycles | PASS | run-2 (40/40; 30/30; start p95 1080 ms, close p95 196 ms; heap 10→10 MB) |
| Live TV list, open, CH+ zap, Back | PASS | run-3 `live` (open 262 ms; zap to channel 2; NONE after Back) |
| EPG grid | PASS | run-3 `guide` (18 cells) |
| Sports Center (labelled fixture), event→channel mapping, Watch | PASS | run-3 `sports`; tv-sports-center.png |
| Sports: live event on a blocked channel | **wording bug → fixed (837e572)** | It said "Not live yet"; it now says "This channel is not available." |
| EPG programme search ("On TV") → opens the channel | PASS | run-4b |
| Where to Watch (labelled `[Test]` fixture), not-installed provider | PASS | run-4 `wtw`; tv-details-where-to-watch.png |
| Streaming-service rails (subscription/free only), attribution | PASS | run-4 `rails`; tv-movies-service-rails.png |
| Settings focus order, mirroring guidance | PASS | run-4 `settingsNav`; tv-settings-mirroring.png |
| Trailer A/B/C hand-off to YouTube | LAUNCHED; **exact video: owner to confirm** | run-6: LORI went to the background ~300 ms after each button. Which video YouTube shows can only be seen on the screen |
| Open Screen Mirroring (Samsung receiver) | LAUNCHED; **receiver UI: owner to confirm** | run-6: LORI went to the background |
| Profiles, Kids Mode, PIN | PASS | run-5 `profiles`: a kids profile hides Search and Apps; switching back needs the PIN; a wrong PIN is refused with the remaining tries counted; cleanup restored the initial state |
| Navigation performance and memory | INFO | run-5 `perf`: screen render 1–198 ms (Movies/Series about 195 ms); focus move p50 60 ms, p95 150 ms; 53 long tasks (worst 297 ms) over 27 screen changes and 60 moves; heap flat at 10 MB. The Watchlist figure of 3024 ms is the harness waiting on an empty screen, not a render |
| Mini player (isolated; app feature stays OFF) | MP-1 PASS by state | run-5 `miniProbe`: `setDisplayRect` to a 480×270 corner and back to full screen accepted while PLAYING; the clock kept advancing; Back released in 168 ms. **Visual check (tile position, overlays above video) needs a photo or the owner's eyes**, because the video is on the hardware plane |

| Multi-Watch feasibility (isolated probe) | **BLOCKED on this model** | run-7 (`tools/tv-regression/multiwatch-probe.js`): while AVPlay played, a muted HTML5 `<video>` tile started (640×360, advanced 5 s), and the TV **paused AVPlay** (stuck at 848 ms, still PAUSED after the tile was removed). One decoder per app: two simultaneous streams are not possible with AVPlay + HTML5. PiP therefore means the single-surface mini player; Multi-Watch needs another approach (e.g. static live previews), for owner decision |

## Notes
- The Details label lags about 1 s after Back (async refresh); this is a harness timing effect, not a bug (re-probed: "Continue 00:33" after 1 s).
- The two fixes are committed but **not on the TV yet**. Verifying them needs one more approved sign and install.
- The harness is now in the repo: `tools/tv-regression/` (the address comes from `LORI_TV`).
