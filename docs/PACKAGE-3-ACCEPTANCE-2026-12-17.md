# Package 3 acceptance on the TV

**Status: OPEN.** Steps 1–10 are complete. Steps 11, 12 and 13 have not run: on 2026-12-17 the TV did not accept a connection.

- **Build tested:** `10eefe1`, package sha256 `7fb96586…258f`, signed and installed with the owner's approval on 2026-12-12. TV: UE50M70HAUXXH.
- **Data kept:** 73 stored entries, 10 progress records and 2 profiles before and after the installation.
- **Network:** the three origins approved in package 2. No API origin.
- **Raw output:** `experiments/p3/evidence/2026-12-12/` (`step2b-*` and `step2c-*` for the regression, `step-p3*` for steps 3–10). The `step2-*` files belong to the earlier build `8f451e9`.

**No real provider has been accepted.** No real M3U, Xtream, Jellyfin or add-on server exists in this test.

## A. Real playback of approved online films

| Step | Check | Result |
|---|---|---|
| 1 | Start state: "[Test]" notice, no source, add-ons off, nothing contacted | PASS |
| 2 | Play, controls, resume, cancel, fallback between servers, quality, all package 2 films, NASA, TMDB | PASS |
| 2 | Subtitles | PASS on the second run. The first run saw 2 captions in 45 s; the test needs 3 |
| 2 | Finish and watch again | PASS on the second run. The first run hit the tool's 5-minute limit |
| 2 | Quality limit | **Every row passed, but never in one single run.** See finding 3 |
| 3 | Six new films at normal speed for 20 s, with a seek | PASS 6/6, including Charge at 2580x1080 and WING IT! at 1920x1080, level 5.0 |
| 11 | Official app opens, and Back returns to LORI | **NOT RUN** (needs the owner) |
| 12 | Physical Wi-Fi loss and recovery | **NOT RUN** (needs the owner) |
| 13 | Two-hour soak | **NOT RUN** |

## B. Simulated providers (fixtures inside the app)

Provider answers are simulated. Where something played, the media was a real approved file.

| Step | Check | Result |
|---|---|---|
| 4 | M3U, Xtream and Jellyfin added through the TV screens, allowed, tested, connected; Jellyfin by code; add-on disclosure, then a second press | PASS. Test values were entered by the test tool, not with the remote |
| 5 | One tile per film; "Not the same title" kept after a restart | PASS |
| 6 | Two LORI files fail, the add-on's 640x360 file plays; no fixture address reaches the player | PASS by the recorded file and size. The script's own verdict was false: it misread the size text |
| 6 | A source with a wrong token fails alone | PASS |
| 7 | Back 0–500 ms after Play, 20 times | PASS 20/20 |
| 8 | Live TV list, guide and one channel played; unapproved channels not playable | PASS. **Zapping between the fixture channels was not tested** |
| 9 | The add-on received only its manifest and the IMDb ids of played titles; nothing after switch-off | PASS by the request log. The script's verdict was false: it flagged Jellyfin's own `userId` field |
| 10 | No test password, token or manifest path in stored data | PASS |

## C. Not tested on the TV

- Any real provider, real add-on server or real Jellyfin.
- A large playlist.
- HLS without `.m3u8`, and the repeated-stall rule: host tests only.
- "Watch on <app>" after every source failed: no current film has an official-app offer. Host tests only.
- The request headers the TV sends to an add-on server.

## D. Findings

| # | Finding | State |
|---|---|---|
| 1 | Back immediately after Play could start the player behind the closed screen (`8f451e9`) | Fixed in `54e6b3c`; PASS on the TV |
| 2 | Three ±10 s presses could hand the film to another version, because seek buffering counted as stalls | Fixed in `10eefe1`; reproduced on the PC; controls PASS on the TV |
| 3 | Tears of Steel at 720p once ended in "No source could be played" after its first file failed | Fixed in `c28fd59` with one bounded retry. **Not in the installed build.** The cause is inferred: the next file was rejected 12 ms later and never reached the player, which fits a dropped connection. Two repeats played |

## E. Host tests

639 pass, 0 fail (574 TV, 65 services) at `c28fd59`.
