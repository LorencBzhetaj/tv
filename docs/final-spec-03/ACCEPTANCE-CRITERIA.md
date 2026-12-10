# LORI TV — Acceptance Criteria

**Revision 3 (Final-Spec-03)** · 2026-11-29. It adds:
- HW-F1, HW-F2, HW-L1 and HW-A1;
- AC-DET-4, AC-SRCH-6/7;
- AC-RNK-1..4, AC-REC-1..5, AC-ADD-1..10, AC-HND-1..4;
- extension gates AC-EXT-1..9 (§11a).

Revision 2 is preserved in `..\Final-Spec-02\`.

**Revision 2** · 2026-11-23. Revision 1 is preserved in `..\Final-Spec-01\`. These criteria extend, and do not replace, `docs/ACCEPTANCE_TESTS.md` (CE-01..CE-16 and CE-CORR stay in force).

Revision 2 changes:
- AC-PRG-7 is redefined for the default-Off autoplay.
- New groups: AC-AUTO-1..7 (DEC-11), AC-LANE-1..4 (DEC-04) and AC-NET-1..3 (DEC-24).
- AC-RES-6 is tied to DEC-01.

All DEC-xx statuses are in `DECISIONS-AND-OPEN-QUESTIONS.md` §1.

**Evidence levels:**
- **U** — automated unit or integration test on the host.
- **D** — on UE50M70HAUXXH, with a photo or video plus a log excerpt, firmware version and time.
- **P** — a person confirms picture and sound.

No HTTP 200, browser run or mock satisfies a **D** criterion.

All numeric targets are **proposed** until confirmed by measurement (DEC-02).

Section numbers like "§6.2" refer to `FINAL-ARCHITECTURE.md`.

## 0. Hardware prerequisites (HW)

| ID | Prerequisite | Decision it feeds |
|---|---|---|
| HW-H1..H11 | Execute the H1–H11 matrix in `experiments/samsung-h/README.md` after the D1–D3 fix is committed and the stages are rebuilt | DEC-05, 06, 07, 15, 17, 18; tracks |
| HW-K1 | IME Done key reports keyCode 65376 in a production-like text field; record the key event log | FR-S2 |
| HW-S1 | IndexedDB transaction survives app restart and power cycle (trusted-state probe, planning label 08) | DEC-08 |
| HW-P1 | One catalog-lane provider profile (format + codec + container) passes device-profile evidence | DEC-03 |
| HW-P2 | One user-lane source (Jellyfin or M3U) plays on the TV | DEC-04 |
| HW-F1 | AVPlay plays Blender `.mov` (H.264/AAC) and reports a clear result for `.mkv` | FR-P9, Blender row |
| HW-F2 | AVPlay follows Internet Archive's 302 redirect to a `dn*.archive.org` mirror and plays; NASA `~small.mp4` plays | DEC-29 |
| HW-L1 | `launchAppControl` opens Tubi, Plex and Samsung TV Plus (and at least one other installed app) with a title payload, or fails cleanly; record app IDs and payloads | DEC-22 |
| HW-A1 | A static add-on JSON on GitHub Pages is fetched by a development-identity app under the H2 policy design (CORS, CSP) | FR-A1, DEC-05 |

## 1. Identity and catalog

| ID | Criterion | Level |
|---|---|---|
| AC-ID-1 | Two providers carrying the same TMDB movie ID produce one WorkKey, one Details page and one progress record | U |
| AC-ID-2 | Two titles with the same name and year but different TMDB IDs remain distinct | U |
| AC-ID-3 | An item with no TMDB ID gets a provider-scoped key. An approved alias re-maps it without losing progress | U |
| AC-CAT-1 | Movies and Series list only eligible titles. Revoking the only source removes the title at the next projection refresh, within the ≤ 30 min online revocation target | U + D |
| AC-META-1 | Rating, cast, genres and release date render only when present and permitted. The TMDB attribution is visible in About and on details pages where required | U + D |

## 2. Home, details, series

| ID | Criterion | Level |
|---|---|---|
| AC-HOME-1 | Cold start lands on Home; the first focus is the hero primary action, or the first rail if there is no hero | D |
| AC-HOME-2 | The Continue Watching rail is hidden when empty and shows ≤ 20 items, newest first | U + D |
| AC-HOME-3 | Returning from Details or Player restores the exact card and scroll position | D |
| AC-DET-1 | Details shows poster, title, description, genres, year/date, runtime, rating and up to 20 cast members when available | D |
| AC-DET-2 | Missing artwork shows a placeholder, and missing metadata never blocks an eligible Play | U |
| AC-DET-3 | The primary button label matches the state: `Play`; `Continue mm:ss` (started); `Play S1 E1` (new series); `Continue S2 E5 · mm:ss`; `Play S2 E6` (after completing E5); `Unavailable – <reason>` (disabled). This is checked for all six states | U + D |
| AC-SER-1 | The season selector lists only seasons with eligible episodes | U |
| AC-SER-2 | Playing episode E opens exactly that episode; the returned focus is E | D |
| AC-SER-3 | An ineligible episode shows its reason and cannot start playback | U + D |
| AC-DET-4 | A metadata-only title shows "Available in <app>" (with a Lane C offer) or "Not available", and **no** Play button; this holds for 20 sampled titles with no source | U + D |

## 3. Search

| ID | Criterion | Level |
|---|---|---|
| AC-SRCH-1 | "amelie" finds "Amélie"; matching is case-insensitive and finds aliases and original titles | U |
| AC-SRCH-2 | Results appear ≤ 500 ms after the last key on the TV (catalog at its cap); no network request per keystroke | D |
| AC-SRCH-3 | An actor's name returns a person row; selecting it lists only that person's eligible titles | U + D |
| AC-SRCH-4 | A metadata-only match never appears with a Play action; zero results shows Clear and Edit | U |
| AC-SRCH-5 | IME Done (65376) closes the keyboard and keeps the query; Back closes the keyboard first | D (HW-K1) |
| AC-SRCH-6 | Results group playable titles before metadata-only titles; each metadata-only result carries its availability label | U |
| AC-SRCH-7 | Suggestions appear after 2 characters; the last 10 queries are kept per profile and can be cleared | U + D |

## 4. Resolver (the core flow)

Test bench: the lab server, or approved VPS test sources, serving for one WorkKey: `S1` returns 404, `S2` hangs in prepare, `S3` returns an invalid playlist, `S4` is good.

| ID | Criterion | Level |
|---|---|---|
| AC-RES-1 | Pressing Play never shows a server list. The candidate set equals the eligible sources for the WorkKey; ineligible ones are logged with reason codes and never attempted | U |
| AC-RES-2 | With `[S1, S4]` the title plays from S4. The log shows S1 `OPEN_FAILED` or `NATIVE_ERROR`, then release `NONE`, then S4 `playing` | U + D + P |
| AC-RES-3 | With `[S2, S4]`, S2 fails as `PREPARE_TIMEOUT` at 15 s ± 1 s, and S4 plays. If H7-1 fails, the run must instead stop with `PLAYER_STUCK` (DEC-17) | U + D |
| AC-RES-4 | Ranking: a source with `lastSuccessAt` in the last 30 days is attempted before an unproven source of equal evidence **and equal quality** (2026-12-10: the quality setting comes first, and a better file inside it that has not failed in the last day is tried once; before this, a film stayed on its first quality for good); the order is deterministic across 10 runs | U |
| AC-RES-5 | With `[S1, S2, S3]`, the outcome is `ALL_SOURCES_FAILED` with three reasons in ≤ 45 s total. With four failing candidates, only three are attempted | U + D |
| AC-RES-6 | During fallback the screen shows "Trying another source (k of N)" before each attempt after the first (DEC-01 notification requirement). No URL, host or credential appears on screen or in logs | U + D |
| AC-RES-7 | After `ALL_SOURCES_FAILED`, no further attempts happen until the user presses Retry | U |
| AC-RES-8 | With the network disconnected, the outcome is `OFFLINE` after ≤ 2 attempts on distinct origins | U + D |
| AC-RES-9 | A simulated release failure stops the resolution with `PLAYER_STUCK`; no second `open` happens | U |
| AC-RES-10 | A source revoked between two attempts is not attempted; a fallback cannot revive a denied source | U |

## 5. Playback engine

| ID | Criterion | Level |
|---|---|---|
| AC-PLY-1 | A catalog-lane HLS VOD source plays: picture, sound, clock advancing, > 60 s across segments | D + P |
| AC-PLY-2 | A catalog-lane MP4 source plays, and seeks ±10 s | D + P |
| AC-PLY-3 | A live HLS channel starts within 15 s, Go Live works, and the 20 s pause window works | D + P |
| AC-PLY-4 | OK shows controls with Play/Pause focused; Back hides controls first, then stops and returns to the origin with focus restored | D |
| AC-PLY-5 | Stop/Close always reaches native `NONE`; Home → return leaves no audio playing | D |
| AC-PLY-6 | 100 consecutive source switches (scripted on the TV) end with exactly one session at a time, by generation log, and no growth in failure count | D |
| AC-PLY-7 | Hiding the app releases the player within the release bound; on return, VOD shows Continue and live does not auto-start | D |

## 6. Tracks

| ID | Criterion | Level |
|---|---|---|
| AC-TRK-1 | An HLS stream with 2 audio renditions lists both; switching changes the audible language within 3 s | D + P (H11-1) |
| AC-TRK-2 | WebVTT in-stream subtitles can be selected and switched Off; the text appears on screen | D + P (H11-1) |
| AC-TRK-3 | Profile preference `audio=[sq,en]`, `subtitleMode=auto` selects the SQ audio track if present; otherwise it selects EN subtitles when audio is not EN | U + D |
| AC-TRK-4 | A stream with no extra tracks shows "Not available on this stream" | U + D |

## 7. Progress and lists

| ID | Criterion | Level |
|---|---|---|
| AC-PRG-1 | Progress is keyed by `[profileId, workKey]`; playing the same WorkKey from two providers updates one record | U |
| AC-PRG-2 | Stopping at 1:50 of a 100-minute film does **not** create a Continue entry; stopping at 3:10 does (2 min rule). For a 20-minute episode, 0:40 (3 %) qualifies | U |
| AC-PRG-3 | Stopping at 91 % marks the title completed and removes it from Continue Watching | U |
| AC-PRG-4 | Resume after stopping at 42:30 starts at 42:20 ± 1 s | U + D |
| AC-PRG-5 | Progress survives an app restart and a TV power cycle | D (HW-S1) |
| AC-PRG-6 | Completing S1E3 puts "Play S1 E4" on the series' Continue entry; remove-from-Continue hides it until the next play | U |
| AC-PRG-7 | With "Autoplay next episode" **Off** (the default on a fresh install and for every new profile), no automatic start of the next episode; "Up next" requires OK | U + D |
| AC-WL-1 | Watchlist add and remove work from Details and from the card options; the list is per profile | U + D |
| AC-WL-2 | Removing an item moves focus to the nearest surviving card | D |
| AC-WL-3 | Favorites (channels) and Watchlist are stored and shown separately | U |

## 7a. Next-episode autoplay (DEC-11; values per DEC-27, PROPOSED)

| ID | Criterion | Level |
|---|---|---|
| AC-AUTO-1 | The setting exists in Settings → Playback, defaults to Off, can be switched On and Off, persists across restart, and is per profile | U + D |
| AC-AUTO-2 | With On, at the end of a completed episode with an eligible next episode, a countdown "Next: S<n> E<m> – <title> in 10 s" appears with Play now and Cancel; Cancel has the initial focus | U + D |
| AC-AUTO-3 | Cancel or Back during the countdown leaves the ended state (Replay / Back / Up next) and starts nothing. Play now starts immediately; at 0 the next episode starts through the resolver | U + D |
| AC-AUTO-4 | No countdown appears if the episode was not completed by the §9 rule, the player is paused, in error, releasing or hidden, the sleep timer expired, there is no next episode, or the next episode is ineligible | U |
| AC-AUTO-5 | If the next episode would need a PIN (DEC-12), autoplay does not start and the explicit Up next action is shown | U |
| AC-AUTO-6 | After 3 consecutive autoplayed episodes with no key press, "Still watching?" appears and nothing further plays until OK | U + D |
| AC-AUTO-7 | Autoplay never applies to live TV, movies, trailers, Home or cold start (T02-01 unchanged) | U |

## 8. Live TV

| ID | Criterion | Level |
|---|---|---|
| AC-LIVE-1 | Focus on a channel never starts playback; Watch does | D |
| AC-LIVE-2 | 20 rapid CH+ presses open at most one channel, the final one, with no overlapping audio | D |
| AC-LIVE-3 | Forced stall: the same-source recovery ladder (§8.3: live reopen budget 2 per 10 min), then fallback to the next source (at most 2 cross-source fallbacks per 10 min), then an error with Retry. *Revision 3: aligned with the recovery ladder; revision 2 said one reopen* | U + D |
| AC-LIVE-4 | The Guide shows 48 h; times display in the TV's timezone from UTC; ambiguous times are quarantined | U |
| AC-LIVE-5 | The Sleep Timer stops playback at expiry and never survives a restart | U + D |

## 9. Providers, security, settings

| ID | Criterion | Level |
|---|---|---|
| AC-PRV-1 | An adapter whose declared capabilities, formats, content types or auth differ from its registry entry is rejected | U |
| AC-PRV-2 | Adding a Jellyfin source with a valid sign-in lists its library within 60 s for ≤ 2,000 items (proposed) | D |
| AC-PRV-3 | "Test source" reports pass or fail with a reason code; it never shows the secret | D |
| AC-PRV-4 | Disabling a user source removes its items from search and rails immediately; progress is kept | U |
| AC-PRV-5 | Removing a user source deletes its credential from the credential store (verified by reading it back) | D (H8/H9) |
| AC-SEC-1 | A full test session's request log shows no origin outside the registered and user-approved set | D |
| AC-SEC-2 | The catalog lane rejects non-canonical, non-HTTPS and unregistered-origin URLs (existing N1 tests stay green) | U |
| AC-SEC-3 | No credential appears in IndexedDB, `localStorage`, logs, crash text or exports (code scan + runtime dump) | U + D |
| AC-SEC-4 | A Wide-style app cannot read LORI's stored credential (app-private, H8-5) | D |
| AC-SEC-5 | A plain-HTTP user source is accepted only for RFC 1918 or `.local` hosts, after explicit acknowledgement | U |
| AC-SET-1 | Every Settings change persists across a restart; "Clear cache" never deletes progress, lists, policy or tombstones | U + D |

## 9a. User-source lane separation (DEC-04)

| ID | Criterion | Level |
|---|---|---|
| AC-LANE-1 | No user-lane item, descriptor, origin or credential appears in any publisher input or output, signed catalog artifact, authority request or export (static scan of the publisher and TV export paths, plus a runtime capture) | U |
| AC-LANE-2 | User-lane descriptors hold only a credential handle. The secret is read from the credential store only at transport or open time, and never appears in logs, errors, IndexedDB or screenshots of the diagnostics view | U + D |
| AC-LANE-3 | A user adapter whose declared lane, content types, capabilities, formats, auth kind, ID triggers or origins do not match its configured source is rejected; a catalog-lane gate never accepts a user-lane descriptor, and the reverse | U |
| AC-LANE-4 | With every user source disabled, the default catalog flow works with no setup prompt (ARCHITECTURE §15 "no playlist/URL entry") | U + D |

## 9b. Production network gate (DEC-24; USER-RETAINED BLOCKED)

These criteria define when the gate may be **proposed**. Passing them does not open it; the user approves the exact manifest diff.

| ID | Criterion | Level |
|---|---|---|
| AC-NET-1 | Until the gate is approved, the production `config.xml` keeps `connect-src 'none'`, `media-src 'none'` and no privileges, and the production verifier rejects any package that differs (regression check on every production build) | U |
| AC-NET-2 | HW-H1..H3 (and, for the user lane, H4, H5, H8, H9, H10) have recorded results, and DEC-05, 06, 07, 15, 17 and 18 are decided | D |
| AC-NET-3 | The proposed manifest diff changes only the directives and privileges named in DEC-05; an independent security review accepts it; AC-SEC-1..5 and AC-LANE-1..4 pass in a development identity using that exact policy | U + D |

## 10. Performance and soak

| ID | Criterion | Level |
|---|---|---|
| AC-PERF-1 | Cold start to interactive Home ≤ 4 s (median of 10) | D |
| AC-PERF-2 | = AC-SRCH-2 | D |
| AC-PERF-3 | Time to first frame for a healthy catalog HLS source ≤ 8 s (median of 10) | D |
| AC-PERF-4 | p95 of Stop + Close ≤ 5 s over 20 runs (H6) | D |
| AC-PERF-5 | Focus move ≤ 100 ms on a 500-item grid | D |
| AC-SOAK-1 | 4 h live playback: no stuck player, no crash; memory measured by an approved method (method UNVERIFIED) | D |

## 10a. Ranking and recovery (FR-R; values PROPOSED, DEC-02)

| ID | Criterion | Level |
|---|---|---|
| AC-RNK-1 | For a fixed candidate set, the ranking order matches §7 step 3 exactly, across 100 runs | U |
| AC-RNK-2 | User preferences (source order, preferred label, quality cap, preferred audio) change the order as specified; resetting the preferences restores the default order | U |
| AC-RNK-3 | A source with ≥ 3 failures in 24 h drops to last, unless it is the only candidate | U |
| AC-RNK-4 | The "Sources" panel lists the attempts in order with their result and reason code, and shows no URL or host | U + D |
| AC-REC-1 | "playing" is declared only after ≥ 3 s of clock advance with no open buffering; a stream that starts and freezes in under 3 s counts as a failed attempt | U + D |
| AC-REC-2 | Forced buffering longer than 20 s (live) gives one same-source reopen, verified playing within 8 s of detection (NFR-10) | U + D |
| AC-REC-3 | A frozen clock for 10 s while `PLAYING` gives a same-source reopen; a second freeze within the budget goes to the next source | U + D |
| AC-REC-4 | Reopen budget exhausted (live 2 per 10 min, VOD 1) gives a cross-source fallback, never a further same-source loop | U |
| AC-REC-5 | Every reopen and fallback shows a release to `NONE` before `open` in the generation log; never two sessions | U + D |

## 10b. Add-ons (FR-A)

| ID | Criterion | Level |
|---|---|---|
| AC-ADD-1 | The manifest, catalog, meta, stream and subtitles routes of a conformant test add-on parse correctly; malformed or oversized JSON is rejected with a reason | U |
| AC-ADD-2 | `tv` + `date` guide catalogs map to `Programme` records in UTC | U |
| AC-ADD-3 | Add-on items join existing catalog items by WorkKey (IMDb `tt` mapped to TMDB) without duplicates | U |
| AC-ADD-4 | Streams with `infoHash`, `nzbUrl`, archive URLs, `ytId`, `proxyHeaders`, `notWebReady`, Referer/User-Agent requirements, or non-HTTPS public hosts are dropped and logged; `externalUrl` becomes a Lane C offer only | U |
| AC-ADD-5 | LORI's static add-ons verify against the signed catalog control; a tampered add-on file is rejected | U |
| AC-ADD-6 | User add-ons are off by default and can be added only by typing an HTTPS manifest URL; LORI shows no directory or recommendations | U + D |
| AC-ADD-7 | Each add-on request is bounded (≤ 2 MiB, ≤ 10 s, ≤ 4 concurrent) | U |
| AC-ADD-8 | Disabling or removing an add-on removes its items and candidates at once; progress is kept | U |
| AC-ADD-9 | A stream from a user add-on shows the add-on name and origin in the Sources panel; no LORI endorsement wording | U + D |
| AC-ADD-10 | A signed control with the kill-switch flag disables every user add-on on the next control refresh | U |

## 10c. Handoff (FR-X)

| ID | Criterion | Level |
|---|---|---|
| AC-HND-1 | Offers per country come only from publisher availability data or add-on `externalUrl`; with no country, no offers are shown | U |
| AC-HND-2 | "Watch on <app>" opens the official app with the title payload, or shows "Couldn't open <app>" (HW-L1) | D |
| AC-HND-3 | Handoff is always a secondary action and never starts automatically, including after `ALL_SOURCES_FAILED` | U + D |
| AC-HND-4 | An app that isn't installed shows "Not installed" instead of a launch attempt (`getAppsInfo` cache) | U + D |

## 11a. Extension gates (preserved scope)

Each extension is accepted against its existing documents. These rows only link them.

| ID | Extension | Acceptance source |
|---|---|---|
| AC-EXT-1 | Profiles, kids, PIN (R1-b) | `ACCEPTANCE_TESTS.md` T05-01, T05-02; ADR-006 |
| AC-EXT-2 | Sports Center | T06-01 |
| AC-EXT-3 | LORI Remote, Send to TV, voice search | T07-01..03; ADR-003 |
| AC-EXT-4 | LORI Cast | `ACCEPTANCE_TESTS.md` Phase 07B and v3.3 matrices; LORI_CAST_SPEC |
| AC-EXT-5 | LORI TV Manager | T08-01, T08-02 |
| AC-EXT-6 | Mini-player / PiP | `ACCEPTANCE_TESTS.md` v3.4 section |
| AC-EXT-7 | LORI Home | ROADMAP planning 14 acceptance |
| AC-EXT-8 | Debloat | ROADMAP planning 15 acceptance |
| AC-EXT-9 | Trailers | Defined when DEC-20/31 is approved |

## 11. Release gate (final product)

All of these must hold:
- every AC above at its required level;
- Phase 09 regression T09-01 and rights review T09-02;
- CE-01..CE-16;
- 216+ host tests green and the Java security assertions green;
- the production verifier passes with the reviewed network policy (DEC-05), which may be applied only after the DEC-24 gate is approved (AC-NET-1..3);
- the production identity is unchanged.

Physical evidence is stored in the repository's evidence location; the next agent must not rely on chat memory.
