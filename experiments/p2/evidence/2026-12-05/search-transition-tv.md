# Search: keyboard → results transition (Samsung TV, 2026-12-05)

Build: LORI TV Dev at 909bae3 (installed earlier today). Device: UE50M70HAUXXH, Tizen 10, 1920×1080.
Method: Chrome DevTools Protocol on the running dev app. Query "a" (60 results). Done is dispatched as Select/65376 on the mounted input.
Measurements: devtools.timeline traces, longtask observer, rAF gaps. Only temporary probe `<style>` elements were injected; nothing was installed or committed.
These are debugger measurements. **Visual absence of the blackout still needs physical confirmation on the TV.**

## Sequence (measured)
| t after Done | What happens | Owner |
|---|---|---|
| 0–4 ms | keydown handler; focus moves from input to `result-unavailable-0` (focusout/focusin) | app |
| 4–140 ms | style 38 ms + layout 43 ms + prepaint/paint ~40 ms (input blur, card focus, scrollIntoView) | app + engine |
| ~160–480 ms | main thread blocked ~320 ms with no script, style or layout inside (waiting on compositor/raster) | platform |
| ~420–490 ms | Samsung IME finishes closing; window grows 568 → 1080 px; `resize` event | native IME / window |
| +1 frame | `--ui-scale` 0.65 → 1.2 (compact → normal); resize handler and reconcile ~11 ms, prepaint 44 ms | app |
| ~630–800 ms | main thread blocked ~170 ms again, no app work inside | platform |

Totals per transition: about 1.35 s of RasterTask on worker threads and about 200–240 ms of GPU tasks. App main-thread work (style, layout, paint, script) is about 200 ms.

## A/B isolation (RasterTask across the transition)
| Variant (injected CSS) | RasterTask |
|---|---|
| baseline | 1358 ms |
| `#search-results{display:none}` (no cards) | 1336 ms |
| `.app-frame{visibility:hidden}` (no app content at all) | 1356 ms |
| frame hidden + `html,body` plain black | 1354 ms |
| no border-radius / box-shadow | 1428 ms / 1342 ms |
| poster images hidden (earlier run) | 1121 ms |
| idle, no transition (control) | 0 ms (GPU 3 ms) |

Other variants:
- Rendering only 12 cards, or using `content-visibility:auto` on the cards, did not change the longtasks or frame gaps.
- Applying the normal scale early on focusout (before the IME closes) made it worse: maximum gap 300–317 ms instead of 217–283 ms, because the page lays out twice.

Card-to-card focus without the IME also blocks the main thread for 145–178 ms on this TV, with no app work inside.

## Conclusion
- The raster and compositor cost, and the black frames that go with it, are the same with an empty page. They come from the **native IME closing and the window surface resizing (568 → 1080) on the Tizen compositor**, not from LORI's rendering.
- The app-controlled part is about 200 ms of main thread, of the same order as an ordinary focus move on this TV. No app-level change measured here removed the blackout. The compact layout, card count, images and effects were each ruled out.
- Focus is correct and immediate: `result-unavailable-0` within 4 ms, with no duplicate render (same input element, results not rebuilt).
- Per-keystroke typing stays at 3–6 ms per key (`search-typing-tv.md`).

## Decision
- No code change. The compact layout and the mounted field are kept.
- A further mitigation would mean avoiding the IME window resize itself, which conflicts with "preserve compact layout while the keyboard is active". It would also need a Samsung platform setting that has not been verified. Not pursued.
- **Pending: physical confirmation.**
  - Is the remaining dark flash brief (under 0.5 s) and acceptable?
  - Is there no blackout between typed characters?

## Follow-up (same day): physical feedback said the flash is NOT acceptable
Alternatives probed on the TV with the installed build (CDP), without repeating the earlier experiments:

| Probe | Result |
|---|---|
| `navigator.virtualKeyboard.overlaysContent = true` (API present) | Ignored: the window still resizes to 568, and `boundingRect` stays 0. |
| `inputmode="none"` on the field | Ignored: the Samsung IME still opens (568). |
| `readOnly` field, focused | **No IME, no resize (1080 kept).** The field stays focusable and programmatic edits still work. |
| Read-only field → move focus to the first result card (query "a") | **0 resizes**. One 144 ms task and one 133 ms frame gap, the same as an ordinary card-to-card move. Before: a resize, about 1.35 s of raster, gaps of 217–317 ms and the black flash. |

**Change:** a LORI on-screen keyboard is now the default in Search.
- The field stays mounted and focused but read-only, and the keys edit it through the same 150 ms debounce and stale-result guard.
- Done focuses the first result with no layout change.
- Results stay compact in Search.
- The Samsung keyboard stays one key away (native path unchanged), and Remote phone input works unchanged.
- **Open until physically verified on the TV.**
