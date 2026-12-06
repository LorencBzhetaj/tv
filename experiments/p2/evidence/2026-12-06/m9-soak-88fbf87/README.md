# M9-style soak — installed Dev build `88fbf87` — 2026-12-06

**What this is:** a 4-hour play/close soak of the LORI TV Dev build that was installed and verified on the Samsung UE50M70HAUXXH (identity `LoriDv0001.LORITVDev`, commit `88fbf87`, see `../integrated-88fbf87/`).

**What it is not:** the M9 release gate. M9 needs the M8 gate build (production manifest, DEC-10 trust, DEC-24 decided). This run only shows how the current player and app behave over hours on the real TV.

## Method
- Harness: `tools/tv-regression/soak.mjs 9301 4 soak.jsonl`. It runs the existing `cycles` scenario in batches of 20 (open a `[Test]` VOD, verify playback, close, check one player only). It relaunches the app every 2 h.
- Read-only harness over the Dev build's inspector port (loopback forward through SDB). No package changes, no network changes, no TV settings changes.
- Window: 08:41:48Z → 12:41:44Z.

## Results

| | Value |
|---|---|
| Batches | 170 (165 with results, 5 empty, see below) |
| Play/close cycles | **3300 / 3300 OK, 0 failures** |
| Start p50 / p95 (median of batches) | 915–1070 ms / 983–1228 ms |
| Start, worst batch maximum | 3796 ms (batch 84); next 3495, 3378, 3163 ms |
| Close p50 (median of batches) | 188–229 ms; worst batch p95 469 ms |
| JS heap used | 10–14 MB the whole run (11 MB at start, 12 MB at end) |

Per hour (relaunch at the start of hours 1 and 3):

| Hour | Batches | Start p50 | Start p95 | Close p50 | Heap |
|---|---|---|---|---|---|
| 1 | 46 | 915 | 1000 | 190 | 10–14 |
| 2 | 36 | 1070 | 1227 | 229 | 10–14 |
| 3 | 46 | 912 | 983 | 188 | 10–14 |
| 4 | 37 | 1070 | 1228 | 224 | 10–12 |

## Findings
1. **No leak in JS memory and no failed cycle.** Heap stays flat and every cycle passed the one-player and close checks.
2. **Start and close slow down by about 17 % in the second hour after a launch and recover after relaunch.** The pattern repeats (hours 2 and 4). JS heap does not grow, so the cause is outside the JS heap: AVPlay/native resources, the inspector connection, or the TV itself. The four slow batches (3.2–3.8 s maximum) are all in hours 2 and 4. This is still well inside the player's limits (prepare timeout, verification deadline), but it is the item to watch in the real M9 soak. Next check: the same soak with the inspector detached between batches, to separate harness load from the app.
3. **Five batches (73, 76, 83, 162, 166) returned empty inspector output** ("Unexpected end of JSON input" in the harness). Each was followed straight away by a good 20/20 batch, and the app kept running. This is the harness transport (CDP over SDB forward), not an app failure; it also falls in hours 2 and 4. The harness counts these as unknown, not as passes.

## Files
- `soak.jsonl` — one line per batch: time, batch, cycles run/ok, failures, heap before/after (MB), start and close p50/p95/max (ms).
