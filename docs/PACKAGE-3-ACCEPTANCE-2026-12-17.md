# Package 3 acceptance on the TV

**Status: ACCEPTED by the owner on 2026-12-18, with the limits and open findings below.** `c28fd59` goes into the next integrated Dev build; no separate build is signed for it.

**Closed with open items.** All 13 steps were run. Real playback passed, including the two-hour soak. Step 11 failed in part (finding 4). Still open: finding 4, a long Wi-Fi outage not repeated on this build, and the retry fix `c28fd59` not installed on the TV.

- **Build tested:** `10eefe1`, package sha256 `7fb96586…258f`, signed and installed with the owner's approval on 2026-12-12. TV: UE50M70HAUXXH.
- **Data kept:** 73 stored entries, 10 progress records and 2 profiles before and after the installation.
- **Network:** the three origins approved in package 2. No API origin.
- **Raw output:** `experiments/p3/evidence/2026-12-12/` (steps 1–10) and `2026-12-17/` (steps 11–13). In the first folder, `step2b-*` and `step2c-*` hold the regression and `step-p3*` steps 3–10. The `step2-*` files belong to the earlier build `8f451e9`.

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
| 11 | YouTube opens from "Where to watch" (owner confirmed on screen); an app that is not installed only shows a message | PASS |
| 11 | Back from YouTube returns to LORI | **FAIL**: the TV showed Samsung Apps. LORI stayed alive in the background on the same title. Finding 4 |
| 12 | Physical Wi-Fi loss and recovery | PASS for a 27 s outage: the film kept playing from its buffer, no attempt while offline, one reopen when the network returned, playing again after 3.7 s at about the same place. **A longer outage, with the "network is unavailable" message, was not repeated on this build**; it passed on `fdd4cf8` |
| 13 | Two-hour online soak, 21:21–23:22 UTC on 2026-12-17 | **PASS**: 76 plays, 0 failures. See section A1 |

## A1. Two-hour soak (step 13)

Elephants Dream, Tears of Steel, Big Buck Bunny and Sprite Fright in turn, quality Automatic, 19 plays each. Row format in `soak-2h/phase.jsonl`: [second, title, start ms, ms advanced, close ms, heap MB, native opens, ended].

| Measure | `10eefe1` (this build) | Package 2 final (`fdd4cf8`) |
|---|---|---|
| Plays attempted | 76 | 76 |
| Failed starts or stalls | 0 | 0 |
| Start time, median / 95th percentile / longest | 2.7 s / 4.5 s / 15.3 s | 2.7 s / 4.6 s / 18.1 s |
| Longest close | 0.31 s | 0.45 s |
| JavaScript heap | 10 MB in every row | 10 MB in every row |
| File opens per play | 1 in every row | 1 in every row |
| App restarts | none | none |
| Inspector drops | 1 (23:00 UTC, the connection to the app was restored without a relaunch) | 4 |

- Four plays closed by themselves because the film ended (3846, 4793, 4861, 6483 s; last field 1). Plays resume where the previous one stopped, so each film reaches its end after several turns. This is expected and not a failure.
- One slow start of 15.3 s (Big Buck Bunny at 5891 s) recovered with a single open. The app recorded no source failure and no offline event during the run.
- The title lists match the package 2 final soak, so the comparison is like for like. Start times are online times: they include discovery and the media check, so they are not comparable with the LAN cycles of package 2 (p95 about 0.9 s).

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
| 4 | Back from an official app does not return to LORI | OPEN. Cause not established |

## E. TV clean-up on 2026-12-17 (owner-approved)

The owner asked to keep only LORI TV Dev and approved deleting seven other LORI apps.

- Removed: LORI TV (production identity), LORI Home, LORI Remote Probe and LORI Shaka Lab.
- **Not removed:** three old test apps (LORI TV AVPlay Test, LORI TV AVPlay 09B Test, LORI TV HLS 10A Test). The TV refused the uninstall from the PC ("get app info failed" and "uninstall failed[132]"). Stopped after two attempts; the owner removes them with the remote.
- LORI TV Dev data unchanged afterwards: 104 entries, 16 progress records, 2 profiles.

## F. Host tests

639 pass, 0 fail (574 TV, 65 services) at `c28fd59`.
