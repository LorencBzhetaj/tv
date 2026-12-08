# TV regression harness (LORI TV Dev on the Samsung, over the web inspector)

Drives the installed **LORI TV Dev** package from a PC through the Tizen web inspector (CDP). Remote keys are synthesized `KeyboardEvent`s with Tizen key codes. Native player state comes from `webapis.avplay`. Read-only towards the TV: nothing changes TV settings. The TV address is never committed: pass it as `LORI_TV=<ip>:<sdb-port>`.

| File | Use |
|---|---|
| `launch.sh` | Debug-launch the app and forward the inspector port |
| `p2.mjs` | P2 suite: `boot remote screens detailsWatchlist search settings play sleep backRelease continueRail resumePlay backDuringPrepare cancel30 roundTrips cycles=N` |
| `reg2.mjs` | Integrated suite: `live guide sports sportsAll catalogOrder multiWatch multiWatchCleanup series seriesProgress seriesAfterRelaunch lineup engine seekReady epgSearch wtw rails searchBack settingsNav profiles perf miniProbe trailer=A/B/C mirrorLaunch visLog` |
| `soak.mjs` | M9 long run: `node soak.mjs 9301 4 soak.jsonl` (20-cycle batches, relaunch every 2 h) |
| `soak-summary.mjs` | `node soak-summary.mjs soak.jsonl`: cycles, failures, harness drops (unknown, never passes), per-hour medians, heap; exit 1 on any failed cycle |
| `phase-run.mjs` | `node phase-run.mjs <min> <outDir> [--no-launch] [--drop-at <s>]`: in-page phase soak (press→open, open→playing, Back→close, close→hidden). Appends new rows to `phase.jsonl` after every batch, re-forwards the saved inspector port after an SDB drop (never relaunches), stops with `app-gone` if the app is closed, keeps the PC awake only while it runs |
| `phase-summary.mjs` | `node phase-summary.mjs <outDir>`: phase medians per 5-minute window |
| `reconnect.sh` | Re-forwards the running app's inspector from `.inspector-remote-port` (written by `launch.sh`) |
| `cdp.mjs`, `cap.mjs` | Evaluate an expression / capture the page (video is on the hardware plane and shows black) |

Notes:
- `trailer=*` and `mirrorLaunch` hand off to another app. The inspector connection drops while LORI is in the background; relaunch with `launch.sh` afterwards.
- `profiles` creates a temporary kids profile and a test PIN, then removes both.
- `miniProbe` resizes the AVPlay surface from the inspector only. The mini player stays disabled in the app.
- `seriesProgress` lets the stream verify (about 3 s) before seeking: the controller refuses seeks while it still verifies. It completes E1 (the player closes itself at the end) and leaves E2 part-watched.
- `engine` checks that AVPlay owns playback (no `<video>` source, no Shaka global) through the engine router.
- Evidence of past runs: `experiments/p2/evidence/<date>/`.
