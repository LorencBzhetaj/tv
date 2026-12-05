# Trailer handoff — physical A/B/C test (LORI TV Dev, build fe8d9c0)

**Status:** OPEN. No format is confirmed. The trailer is not marked working until you report a result.

## What each button sends (Tizen ApplicationControl to the YouTube app)
| Button | Operation | URI | Extra data |
|---|---|---|---|
| **Trailer** (default = B) | same as B | | |
| **Trailer test A** | default | none | `PAYLOAD = {"values":"v=<key>"}` |
| **Trailer test B** | view | `https://www.youtube.com/watch?v=<key>` | `PAYLOAD` as A |
| **Trailer test C** | view | `https://www.youtube.com/tv#/watch?v=<key>` | none |

Only `PAYLOAD` is allowed as extra data (one value, at most 300 characters). Nothing is fetched by LORI; no network permission was added.

## Steps (about 5 minutes)
1. Open LORI TV Dev → Search → type `dune` → open **Dune: Part Three** (any title with a trailer works).
2. Press **Trailer test A**. Note what YouTube shows:
   - **PASS** — the exact trailer starts (or opens on its page);
   - **PARTIAL** — YouTube opens on Home or search;
   - **FAIL** — nothing opens, or LORI's status line shows an error (write the reason).
3. Press **Back** (or Return) until LORI is in front again. Check:
   - you are on the same Details screen;
   - focus is on the button you pressed.
4. Repeat steps 2–3 for **Trailer test B** and **Trailer test C**.
5. Report e.g. "A partial, B pass, C fail; Back OK".

## Afterwards
- One PASS: that format becomes the only one; the other formats and the three test buttons are removed.
- No PASS: I prepare a feasibility proposal for the official YouTube embedded player (IFrame API), which needs a separate network approval; nothing is enabled before that.
