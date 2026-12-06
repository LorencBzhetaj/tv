# TV verification — integrated build 88fbf87 (2026-12-06)

**Installed:** `LoriDv0001.LORITVDev` built from HEAD `88fbf87` (clean tree), package sha256 `7166842fded4b2f335c9a42770dd157f27b1f57d44206d0a4264336544a9b3f4`, signed with the existing development certificate, installed with the official Tizen CLI. Only the Dev app was installed; the production app `O12p0Tvvrb.LORITVProduction` was not touched. TV: UE50M70HAUXXH (Tizen). The TV address is not recorded.

## Pre-install checks (all passed)
| Check | Result |
|---|---|
| HEAD / tree | `88fbf87`, only `.claude/` untracked |
| Tests | 519/519 (458 TV + 12 + 10 + 21 + 18), 0 skipped; `tsc --noEmit` exit 0 |
| Identity | `LoriDv0001.LORITVDev` |
| Privileges | filesystem.read, tv.inputdevice, application.launch, application.info, keymanager (unchanged); internet 0; `<access>` 0 |
| CSP | `connect-src 'none'; media-src 'self'` (unchanged) |
| Signatures | 218 files; author-signature 216 file refs + `#prop`, signature1 217 file refs + `#prop`; every SHA-512 digest matches; no unsigned file |
| Secrets / code | no TMDB token, private key, Bearer, LAN address, relay path, `ws://`/`wss://`, WebSocket, RTCPeerConnection, `fetch(`, XMLHttpRequest or cast-file code; `shaka` appears only in the router's selection code (`shaka:null`, `shakaEnabled:!1`) |
| Production | no production file changed since the last installed commit (753a725) |

Install note: the first attempt failed because the TV's Developer Mode host IP no longer matched this PC (DHCP change). The owner corrected it on the TV; the same signed package was then installed without rebuilding.

## Hardware results
| # | Run | Result |
|---|---|---|
| 01 | boot | ready, AVPlay present, `<object>` surface, heap 11 MB |
| 02 | lineup | Settings → Sources: "Channel lineup · signed version 1, 3 channels · test signature (development build only)"; Live shows the 3 lineup channels (3rd blocked) — `screens/settings-sources-lineup.png` |
| 03, 12 | engine | AVPlay `PLAYING` during playback, no `<video>` source, `window.shaka` undefined, AVPlay `NONE` after close — one player, AVPlay through the router, Shaka absent |
| 05 | series | all three episodes play (start 0.85–0.98 s), player titles "· S1 E1/E2/E3", durations 12 s / 60 s / 12 s match the clips, Back returns to Details, AVPlay `NONE` after each |
| 06 | series progress | E1 played to the end → player closes itself → row "Watched"; E2 left part-watched → row "Continue mm:ss", primary "Continue S1 E2 · mm:ss"; Home Continue Watching shows the series card first; from the card, the primary resumes E2 (60 s clip) 10 s before the saved point — `screens/series-details-episodes.png`, `screens/home-continue-watching.png` |
| 04 | after relaunch | Watched / Continue state and the Continue Watching card persist (IndexedDB) |
| 07 | movie | start 687 ms; audio eng→sqi; subtitles eng with cue "LORI subtitle test two"; pause holds position; +10 s / −10 s seek; Back releases in 197 ms, focus on Details |
| 08 | live | 3 channels, start 449 ms, CH+ to channel 2, Back closes, AVPlay `NONE` |
| 09 | Multi-Watch | blocked pinned tile refused; tile start 357 ms; CH+ wraps within pins skipping the blocked one; exactly one active tile; cleanup leaves 0 tiles |
| 10 | cancel30 | 30/30 cancellations at 0–1500 ms, 0 leaks, AVPlay `NONE` each time |
| 11 | cycles=30 | 30/30; start p50 844 / p95 880 / max 892 ms; close p50 166 / p95 177 / max 206 ms; heap 10 → 10 MB |
| 12 | catalogOrder | Movies: `[Test]` metadata fixtures after all real titles. Series: the only *playable* series, "LORI Test Series [Test]", sorts first because playable titles come first (same rule that puts the playable test clips first in Movies). Flagged by the harness check; by design, not a regression |

## Findings
1. **Player title on series primary action (fixed locally after this run, not on the TV):** resuming from the Details primary button (or via Continue Watching) showed "LORI Test Series [Test]" without the "· S1 E2" tag. The episode itself was correct (60 s clip, correct position). Fix and test in the commit that adds this folder; it reaches the TV with the next approved install.
2. **Seeks during stream verification (existing behaviour):** the controller refuses ±10 s for about the first 3 s after start while it verifies playback. The first harness attempt seeked too early; the scenario now waits. Candidate for UI polish (disable the buttons until ready).
3. **Resume label "Continue … · 00:00"** appears when an episode was stopped in its first 10 s (resume backs off 10 s). Correct per policy; wording candidate for UI polish.

No security check failed. No networking, Dynamic Catalog, deployment, push or production change.
