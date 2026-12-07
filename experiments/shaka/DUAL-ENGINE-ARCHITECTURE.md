# Dual-engine playback: architecture (prepared; Shaka off until DEC-24)

```
Resolver ──► EngineRouter.start(request)
              │  selectEngine(request, capabilities, engineStats)      apps/tv/src/player/engine-select.ts
              ├─► AVPlay SessionController (today; ladder R1–R5, release barrier)
              └─► Shaka SessionController (new adapter; same contract)
                    └─ guard.fetchChecked = Shaka's only networking path (request filter + scheme plugins)
```

## Contract
- Both engines implement the existing `SessionController`: `start`, `release`, `pause`, `resume`, `seekBy`, `tracks`, `selectAudio`, `selectSubtitle`, `state`, `onEvent`, `videoTrack`.
- The resolver, variant fallback, progress, Sleep Timer, Stream Health and the Back release barrier are unchanged.
- **Release:** only one engine is ever active. The router releases the current engine (AVPlay to NONE, or `shaka.destroy()` plus `<video>` emptied) before starting the other. The lab measured `destroy()` at 9–39 ms; AVPlay close p95 is 170–205 ms (regression evidence).
- **Video surfaces:** AVPlay draws on the hardware plane via `<object type="application/avplayer">`; Shaka uses one `<video>`. The router keeps a single visible surface. Two streams never play at once, which also blocks PiP/Multi-Watch until its own device test.

## Automatic selection (`selectEngine`)
1. Shaka disabled: AVPlay. This is today's behaviour.
2. No MSE, DRM, or progressive MP4: AVPlay.
3. Origin not on the guard's exact list: AVPlay.
4. TS before transmux is proven acceptable (SH-06 measurement), or a codec MSE reports unsupported: AVPlay.
5. Shaka failed twice for this format on this TV: AVPlay first, Shaka as fallback.
6. Otherwise: Shaka first, with AVPlay as fallback for engine faults only.

## Fallback rule
`engineFallbackAllowed()` permits a switch only for engine faults: decode, MSE, prepare timeout, no clock advance. A guard or origin refusal, a 401/403, a revocation or a rights decision is **never** retried on the other engine. This keeps AVPlay from becoming a way around the preventive guard.

## Learning
`recordEngineOutcome()` keeps per-device `engine:format` counts, bounded and cleared by a success. They are stored next to the codec learning (`storage/stores.ts` `learning`).

## Work items after DEC-24 approval
1. `player/shaka-session.ts`: the adapter over the lab's proven calls (attach, request filter, scheme plugins, load, destroy, getStats, variant and text tracks). **Done 2026-12-06 (host tested, not bundled):** same contract as AVPlay (compile-time check), guard before every request, guard refusals coded `guard-<reason>` so they never fall back, verified start, bounded destroy (`stuck` otherwise), tracks/seek/ended; in the router a Shaka fault releases Shaka before AVPlay opens (`tests/shaka-session.test.mjs`). Scheme plugins for packaged files stay in the lab until Shaka ships.
2. `player/engine-router.ts`: wraps both controllers and applies `selectEngine`, the release-then-switch rule and learning. **Done (24b3457, host tested; on the TV since 88fbf87 with Shaka absent: AVPlay only).** Items 3–4 need DEC-24 and the owner's approval.
3. Ship Shaka in LORI TV Dev only, with a verified vendor hash at build (as `build-lab.mjs` does). Production follows the M8 gate.
4. Device rows: the Back barrier with Shaka, engine switch mid-title (position preserved), and a soak with both engines.

## Integration point (2026-12-05, Dev app)

**What exists:** `apps/tv/src/player/engine-router.ts` is a `SessionController`, so playback, resolver, progress and the player UI are unchanged.
- Each `start()` asks `selectEngine()` for an engine.
- An engine fault (`engineFallbackAllowed`) releases the failed engine before the other one opens: never two decoders.
- Policy refusals never switch engines.
- Outcomes go to `stores.learning.engines()`.

**Wired into the Dev app with `shaka: null` and the flag off,** so every start goes to AVPlay (tests: `tests/engine-router.test.mjs`).

**Enabling Shaka needs:**
1. DEC-24 decided after the HTTPS experiment.
2. The Shaka controller (an MSE port behind `createSessionController`) with the preventive guard.
3. The owner flag.
