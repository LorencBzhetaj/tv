# Verification: LORI TV Dev @ a37b38e on the UE50M70HAUXXH (2026-12-05, third pass)

## Package (owner approval 2026-12-05: "Yes, install it")
- Before signing, at commit `a37b38e` (clean tree, apart from the untracked local `.claude/`):
  - full suite: 443 TV + 12 + 10 + 21 + 16 service tests, 0 failures, 0 skipped;
  - `tsc` clean.
- Signed with `package-dev.mjs --signer cli --tmdb` (official Tizen CLI, `LORI_TV_Development`).
  - WGT sha256 `4fbf58c9ad15b0b0da253c84a01de2a9c4ccf8ea6875ea7d8b88bbbd3f0381a6`, 218 entries; script problems: none.
- Extracted-WGT check:
  - id `LoriDv0001.LORITVDev`;
  - the same five privileges;
  - `internet` 0, no `<access>`;
  - CSP unchanged;
  - 218 files, author 217 / distributor 218 references;
  - 0 secret, token, address or relay hits.
- Network restrictions unchanged; production untouched; the Shaka lab is still installed.

## Results

| Check | Result | Evidence |
|---|---|---|
| `[Test]` fixtures after every real title (ac82cb9) | **PASS**: Movies positions 50–51 of 52 (last real at 49); Series 57–58 of 59 | run-1 `catalogOrder` |
| Sports: finished event says "This event has ended." (ac82cb9) | **PASS** (both Results events) | run-1 `sportsAll`; tv-sports-results-ended.png |
| Sports: blocked channel, no channel | **PASS**: "This channel is not available." / "No channel in your lineup" | run-1 |
| Multi-Watch Quick Switch (d6b23d1) | **PASS**, details below | run-1 `multiWatch`; tv-multiwatch-tiles.png |
| Playback cancellation (regression after the player change) | **PASS 30/30**: 0 leaks, always NONE; next play started in 850 ms | run-2 `cancel30` |
| Playback, audio, subtitles, pause, seek; Back release 198 ms; 40/40 round trips; 30/30 cycles (start p95 892 ms, close p95 178 ms, heap 10→10 MB) | PASS | run-2 |
| Live and zap, Sports Watch, Search Back, Profiles/Kids/PIN | PASS | run-3 |
| Performance | INFO: focus p50 51 ms / p95 134 ms; worst long task 363 ms; heap flat at 10 MB | run-3 `perf` |

**Multi-Watch Quick Switch, detail:**
- Pinning three channels showed three tiles: logo badge, number, name, Now/Next, the blocked pin dimmed "Not available".
- A blocked tile never opens.
- The tile for channel 2 started playback in 346 ms.
- CH+ went to channel 1, skipping the blocked pin, in 2.5 s (400 ms coalesce + release + start). CH+ again returned to channel 2.
- Back released to NONE.
- The last-played channel is marked "Watching" (exactly one tile).
- One AVPlay stream at a time throughout.
- Cleanup removed the pins (`multiWatchCleanup`).

## Still with the owner
Search visual acceptance, the exact trailer video (A/B/C), the mini-player appearance and the Screen Mirroring receiver UI.
