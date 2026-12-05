# Search: two-column LORI keyboard on the TV (build 59a4d96, installed 2026-12-05)

**Status:** OPEN. Automated checks on the TV are done; the physical check is the user's.

## Package checks before install
- `LORITVDev.wgt`, sha256 `11db8051…5555`, 218 entries.
- Identity `LoriDv0001.LORITVDev`.
- CSP: `connect-src 'none'`, `media-src 'self'`, `img-src 'self'`.
- Privileges:
  - filesystem.read;
  - tv.inputdevice;
  - application.launch;
  - application.info;
  - keymanager.
- No `internet` privilege and no `<access>` entries.
- Signatures:
  - the author signature covers 217 references and includes `config.xml`;
  - the distributor signature covers 218 references.
- The package contains no keys, tokens or device addresses.

## Measured on the UE50M70HAUXXH (CDP over SDB; keys sent as remote keydown events)
| Check | Result |
|---|---|
| Layout at 1920×1080 | Field 58–922 px. Keyboard x 58–1046, y 384–758. Results x 1075–1862. The result card for "dune" sits at y 533–852, inside the viewport |
| Typing "dune" with arrows + OK | 3–6 ms per key. Focus stays on the key. Results update from 60 to 11 to 2 to 1 cards. 0 resizes |
| Keyboard → results (Right from the last key in a row) | 9–10 ms, three runs. 0 long tasks, 0 frame gaps over 40 ms, 0 resizes |
| Results → keyboard (Left) | 8–11 ms, three runs. 0 long tasks, 0 gaps, 0 resizes |
| Show results | Focus reaches the first result in 16–21 ms. 0 resizes, innerHeight stays 1080. One 141–178 ms task while the 60-card "a" result list renders |
| Focus visibility | Key: 3 px blue outline (#48A9FF) plus a halo. Card: the same outline plus 1.04 scale and a white border |
| Delete / Clear | "ëç -'" → "ëç -", then "". Focus stays on the action key |
| EN/SQ characters | ë, ç, space, -, ' are typed correctly |
| Phone input (value set programmatically) | Results update ("breaking" → Breaking Bad). Focus is unchanged |
| Samsung keyboard (optional) | The field becomes editable and the IME opens (window shrinks to 568 px, as expected for the native IME). "LORI keyboard" restores the read-only field, 1080 px and focus on osk-1-0 |
| Kids Mode, Dynamic Catalog | Host tests only: 392/392 app tests, including catalog-feed and Kids. Not exercised on the TV |

## Found and fixed after install (not in the installed build)
- **Problem:** Back on a result card left Search and went Home.
- **Spec:** UI_UX_SPEC Global Search says "Back closes keyboard first, preserves query; next returns origin".
- **Fix:** Back from a result or suggestion now returns to the last key used and keeps the query. The next Back leaves Search.
- **Coverage:** host-tested. It needs a new sign and install to reach the TV.

## Back fix on the TV (build 29d0f9e, package sha256 e4fd745f…bdc68, 218 entries; installed 2026-12-05)
- Package checked before install:
  - identity `LoriDv0001.LORITVDev`;
  - CSP unchanged (`connect-src 'none'`, `media-src 'self'`) and the same five privileges, with no `internet` and no `<access>`;
  - author and distributor signatures present (217 and 218 references);
  - TMDB token absent from app.js.
- Results → keyboard: Back from a result card returns focus to the last LORI key used, with the query kept (`dune`) and results unchanged. No long tasks, no frame gaps.
- Back from the keyboard returns to Home, then to the exit dialog, as specified.
- A second Back within the navigation stack's guard window is ignored on purpose, to protect against double presses. Scripted presses 400 ms apart showed this.
- Screenshot: `tv3-search-back-restored.png`.
- **Status: OPEN until the owner confirms the physical experience.**
