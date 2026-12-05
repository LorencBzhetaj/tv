# Search typing fix on the Samsung TV — 2026-12-05 (signing and install user-approved)

- Package: `LORITVDev.wgt` built from the clean tree at `ef45fcd`, with the TMDB catalog.
  - sha256 `a81ddc94164e6ff9ba807b9955e75b66ea356ab7fcd9d4261ffa506a85d3525d`, 218 entries.
  - Package check: no problems. No relay code in the bundle, and `connect-src 'none'` is unchanged. Install completed.
- Runtime check (inspector on the TV; text entered as `input` events, as the Samsung IME delivers it):

| Check | Result |
|---|---|
| Field kept | Same `<input>` element throughout. It was removed from the DOM 0 times and blurred 0 times. Focus stayed in `search-input`. |
| Per-letter handler cost | 6.4, 4.8, 3.2, 3.7, 3.6, 3.5, 2.9, 3.2 ms |
| Results after the last key | 141 ms (150 ms debounce) |
| Rapid typing and deletion | "breaking" → Breaking Bad. Then 8 deletes and "dune" typed fast → Dune: Part Three. No stale results. |
| IME Done (65376) | Default prevented, the pending search ran, and focus moved to the newest results (`suggest-0`) |
| Memory | JS heap 10 MB |

- **Still needs the user's eyes:** confirm that the Samsung on-screen keyboard no longer blacks out between letters. The inspector cannot see the native IME layer.
