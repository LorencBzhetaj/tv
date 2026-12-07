# Soak with batch timing — LORI TV Dev c76c550 — 2026-12-07

**Purpose:** investigate the second-hour slowdown seen in `../../2026-12-06/m9-soak-88fbf87/`, using per-batch wall time (`batchMs`) next to the player's own start and close timings.

**Run:** `soak.mjs 9301 3 soak.jsonl` from 02:49Z. The app was relaunched at the 2 h mark. Read-only harness; no package, network or TV setting changed.

## Results
| | Value |
|---|---|
| Batches with results | 87 (1740 / 1740 cycles OK, 0 failures) |
| Harness drops | 2 (batches 76 and 88). Batch 88 hung for 2.9 h — see below |
| JS heap | 10–14 MB, no growth |

Per 30 minutes after a launch:

| Window | Batches | batchMs median | Start p50 | Close p50 | 20 × (start + close) |
|---|---|---|---|---|---|
| 0–30 min | 25 | 71.9 s | 872 ms | 179 ms | 21.0 s |
| 30–60 min | 21 | 84.6 s | 955 ms | 201 ms | 23.2 s |
| 60–90 min | 21 | 87.8 s | 1039 ms | 221 ms | 25.2 s |
| 90–120 min | 17 | 98.3 s | 1136 ms | 238 ms | 27.5 s |
| after relaunch | 4 | 69.5 s | 846 ms | 175 ms | 20.4 s |

## What the timing shows
1. **The slowdown is steady and tied to time since launch, not to the hour mark.**
   - Start p50 rises about 9 % per 30 minutes: 872 → 1136 ms after 2 h, +30 %.
   - Close rises by the same proportion: 179 → 238 ms.
   - A relaunch resets both at once: 846 ms / 175 ms.
   - The 88fbf87 soak shows the same pattern; its per-hour medians hid the trend.
2. **Not the harness transport.** A batch is one CDP call: the 20 cycles run inside the page, and nothing crosses SDB while the cycles run. Batch time grew by 26.4 s. Of that:
   - the player's own start and close timings explain 6.5 s;
   - the other 19.9 s is in-page work that also got slower (screen navigation, focus and rendering between cycles; the harness's fixed sleeps are constant).

   So the whole page slows down — JS, rendering and the native player alike — while JS heap stays flat.
3. **Not yet identified:** what accumulates. Candidates are DOM nodes, event listeners, layout objects or a renderer/native resource that the JS heap does not show. The diagnostic soak `../soak-diag-c76c550/` records the page's own counters per batch to decide this.

## Batch 88: harness hang (fixed)
- After the relaunch, the SDB connection to the TV dropped. The TV still answered on the network, and SDB reconnected later without any TV action.
- `cdp.mjs` had no timeout, so batch 88 waited 2.9 h and the soak ended late.
- Fixed in `91ead2e`: CDP calls fail after a bound or on a closed socket, and soak batches are bounded at 10 minutes. This was a harness defect, not an app failure; the cycles in that batch count as unknown.

## Related fix
The player controller's diagnostic `generationLog` grew by 2 entries per playback for the app's lifetime. It is now capped at 200 (`91ead2e`, test in `player-session.test.mjs`). It is far too small to explain a 30 % slowdown, so it is not claimed as the cause.
