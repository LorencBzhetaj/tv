# Fix verification and integrated regression: LORI TV Dev @ 701e092 on the UE50M70HAUXXH (2026-12-05, second pass)

## Package (owner approval 2026-12-05: "both bug fixes and the cosmetic fixture-ordering correction")
- Before signing, at the exact commit `701e092` (working tree clean except the untracked local `.claude/`):
  - full suite: 438 TV + 12 + 10 + 21 + 16 service tests, 0 failures, 0 skipped (`uri-security` included);
  - `tsc --noEmit`: clean.
- Signed with `scripts/package-dev.mjs --signer cli --tmdb` (official Tizen CLI, `LORI_TV_Development` profile).
  - WGT sha256 `e7c641f6b4111863880e66aa785c6014cf5314e1516561dd751cf98c34c38392`, 218 entries; script problems: none.
- Independent check of the extracted WGT:

  | Check | Result |
  |---|---|
  | Package id | `LoriDv0001.LORITVDev` |
  | Privileges | The same five: filesystem.read, tv.inputdevice, application.launch, application.info, keymanager |
  | Network | No `internet`, no `<access>` |
  | CSP | Unchanged (`connect-src 'none'; media-src 'self'`) |
  | File inventory | 218 files; author signature 217 references, distributor 218 |
  | Secrets | 0 hits for JWT/token prefixes, private-key headers, `api.themoviedb.org`, LAN addresses, `ws://`/`wss://`, relay paths |

- Installed with the Tizen CLI. The production app was not touched; the Shaka lab stays installed. DEC-24, remote networking and production trust stay off.

## Fix verification

| Fix | Result | Evidence |
|---|---|---|
| Playback cancellation (3e1b60c) | **PASS, 30/30** | `run-1-cancel30.txt` |
| Sports: live event on a blocked channel (837e572) | **PASS** | `run-5-sports.txt`; `tv-sports-blocked-channel.png` |
| Fixture ordering (701e092) | **PARTIAL** | `run-2-order-sports.txt`; `tv-movies-fixture-position.png` |

- **Playback cancellation, detail:**
  - Method: OK, then Back after 0, 20, 50, 100, 150, 200, 300, 400, 500, 600, 700, 800, 1000, 1200 and 1500 ms, twice (alternating two titles).
  - Back landed in every phase: preflight (NONE), opening (IDLE), preparing (READY) and startup/playing (PLAYING).
  - After each Back, AVPlay was sampled every 100 ms for 2 s: never READY, PLAYING or PAUSED again (0 leaks), and it always ended at NONE.
  - Normal playback afterwards started in 829 ms and released to NONE.
  - The older 5-step `backDuringPrepare` also passed (`run-3`).
- **Sports, detail:** "This channel is not available." The no-channel event says "No channel in your lineup".
- **Fixture ordering, detail:** the `[Test]` titles no longer lead the grid; the first five are LORI Test Clip, LORI Track Test, then 12 Angry Men, and so on. They sorted under "W", among real titles, at positions 47–48 of 52. **Fixed in ac82cb9** (explicit "test fixtures last" sort, host-tested); not on the TV yet.

## New finding
- Sports **Results**: tapping a finished event said "Not live yet: watch becomes available when the event starts."
- Fixed in **ac82cb9**: "This event has ended." / "This event was cancelled." (EN and SQ), host-tested. Not on the TV yet; it needs the next approved install.

## Integrated regression (installed 701e092)

| Area | Result |
|---|---|
| Remote keys, Home, Movies, Series, Watchlist, Details | PASS (`run-3`) |
| Search, keyboard, Back restores query "Track" and focus `result-playable-0` | PASS |
| AVPlay play, audio eng→sqi, subtitles (caption shown), pause/resume, ±10 s seek | PASS (start 424 ms) |
| Back release | PASS (204 ms to NONE) |
| Continue Watching, resume | PASS |
| Stability | PASS: 40/40 Details round trips; 30/30 play/close cycles (start p95 879 ms, close p95 175 ms); heap 10→10 MB |
| Live TV, CH+ zap, Back | PASS (open 266 ms; NONE after Back) |
| EPG grid (18 cells), EPG programme search → channel | PASS |
| Sports Center mapping and Watch | PASS (243 ms). An upcoming event within 15 min of its start opens its channel, by design |
| Where to Watch (labelled test data), not-installed provider | PASS |
| Streaming-service rails | PASS |
| Settings order (sources → mirroring → view → language → quality), mirroring guidance | PASS |
| Profiles, Kids Mode (Search hidden), PIN gate, wrong PIN counts tries, cleanup | PASS |
| Performance | INFO: screen render 1–451 ms (Series 451 ms); focus move p50 51 ms, p95 146 ms; worst long task 269 ms; heap flat at 10 MB |
| Mini player probe (inspector only; feature OFF in the app) | Accepted while PLAYING; the clock advanced; released in 208 ms. Visual check still with the owner |

## Still with the owner (physical confirmation)
Search visual acceptance, the exact trailer video (A/B/C), the mini-player appearance and the Screen Mirroring receiver UI. These were not re-run here: handoff to YouTube or the mirroring receiver was proven in `integrated-0399cb4`, and what appears on screen needs the owner's eyes.

## Harness changes
- `p2.mjs cancel30`
- `reg2.mjs sportsAll catalogOrder`
- `reg2.mjs sports` now selects the Live tab first and records the 15-minute pre-start case.
