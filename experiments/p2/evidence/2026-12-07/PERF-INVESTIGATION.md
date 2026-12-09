# Progressive slowdown investigation — LORI TV Dev c76c550 — 2026-12-07

**Symptom:** start and close times rise about 9 % per 30 minutes of play/close cycles and reset on relaunch. Seen in `../2026-12-06/m9-soak-88fbf87/`, `soak-c76c550/` and `soak-diag-c76c550/`.
- 0 failed cycles in every run.
- JS heap flat (10–14 MB).

**Status: located to one engine phase inside the app's own playback path; the exact code is not yet identified. No fix is applied.** Every claim below comes from a measurement on the UE50M70HAUXXH. The tools are in `tools/tv-regression/`.

## Measurements
| # | Test (tool) | Result | Conclusion |
|---|---|---|---|
| 1 | Page counters per batch over 75 min (`soak.mjs` `pm`, Performance.getMetrics) | Start p50 vs batch index r = 0.99. Vs DOM nodes r = −0.38, listeners −0.33, documents −0.21, layout objects −0.38. Counters swing with GC (13k–54k nodes) and do not trend | Not a DOM, listener or document leak |
| 2 | Fixed in-page workload, slowed (75 min) vs fresh (`bench.mjs`) | JS 93 vs 95 ms; DOM 44 vs 44 ms; timers 429 vs 416 ms | The engine is not slower in general |
| 3 | Heap snapshots, fresh vs after 200 cycles (`heapsnap.mjs`, `heapdiff.mjs`; `heap-c76c550/`) | Per playback: 13 AVPlay listener closures retained by Samsung's `avplay_api.js` (a new listener ID per `setListener`, never removed, counter wraps at 512); +~3,300 code objects. No IDB, promise or observer growth. Performance-entry buffers capped by the browser (200/150) | A bounded listener retention exists in Samsung's wrapper |
| 4 | 1,500 extra `setListener` calls, then a batch | Start p50 842 → 841 ms | Listener count alone does not slow playback |
| 5 | 300 extra debugger evaluations, then a batch | 842 → 848 ms | Not debugger-compiled scripts |
| 6 | UI only: Movies → Details → Back × 300, no playback | 987 / 992 / 975 ms per loop | UI navigation does not slow |
| 7 | IndexedDB: 3,000 overwrites of one key in the app's store | `getAllKeys` 3.4 → 12.4 ms; cycles 840 → 846 ms | Store growth is real but not on the critical path |
| 8 | Direct AVPlay, no app code: open / prepare / play to 0.5 s / close × 600 | Prepare 232 / 235 / 232 ms; play-to-500 532 / 534 / 535 ms; close 134 / 133 / 133 ms | The native player does not slow |
| 9 | CPU profile of one batch, fresh vs after 1 h (`profile.mjs`; `profile-c76c550/prof-*`) | `(program)` 18.7 → 54.7 s; idle 27.2 → 18.8 s; no JS function grows; `sendSyncMessageWithStringReply` 6.2 → 5.9 s | The growth is engine-native time, not JS |
| 10 | Renderer trace, fresh vs after 1 h (`trace.mjs`; `profile-c76c550/trace-*`) | `BlinkScheduler_PerformMicrotaskCheckpoint` **448 ms → 40,052 ms** per batch (+18 % in count). Layout, style, paint, timers and `v8.callFunction` all lower | **The growth is inside microtask checkpoints** |
| 11 | Same cycles run inside the page, **no inspector session attached** for 45 min (`p2.mjs detachedCycles`) | Start 846 / 895 / 952 ms, close 167 / 183 / 199 ms (first 5 min / middle / last 5 min), 725/725 OK | **Not caused by the attached harness session**; real in-app behaviour (the app is still launched in debug mode) |
| 12 | As 11, with `setListener` patched at runtime to register once | 843 / 894 / 955 ms | **Not the AVPlay listener registration** |
| 13 | Fresh launch → 20 cycles → 45 min idle (app on Home, nothing attached) → 20 cycles | Start p50 845 → 857 ms; close p50 166 → 169 ms (one 1.8 s outlier in the second batch, p95 = max at n = 20) | **It grows with the number of playbacks, not with time running**: +1.4 % after 45 min idle vs +12 % after 45 min of cycling |

V8 runtime call statistics (`disabled-by-default-v8.runtime_stats`) return no data on this TV, so test 10 cannot break the checkpoint down further.

## What is known
- **Conditions:** the extra cost appears only when the app's own playback path runs (controller, playback engine, player screen). Neither the native player alone (8) nor the UI alone (6) shows it.
- **Where the time goes:** engine time spent in microtask checkpoints that run app work. A plain checkpoint does not get slower (2).
- **Effect on use:** +12 % start time after 45 minutes of continuous cycling (about 725 playbacks), about +30 % after 2 hours. It stays far inside the player's limits; no failures.

## Next
- Done: test 13 shows the cost accumulates per playback, so something the playback path creates or keeps on each play makes later checkpoints slower.
- **Proposed (needs an install approval):** a diagnostic Dev build, never production. It would expose the playback engine to the harness and add runtime switches that turn off one subsystem at a time:
  - player-screen updates on position events;
  - store writes (health, learning);
  - stream health;
  - the frame's focus reconcile.

  Each 15-minute detached run then removes one candidate. The cause will be fixed with a regression test and shown flat by a controlled soak.

## Bisection with the diagnostic build 2334752 (2026-12-08)
| # | Test | Result | Conclusion |
|---|---|---|---|
| 14 | Detached 30 min with all 7 switches off (focus observer, position UI, labels, learning, progress saves, health writes, player-view events) | Start 845 / 868 / 915 ms, 509/509 OK | None of the switched paths is the cause |
| 15 | Direct AVPlay with the app's exact native call pattern (`getState`, `getCurrentTime` polling, `getDuration` per time event, `setDisplayRect`, `setDisplayMethod`), run in an app that had already slowed | 760 / 761 / 763 ms, close 136 / 136 / 137 ms, 707/707 OK | The native player is not in a slowed state |
| 16 | Phase split, 30 min, fresh launch (`phase-run.mjs`; `../2026-12-08/phase-diag-2334752/`, 501/501 OK, saved every 60 s) | **Press → native open 86 → 169 ms (×2)**; open → playing 787 → 791 ms (flat); Back → native close 154 → 176 ms; close → overlay hidden 34 → 49 ms | **The growth is in the app's own JS before `open`** (Details OK → player overlay → `engine.play` store reads → resolver → engine router → controller), with smaller growth around close. Native time is flat |

Next: time the steps between OK and `open` (overlay and `covering`/`render`, `engine.play` IndexedDB reads for health, ranking and learning, `router.start` engine-stats read, resolver collect/gate/rank) to find the one that grows.

## Root cause found (2026-12-09, diagnostic build 2334752 on the TV)
| # | Test | Result | Conclusion |
|---|---|---|---|
| 17 | Step split inside press → open, 20 min (`stepCycles`; `../2026-12-09/step-diag-2334752/`, 338/338) | Overlay shown 19 → 16 ms; `await` ×5000 benchmark 7 → 7 ms; last transaction → `open` 2 → 2 ms; **6 IndexedDB transactions at start 63 → 112 ms** | The growth is entirely in the IndexedDB reads at playback start |
| 18 | 4,000 read-only transactions on a fresh connection to the app's database | 0.73 → 0.72 ms each | IndexedDB itself does not slow down |
| 19 | Per-transaction timing, 15 min (`../2026-12-09/txkeys-diag-2334752/`) | All six stretch together (health 43 → 60, ranking 5 → 19, the others 1–2 → 4 ms) | The reads are waiting on a busier main thread, not slow themselves |
| 20 | 600 show/hide toggles of the player overlay, **no playback** | Press → open 75 → 205 ms; transactions 51 → 182 ms | **Reproduced without playback** |
| 21 | 600 toggles of only the `<object type="application/avplayer">` (overlay shown) vs 600 overlay toggles with the object kept `display:none` | Object only: 80 → 197 ms. Overlay without object: 77 → 84 ms | **Cause: each time the AVPlay `<object>` goes from `display:none` to rendered, the TV creates a new native plugin instance, and the main-thread cost accumulates until relaunch.** The app did this on every playback, because the object sat inside the overlay that is `hidden` when the player closes |
| 22 | Fix simulated at runtime: the object moved once into a persistent layer behind the app, 20 min (`../2026-12-09/plane-sim-2334752/`, 358/358) | Press → open **41 / 41 / 42 / 42 ms**; transactions 17 → 20 ms; Back → close 151 → 151 ms; close → hidden 30 → 30 ms | **Flat, and about half the previous fresh-launch time** |

This explains every earlier observation:
- it grows per playback, not with time (13);
- it resets on relaunch;
- it is native time, inside microtask checkpoints, with no JS heap growth (9, 10);
- direct AVPlay stayed flat (8, 15) because it never toggled the element;
- none of the seven switched app paths mattered (14).

**Fix (0112b5f):** `player-view.ts` puts the surface in `.player-plane` (`position: fixed; inset: 0; z-index: -1; pointer-events: none`) before the frame. It is created and rendered once and never hidden. The overlay keeps its own show/hide, and the frame's existing transparency while playing (`data-player='open'`) lets the video show through. Regression test: `tests/player-surface.test.mjs` (fails on the old code). Browser check: the video is visible while playing; Details is unchanged after close.

The diagnostic switches (2334752) were removed again; `playback.ts`, `frame.ts` and `build-dev-stage.mjs` are identical to before them. The built fix was installed on the TV with the owner's approval (ec92d40, sha256 0ce8266a…71de).

## Validation on the TV (2026-12-09, ec92d40)
| Run | Result |
|---|---|
| 30-min phase soak (`../2026-12-09/phase-fix-ec92d40/`) | 536/536. Press → open 42 → 43 ms (baseline 86 → 169); open → play 777 → 775; Back → close 151 → 150; close → hidden 30 → 30 |
| 2-hour soak (`../2026-12-09/soak2h-fix-ec92d40/`) | 2130/2130, 0 fails, 0 reconnects. Press → open 41 → 42 ms; open → play 775 → 785 ms (native AVPlay); transactions 18 → 20 ms; `await null` ×5000 3 → 3 ms |
| Functional regression (`../2026-12-09/regression-fix-ec92d40/`) | PASS: play, audio eng → sqi, subtitles, pause, ±10 s, Back release, resume, Back during prepare, 30 cancels (0 leaks), external subtitles, series, series progress, rewatch, first-open failure and retry, Live, zapping, Guide, Multi-Watch, settings, search Back, rails. Two harness fixes, not app changes: `seekReady` reran after the cold-start catalog load; `rewatch` uses the 60 s episode, since the 10 s resume-back rule shows no resume point on a 12 s clip |

**M1 resolved.**
