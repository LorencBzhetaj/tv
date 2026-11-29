# LORI TV — Final Product Specification (Final-Spec-03)

Version 2.0 · 2026-11-29 · Specification only. Final-Spec-02 is preserved in `..\Final-Spec-02\`.

**Status of decisions:**
- **User-approved (not yet recorded as ADRs):** DEC-01 automatic fallback, DEC-04 user-source lane, DEC-11 optional autoplay (Off by default).
- **Retained blocked:** DEC-24, the production network gate.

All other decisions are listed in `DECISIONS-AND-OPEN-QUESTIONS.md`.

**Section references.** "§n" refers to `FINAL-ARCHITECTURE.md`.

**Requirement IDs.**
- IDs FR-D/S/P/H/L/M from Final-Spec-02 are kept with the same meaning.
- New groups: FR-A (add-ons), FR-R (ranking and recovery), FR-X (handoff), FR-E (extensions).

## 1. Product statement

LORI TV is a personal Samsung Tizen 10.0 app for UE50M70HAUXXH. The core flow:
1. Search for any movie, series or channel.
2. Press **one** Play/Continue button.
3. LORI ranks the eligible authorized sources and plays them directly with AVPlay. If a source fails, it recovers or falls back to the next one automatically and tells the user.
4. If nothing can play in LORI, Details offers "Watch on <official app>", or "Unavailable".

Content comes from three lanes:
- **A.** Authorized catalog providers, as native adapters plus LORI's own signed static add-ons.
- **B.** The user's own sources: Xtream, M3U, Jellyfin, and opt-in data-only add-ons.
- **C.** Official-app handoff.

LORI never hosts video. It needs no PC and no Jellyfin. It never scrapes, extracts from embed hosts, executes remote code, uses torrents or debrid, or bypasses DRM, geo or access controls. A metadata title is never presented as playable.

## 2. Release tiers

The complete approved scope is preserved (§13).

| Tier | Contents |
|---|---|
| **R1 core** | FR-D, FR-S, FR-P, FR-H, FR-L, FR-M, FR-A, FR-R, FR-X below |
| **R1-b core** | Profiles, kids, PIN (FR-E1), because MASTER_PROMPT requires per-profile lists and PIN at the navigation and playback boundaries |
| **Extensions** | Sports Center (FR-E2), Remote PWA with voice search and Send to TV (FR-E3), LORI Cast (FR-E4), Manager (FR-E5), Mini-player/PiP (FR-E6, conditional), LORI Home (FR-E7), debloat (FR-E8), trailers (FR-E9) |

## 3. Functional requirements

### 3.1 Discovery and metadata (FR-D)

| ID | Requirement | Acceptance | Blocked by |
|---|---|---|---|
| FR-D1 | Home rails: Continue Watching, Watchlist, Lane A rails, Lane B rails; each shown only when it has entries | AC-HOME-1..3 | DEC-08 |
| FR-D2 | Movies and Series grids show eligible and user-library titles, with genre filters and sorting | AC-CAT-1 | DEC-09, DEC-16 |
| FR-D3 | Details show poster, backdrop, description, genres, dates, runtime, rating with attribution, cast up to 20 | AC-DET-1, AC-META-1 | DEC-09 |
| FR-D4 | WorkKey identity (§4.2) | AC-ID-1..3 | DEC-23 |
| FR-D5 | Seasons and episodes, with per-episode eligibility and progress | AC-SER-1..3 | — |
| FR-D6 | Live TV list, Now/Next and a 48 h Guide | AC-LIVE-1..4 | DEC-15 |
| FR-D7 | Placeholders when artwork or metadata is missing | AC-DET-2 | — |
| **FR-D8** | Metadata-only titles (from the TMDB-wide index) are searchable and labelled "Available in <app>" or "Not available". They are never playable | AC-DET-4, AC-SRCH-6 | DEC-09, DEC-16 |

### 3.2 Search (FR-S)

| ID | Requirement | Acceptance |
|---|---|---|
| FR-S1 | Global and scoped search over titles, aliases, cast, genres and year; accent-folded | AC-SRCH-1..4 |
| FR-S2 | IME Done (65376) handling | AC-SRCH-5, HW-K1 |
| FR-S3 | Local index, 250 ms debounce, no per-keystroke provider calls | AC-SRCH-2 |
| FR-S4 | Actor results open a row of that person's titles | AC-SRCH-3 |
| FR-S5 | Empty and no-results states | AC-SRCH-4 |
| **FR-S6** | Suggestions and recent searches (MASTER_PROMPT) | AC-SRCH-7 |

### 3.3 Playback (FR-P)

| ID | Requirement | Acceptance | Blocked by |
|---|---|---|---|
| FR-P1 | One primary button: Play / Continue / Play SxEy / Unavailable | AC-DET-3 | — |
| FR-P2 | No manual server selection; automatic sequential attempts across eligible sources only (DEC-01) | AC-RES-1..10 | DEC-02, DEC-03 |
| FR-P3 | Sources verified on this TV are preferred | AC-RES-4 | — |
| FR-P4 | Startup, error, clock and stall detection; release to `NONE` between attempts | AC-RES-2,3,5, AC-PLY-6 | H6, H7 |
| FR-P5 | "Trying another source (k of N): <name>", with no URL shown | AC-RES-6 | — |
| FR-P6 | All attempts failed: one message with Retry and Back, plus "Watch on <app>" if an offer exists | AC-RES-7, AC-HND-3 | — |
| FR-P7 | Offline stops the attempts early | AC-RES-8 | — |
| FR-P8 | Player stuck: show the restart message; never open a second player | AC-RES-9 | DEC-17 |
| FR-P9 | Formats: HLS and MP4; TS, MOV and MKV only after HW profile tests; no DRM | AC-PLY-1..3 | H10, HW-F1 |
| FR-P10 | Controls and Back follow the approved Phase 01.5 behaviour | AC-PLY-4,5 | — |
| FR-P11 | Audio and subtitle selection with profile preferences | AC-TRK-1..4 | H11 |
| FR-P12 | Hiding the app releases the player; no auto-resume of live TV | AC-PLY-7 | — |

### 3.4 Ranking and recovery (FR-R, new)

| ID | Requirement | Acceptance | Blocked by |
|---|---|---|---|
| FR-R1 | Deterministic ranking (§7 step 3), including user ranking preferences: source order, preferred labels, quality cap, preferred audio | AC-RNK-1..3 | — |
| FR-R2 | Playback verification: 3 s of clock advance with no open buffering before "playing" | AC-REC-1 | — |
| FR-R3 | Same-source recovery ladder R1–R5 (§8.3) before cross-source fallback | AC-REC-2..5 | DEC-02 |
| FR-R4 | A "Sources" panel on Details shows what was tried first and next, and why, with no URLs (Haven concept) | AC-RNK-4 | — |

### 3.5 Progress and lists (FR-H)

FR-H1..H5 are unchanged from Final-Spec-02 (WorkKey progress, thresholds, Continue Watching, Watchlist, Favorites).

FR-H6: autoplay next episode is an optional setting, Off by default (DEC-11). Acceptance: AC-PRG-7, AC-AUTO-1..7.

### 3.6 Live TV (FR-L)

FR-L1..L4 are unchanged: explicit Watch, zapping, stream health, Sleep Timer. FR-L3 now uses the recovery ladder (§8.3).

### 3.7 Providers and settings (FR-M)

- FR-M1..M5 are unchanged, with these lane rules: FR-M2 user sources are Lane B; FR-M3 credentials go to the credential store.
- FR-M2 is blocked by DEC-24, DEC-05 and DEC-26.

### 3.8 Add-ons (FR-A, new)

| ID | Requirement | Acceptance | Blocked by |
|---|---|---|---|
| FR-A1 | A Stremio-compatible add-on client: manifest, catalog, meta, stream, subtitles, and `tv`/`date` EPG | AC-ADD-1..3 | — |
| FR-A2 | Stream filter: only HTTPS HLS/MP4 `url` streams and `externalUrl` offers; torrent, usenet, archive, proxy-header and not-web-ready streams rejected | AC-ADD-4 | — |
| FR-A3 | LORI's own signed static add-ons (Lane A) are published by the free publisher | AC-ADD-5 | DEC-10, DEC-29, DEC-30 |
| FR-A4 | Opt-in user add-ons under the seven requirements of §5.4 | AC-ADD-6..9, AC-LANE-1..4 | DEC-28, DEC-05, DEC-24 |
| FR-A5 | A global kill switch for user add-ons through a signed control | AC-ADD-10 | DEC-32 |

### 3.9 Handoff (FR-X, new)

| ID | Requirement | Acceptance | Blocked by |
|---|---|---|---|
| FR-X1 | Availability offers per country from the publisher (TMDB watch-providers) and from add-on `externalUrl` | AC-HND-1 | DEC-09, DEC-22 |
| FR-X2 | "Watch on <app>" launches the official app with `launchAppControl`; it is secondary and never automatic | AC-HND-2..4 | DEC-22, DEC-24, HW-L1 |

### 3.10 Extensions (FR-E)

The scope of each extension is unchanged and held by its owning documents.

| ID | Extension | Owning document | Gate |
|---|---|---|---|
| FR-E1 | Profiles, kids, PIN at the navigation and playback boundaries (R1-b) | Phase 05, ADR-006 | DEC-12; T05-01/02 |
| FR-E2 | Sports Center: fixtures and scores ≠ streams | Phase 06 | Sports-data rights; T06-01 |
| FR-E3 | LORI Remote PWA: pairing, keyboard, optional voice search, Send to TV | Phase 07, ADR-003 | T07-01..03 |
| FR-E4 | LORI Cast: Gallery, Files, authorized URL | Phase 07B, LORI_CAST_SPEC | C01–C05 |
| FR-E5 | LORI TV Manager | Phase 08 | Backend approval; T08-01/02 |
| FR-E6 | Mini-player / PiP (conditional, OFF by default) | TV_ENHANCEMENTS §D | HW feasibility |
| FR-E7 | LORI Home launcher | ROADMAP planning 14 | Platform feasibility |
| FR-E8 | Samsung safe debloat | ROADMAP planning 15 | Approval |
| FR-E9 | Trailers | DEC-20 / DEC-31 | Terms |

## 4. Non-functional requirements

These are unchanged from Final-Spec-02 (NFR-1..9). Added:

| ID | Requirement | Acceptance |
|---|---|---|
| NFR-10 | Recovery ladder overhead: one same-source reopen ≤ 8 s from detection to verified playing | AC-REC-2 |
| NFR-11 | A user-add-on request is bounded (≤ 2 MiB response, ≤ 10 s, ≤ 4 concurrent) | AC-ADD-7 |

## 5. Out of scope (never)

- Scrapers, embed-host and file-locker extractors, mirror tracking.
- Torrent, usenet and debrid sources.
- Remote code (JS extensions, add-on code).
- DRM, geo or authentication bypass; access-control circumvention; ad stripping.
- LORI-hosted video or media proxies.
- Mandatory PC or Jellyfin.
- An add-on directory.
- Automatic HTML5 fallback.
- Background playback.
- Autoplay on Home or cold start.
- Next-episode autoplay *by default*.
- Production network access before the DEC-24 gate.
