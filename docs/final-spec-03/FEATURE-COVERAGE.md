# LORI TV — Feature Coverage

**Revision 3 (Final-Spec-03)** · 2026-11-29. The implementation rows are unchanged from revision 2; new requirement groups are counted in §8.
**Revision 2** · 2026-11-23 · Repository HEAD `150fb69` (`checkpoint/b0-2026-11-21`) plus the uncommitted `experiments/samsung-h` fixes. Revision 1 is preserved in `..\Final-Spec-01\`.

The code state is unchanged since revision 1. Revision 2 adds design-status rows for the 2026-11-23 decisions (DEC-01, 04, 11 user-approved, not yet recorded; DEC-24 retained blocked). **Approval of a design does not change an implementation status.**
Each row was checked against the code. Where a feature is absent, `grep` over `apps/tv/src` found no implementation.

## Status meanings

| Status | Meaning |
|---|---|
| **ACCEPTED-TV** | Implemented, and accepted on UE50M70HAUXXH. These are user-confirmed physical results, not stored photos |
| **IMPLEMENTED-LOCAL** | In code with passing local tests (216/216 on 2026-11-23); no device acceptance |
| **PILOT** | Development-only code outside the production entry point |
| **PARTIAL** | Some model or code exists; the feature as specified does not |
| **MISSING** | No code |
| **UNVERIFIED-HW** | Depends on Samsung behavior that has not been tested |

## 1. Platform and shell

| Feature | Status | Evidence |
|---|---|---|
| Production app identity and signed package (M3) | ACCEPTED-TV (RECORDED) | `O12p0Tvvrb.LORITVProduction`, WGT SHA `033d277b…`, re-hashed 2026-11-23 |
| Home frame, sidebar, view modes Full/Standard, EN/SQ, exit dialog | ACCEPTED-TV | `frame.ts`, `preferences.ts`, `locales.ts` |
| D-pad focus graph, history, Back, exit | ACCEPTED-TV | `focus-manager.ts`, `navigation-stack.ts`, `remote-input.ts` |
| Optional key registration (media, colour keys) | IMPLEMENTED-LOCAL (disabled by default) | `tizen-keys.ts` `configureOptionalKeys` |
| IME Done key 65376 | **MISSING** | Not in `remote-input.ts` |
| Network access in the production package | **MISSING**; **DEC-24 USER-RETAINED BLOCKED** (2026-11-23) until the gate prerequisites and AC-NET-1..3 hold | `config.xml`: `connect-src 'none'`, `media-src 'none'`, no privileges |
| Asynchronous Back guard for player release | **MISSING** (N5) | `navigation-stack.ts:7,15-17` |
| Sidebar destinations other than Home and Settings | **MISSING** (disabled "later") | `frame.ts:30-33` |

## 2. Content and catalog

| Feature | Status | Evidence |
|---|---|---|
| 13-record canonical schema, validation, budgets | IMPLEMENTED-LOCAL | `content/model.ts`, `validation.ts` |
| Provider registry, rights pins, device evidence | IMPLEMENTED-LOCAL | `registry.ts` |
| Eligibility projection (8 dimensions) | IMPLEMENTED-LOCAL | `eligibility.ts` |
| Signed revisions, LKG, rollback, revocation | IMPLEMENTED-LOCAL with a test-only signer and in-memory state (S1, N14, N15 open) | `publisher.ts` |
| Bounded refresh and transport | IMPLEMENTED-LOCAL, fixture ports | `refresh.ts`, `provider-transport.ts` |
| M3U parser | IMPLEMENTED-LOCAL, discovery data only (L3) | `live-m3u.ts` |
| External IDs (TMDB/IMDb), people, credits, ratings, release dates, runtime | **MISSING** | Not in `model.ts` |
| WorkKey cross-provider identity | **MISSING** | — |
| TMDB metadata adapter | **MISSING** | No TMDB code |
| Real catalog providers | **MISSING**; none approved | ARCHITECTURE §15: "No named integration is approved" |
| Production signature scheme, host, freshness authority | **MISSING**; direction approved 2026-11-06 | ADR-004/008 refinement |
| Persistent catalog/policy storage on the TV | **MISSING** (S1) | No IndexedDB code |
| Projection cache (N4) | **MISSING** | — |

## 3. Discovery UI

| Feature | Status |
|---|---|
| Movies screen | MISSING |
| Series screen | MISSING |
| Details (movie and series) with one primary action | MISSING |
| Seasons and episodes | MISSING (model only: `Series`, `Season`, `Episode`) |
| Global and category search | MISSING |
| Search by actor | MISSING (no person data) |
| Continue Watching rail | MISSING |
| Watchlist, Favorites | MISSING |
| Profiles, PIN, parental | MISSING (ADR-006 open) |
| Settings → Provider management | MISSING |
| Settings (language, view mode) | ACCEPTED-TV (M3 subset) |

## 4. Playback

| Feature | Status | Evidence |
|---|---|---|
| AVPlay packaged MP4 | ACCEPTED-TV in diagnostic R6; PILOT in `dev-avplay.ts` (09B) | PHASE_TRACKER Phase 00 |
| AVPlay HTTPS HLS VOD | ACCEPTED-TV in diagnostic R8; PILOT `dev-hls-pilot.ts` (10A; TV result USER-REPORTED) | — |
| AVPlay live HLS with startup, stall, reopen, Go Live | PILOT `dev-live-hls-pilot.ts` (10B). Local feed decode-validated; **no signed package, no TV test** | B0 report |
| Packaged local HLS | FAIL on TV (R7, `NOT_SUPPORTED_FORMAT`) | PHASE_TRACKER |
| Single Playback Session Controller | **MISSING** (three duplicated lifecycles) | X1 |
| Production player route | **MISSING** | — |
| Automatic resolver and sequential fallback | **MISSING**. Design USER-APPROVED 2026-11-23 (DEC-01, not yet recorded); budget values PROPOSED and HW-DEPENDENT (DEC-02) | — |
| Next-episode autoplay (optional, default Off) | **MISSING**. Design USER-APPROVED 2026-11-23 (DEC-11, not yet recorded); values PROPOSED (DEC-27) | — |
| Release between sources (time bound) | UNVERIFIED-HW (H6) | — |
| Recovery from a hung `prepareAsync` | UNVERIFIED-HW (H7); code wedges (A3) | `dev-avplay.ts:91` |
| Audio track selection | **MISSING**; UNVERIFIED-HW (H11) | No `getTotalTrackInfo` / `setSelectTrack` |
| Subtitle selection, in-stream or external | **MISSING**; UNVERIFIED-HW (H11) | — |
| MPEG-TS over HTTP | UNVERIFIED-HW (H10-2) | — |
| DASH, DRM | Not in scope; UNVERIFIED | — |
| Resume and playback history | **MISSING** | — |
| Hidden app release | PILOT (all three pilots) | Audit 02 §A.4 |

## 5. Live TV

| Feature | Status |
|---|---|
| Channel list UI | MISSING |
| XMLTV EPG parser and Guide | MISSING (model `Programme` only) |
| Zapping | MISSING |
| Stream health UI | MISSING (pilot watchdog logic exists) |
| Sleep Timer | MISSING |
| Mini-player / PiP | MISSING; feasibility-gated, OFF |

## 6. User-source lane

The lane design was USER-APPROVED on 2026-11-23 (DEC-04, not yet recorded). Production is blocked by DEC-24, and the cold-start scope is open (DEC-26). The implementation statuses below are unchanged.

| Feature | Status |
|---|---|
| Lane separation from the signed catalog (AC-LANE-1..4) | MISSING |
| Jellyfin adapter | MISSING |
| M3U user playlist (on the TV) | PARTIAL (parser exists; no on-TV lane, storage or UI) |
| Xtream adapter | MISSING; URL forms UNVERIFIED-HW (H10) |
| Credential store | MISSING; UNVERIFIED-HW (H8/H9) |
| LAN HTTP / self-signed HTTPS | UNVERIFIED-HW (H4/H5) |
| Runtime CSP narrowing | UNVERIFIED-HW (H2); experiment harness fixed (D1–D3, 8/8 local tests) but not run on the TV |

## 7. Samsung experiments H1–H11

| Experiment | Question | Status |
|---|---|---|
| H1 | Is AVPlay bound by CSP / `<access>`? | NOT EXECUTED |
| H2 | Can a runtime meta CSP narrow but not widen? | NOT EXECUTED; harness fix uncommitted |
| H3 | What does `<access>` control? | NOT EXECUTED |
| H4 | LAN HTTP fetch and AVPlay | NOT EXECUTED |
| H5 | LAN HTTPS with a self-signed certificate | NOT EXECUTED |
| H6 | Release timing | NOT EXECUTED |
| H7 | Hung or slow prepare | NOT EXECUTED |
| H8 | WidgetData storage | NOT EXECUTED |
| H9 | KeyManager storage | NOT EXECUTED |
| H10 | Xtream URL forms, TS | NOT EXECUTED |
| H11 | Audio and subtitle tracks | NOT EXECUTED |

Four unsigned stages exist in B0 `H-experiments/`, but they **predate the fix** and must not be signed (`SAMSUNG-HARDWARE-READINESS.md`).

## 8. Summary counts (final product features in `FINAL-PRODUCT-SPECIFICATION.md`)

| Group | Requirements | Fully done | Partial / pilot | Missing |
|---|---|---|---|---|
| Discovery and metadata FR-D | 8 | 0 | 2 (D5, D6 model only) | 6 (incl. new D8) |
| Search FR-S | 6 | 0 | 0 | 6 (incl. new S6) |
| Playback FR-P | 12 | 0 | 4 (P4, P9, P10, P12 as pilots) | 8 |
| Progress FR-H | 6 | 0 | 0 | 6 |
| Live FR-L | 4 | 0 | 1 (L3 pilot logic) | 3 |
| Providers and settings FR-M | 5 | 0 | 1 (M5 partial: language and view mode) | 4 |
| **Add-ons FR-A** (new) | 5 | 0 | 0 | 5 |
| **Ranking and recovery FR-R** (new) | 4 | 0 | 2 (R2 clock-advance check and R3 single reopen exist in the 10B live pilot) | 2 |
| **Handoff FR-X** (new) | 2 | 0 | 0 | 2 |
| **Core total (R1)** | **52** | **0** | **10** | **42** |
| Extensions FR-E1..E9 | 9 | 0 | 0 | 9 (planning documents only) |

The accepted shell, focus engine and Content Engine core are **foundations**. None of the 52 core requirements and none of the 9 extensions is complete today.

**Revision 3 (Final-Spec-03, 2026-11-29)** adds FR-D8, FR-S6, FR-A1..5, FR-R1..4, FR-X1..2 and FR-E1..9. The code state is unchanged: HEAD `150fb69`, verified 2026-11-23; the repository status is identical on 2026-11-29.
