# LORI TV — Consolidated Implementation Plan (Final-Spec-03)

2026-11-29 · Plan only. **No phase is authorized.** Each step needs its own explicit approval, per CLAUDE.md and MASTER_PROMPT.

Every step follows the working agreement:
- inspect the repository first;
- make small reviewable changes;
- report real test results;
- stop after two failed fix attempts;
- produce a phase report;
- wait for approval.

The numbering is a delivery order. Each step maps to the canonical phases in `docs/ROADMAP.md`, which keep ownership. AC, HW and DEC IDs refer to the companion documents.

## 0. Critical path

```
S0 records ─► S1 hardware session ─► S2 decisions ─┬─► S3 controller ─┬─► S6 resolver ─► S7 core UI ─► S11 gate + first provider ─► S13 R1 release
                                                    ├─► S4 engine v2 ─┤                 S8 live/EPG ─┘        ▲
                                                    └─► S5 providers/add-ons/publisher ─┘  S9 Lane B ── S10 handoff ── S12 profiles/PIN ┘
```

These can run in parallel after S2, because they touch separate modules: S3 (`player/`), S4 (`content/`, `identity/`, `storage/`) and S5 (`providers/`, publisher). Development identities only until S11.

## 1. Steps

### S0 — Records and preservation (DEC-21)

- **Canonical phase:** documentation.
- **Scope:**
  - commit the uncommitted H-experiment fix (D1–D3, 8/8 tests);
  - update HANDOFF, PHASE_TRACKER and ROADMAP (132/132 → current);
  - record the dated ADR refinements for DEC-01, DEC-04 and DEC-11, and DEC-24 as retained blocked;
  - reference Final-Spec-03, Audit 02 and the investigations.
- **Files:** `docs/*`, `experiments/samsung-h/*` (commit only).
- **Tests:** existing 216 host tests, `tsc`, H2 harness 8/8, Java 22 assertions.
- **Exit:** clean tree; ADR text approved.
- **Approvals:** the commit; the ADR wording.

### S1 — Samsung hardware validation session (development identities only)

- **Canonical phase:** Phase 00 continuation, planning 07D/08.
- **Scope:**
  - rebuild the four H stages after S0;
  - run H1–H11 (`SAMSUNG-HARDWARE-READINESS.md` §4);
  - the new checks HW-F1 (Blender MOV/MKV), HW-F2 (Internet Archive 302, NASA MP4), HW-L1 (app launch: Tubi, Plex, Samsung TV Plus), HW-A1 (static add-on JSON fetch), HW-K1 (65376);
  - rebuild and run the trusted-state probe for HW-S1 (IndexedDB restart), N8 and WebCrypto.
- **Evidence:** photos, lab `requests.jsonl` and result JSON stored in the repository evidence location, with firmware and time.
- **Approvals, one at a time:** signing; lab server on the LAN plus the firewall rule; installing each test app; access to the published 10A feed; uninstall afterwards.
- **Exit:** every H/HW row PASS, FAIL or INCONCLUSIVE with evidence. No production change.

### S2 — Decisions from evidence

- **Scope:**
  - decide DEC-05, 06, 07, 08, 15, 17, 18 and 25 from the S1 results;
  - set the DEC-02 values;
  - decide DEC-26, DEC-27, DEC-28, DEC-29, DEC-30, DEC-31 and DEC-32;
  - record them as ADR refinements.
- **Exit:** a decision record; Final-Spec-03 updated to revision 4 where values change.

### S3 — Playback Session Controller

- **Canonical phase:** Phase 02/03 controller boundary (Audit 02 R1).
- **Scope:** M07 `player/` replaces the three pilots:
  - single owner, generation tokens;
  - release barrier with `NONE` confirmation;
  - playback verification (§8.2);
  - recovery ladder R1–R5 (§8.3);
  - VOD and live policies;
  - `errors.ts`;
  - the asynchronous Back guard (N5);
  - M08 tracks, as far as H11 allows.

  The 09B/10A/10B pilots are rebuilt on it.
- **Host tests:**
  - a mock AVPlay that enforces the state table (fixes T1);
  - stale-callback tests;
  - a 100-switch no-overlap test;
  - a hung-prepare test (A3);
  - ladder tests (AC-REC-1..5).
- **TV (development identity):**
  - 10A VOD and 10B live: picture, audio, pause, seek, Back, Home;
  - 20 channel switches;
  - forced stall and recovery;
  - a 4 h live soak (AC-SOAK-1).
- **Requires:** S2 (DEC-02, DEC-17, DEC-25); approval to publish the 10B test feed on the VPS.
- **Exit:** AC-PLY-1..7, AC-REC-1..5, AC-TRK-1..4 (where H11 allows), AC-PERF-3/4.

### S4 — Content Engine v2, identity, storage, trust

- **Canonical phase:** Phase 03A + planning 07D/08.
- **Scope:**
  - schema v2 (§4.1) with migration tests;
  - WorkKey and alias table (M02);
  - projection cache (N4);
  - IndexedDB repository (M10) with durable policy and tombstones (S1);
  - N14 / N15 fixes;
  - CatalogControl v2 with the DEC-32 flag;
  - the verifier for the chosen signature scheme, when DEC-10 is decided.
- **Tests:** CE-01..CE-16 negative suites; AC-ID-1..3; restart durability on the TV (HW-S1 follow-up).
- **Requires:** S2 (DEC-08, DEC-10 when available).
- **Exit:** CE suites green; durable revocation shown on the TV.

### S5 — Provider layer, add-on protocol, publisher prototype

- **Canonical phase:** planning 10/11.
- **Scope:**
  - capability-split contracts (§5.1);
  - the add-on protocol adapter with the stream filter (§5.3);
  - native Lane A adapters on the **publisher**: Internet Archive, NASA, Blender, curated broadcaster list from the iptv-org seed;
  - TMDB metadata, people and watch-providers on the publisher;
  - static signed add-on JSON (`lori-archive`, `lori-nasa`, `lori-live`).
- **Rights work (user or operator):** per-item PD review list, per-channel broadcaster terms, TMDB terms (DEC-09). These are **not code**.
- **Tests:** AC-ADD-1..5, AC-PRV-1, a fixture add-on server, publisher budgets.
- **Requires:** DEC-09, DEC-28, DEC-29, DEC-30; for hosting, DEC-10 and DEC-19 (GitHub Pages candidate; no spending).
- **Exit:** reviewed seed catalogs exist **with rights records**. No TV production use.

### S6 — Source Resolver

- **Canonical phase:** planning 10 (AutoStream core).
- **Scope:**
  - M06: collection, gating, ranking with user preferences, sequential attempts and budgets;
  - failure classes, the Sources panel data, the handoff offer hook;
  - `sourceHealth`.
- **Tests:** AC-RES-1..10 and AC-RNK-1..4 on host fixtures.
- **TV (development identity, lab server):**
  - S1 404, S2 hang, S3 bad playlist, S4 good;
  - 10 consecutive runs;
  - an offline run.
- **Requires:** S3, S4, S5.
- **Exit:** AC-RES and AC-RNK at their required levels.

### S7 — Core UI

- **Canonical phase:** Phase 04 (+ Phase 02 shell).
- **Scope:**
  - Home rails, Movies, Series, Details with the single primary button and Sources panel;
  - seasons and episodes, Search (M04, scopes, suggestions, actor rows, metadata-only labels);
  - Continue Watching, Watchlist, Favorites (M09);
  - autoplay-next (DEC-11);
  - Settings including ranking preferences and provider management (read-only Lane A);
  - IME 65376.
- **Tests:** AC-HOME, AC-CAT, AC-DET-1..4, AC-SER, AC-SRCH-1..7, AC-PRG, AC-WL, AC-AUTO, AC-SET; focus audits on the TV.
- **Requires:** S4, S6.

### S8 — Live TV and EPG

- **Canonical phases:** Phase 03; enhancements from Phase 06.
- **Scope:**
  - channel list, XMLTV parser, add-on `tv`/`date` guide, Xtream short EPG;
  - Guide grid, Now/Next;
  - zapping, stream health (ladder), Sleep Timer.
- **Tests:** AC-LIVE-1..5, T03-01..04, TV enhancement acceptance (v3.4).
- **Requires:** S3, S5 (`lori-live`), S6.

### S9 — Lane B user sources

- **Canonical phase:** planning 10 (user lane).
- **Scope:**
  - credential store M11 (DEC-07);
  - Xtream and M3U adapters (DEC-15 forms);
  - optional Jellyfin;
  - user add-ons under the seven rules, with the kill switch;
  - runtime network narrowing, if DEC-05 allows.
- **Tests:** AC-LANE-1..4, AC-ADD-6..10, AC-SEC-1..5, AC-PRV-2..5; HW-P2.
- **Requires:** S2 (DEC-04 recorded, DEC-05, DEC-07, DEC-26, DEC-28), S6.

### S10 — Official-app handoff (Lane C)

- **Canonical phase:** planning 11 (handoff, DEC-22).
- **Scope:** M14 handoff (`getAppsInfo` cache, `launchAppControl`), offer display on Details and on the all-failed screen.
- **Tests:** AC-HND-1..4 with HW-L1 payloads.
- **Requires:** DEC-22, S5 (availability data), DEC-24 for production privileges.

### S11 — Production network gate and first authorized provider

- **Canonical phase:** planning 09 + DEC-24.
- **Scope:**
  - propose the exact production manifest diff (CSP, `<access>`, `internet`, `application.launch`, `application.info`) per DEC-05;
  - an independent security review;
  - verifier update;
  - wire controller, resolver and UI into the production identity;
  - enable **one** approved Lane A provider with rights records.
- **Tests:** AC-NET-1..3 and AC-SEC-1..5 in production; T09-02 rights review for that provider.
- **Approvals:** the gate (user), the manifest diff, the first provider, signing and installing the production build.
- **Exit:** the first real authorized title plays in the production app on the TV.

### S12 — Profiles, kids, parental PIN (R1-b)

- **Canonical phase:** Phase 05, ADR-006 (DEC-12).
- **Scope:** profiles; per-profile progress, lists and ranking preferences; PIN at the navigation and playback boundaries, including autoplay and handoff.
- **Tests:** T05-01, T05-02, AC-AUTO-5.

### S13 — R1 release

- **Canonical phase:** Phase 09, planning 16.
- **Scope:** full regression; security review; 4 h soak; signed production package; installation evidence; rollback plan; certificate expiry check (2027-10-26).
- **Tests:** every R1 AC, CE-01..16, T09-01, T09-02, the release gate (ACCEPTANCE-CRITERIA §11).

## 2. Extensions after R1 (scope preserved; each needs its own approval)

| Step | Extension | Canonical owner | Key prerequisites |
|---|---|---|---|
| E1 | Sports Center | Phase 06 | Licensed sports-data provider; T06-01 |
| E2 | LORI Remote PWA, Send to TV, optional voice search | Phase 07, ADR-003 | LAN or relay spike (T00-04), pairing security T07-01 |
| E3 | LORI Cast (Gallery, Files, authorized URL) | Phase 07B | C01–C05 feasibility, secure transfer |
| E4 | LORI TV Manager | Phase 08 | Backend approval, RBAC, audit |
| E5 | Mini-player / PiP | TV_ENHANCEMENTS §D | HW feasibility; else static preview (user approval) |
| E6 | LORI Home | Planning 14 | Launcher feasibility |
| E7 | Samsung safe debloat | Planning 15 | Measured baseline; rollback |
| E8 | Trailers | DEC-20 / DEC-31 | Terms; app handoff first |

## 3. Hardware validation matrix (consolidated)

| ID | Test | Step | Feeds |
|---|---|---|---|
| H1–H3 | AVPlay vs CSP/`<access>`; runtime meta CSP; WARP | S1 | DEC-05, DEC-18, DEC-24 |
| H4 / H5 | LAN HTTP; self-signed HTTPS | S1 | DEC-06 |
| H6 / H7 | Release timing; hung/slow prepare | S1 | DEC-02, DEC-17 |
| H8 / H9 | WidgetData; KeyManager | S1 | DEC-07 |
| H10 | Xtream forms; TS | S1 | DEC-15 |
| H11 | Tracks | S1 | DEC-25 |
| HW-F1 / F2 | MOV/MKV; Internet Archive redirect; NASA MP4 | S1 | FR-P9, DEC-29 |
| HW-L1 | App launch payloads | S1 | DEC-22 |
| HW-A1 | Static add-on fetch under the policy | S1 | FR-A1, DEC-05 |
| HW-K1 | IME 65376 | S1 / S7 | FR-S2 |
| HW-S1 | IndexedDB restart durability | S1 / S4 | DEC-08 |
| HW-P1 | First Lane A device profile | S11 | DEC-03 |
| HW-P2 | First Lane B source | S9 | DEC-04 |
| Soak | 4 h live; 100 switches | S3 / S13 | NFR-6/7 |

## 4. Risks that can stop the plan

| Risk | Effect | Mitigation |
|---|---|---|
| H2 fails | Lane B and user add-ons impractical without per-host builds | Ship R1 with Lane A + handoff; Lane B with build-time origins only |
| H1: AVPlay ignores CSP | Media origin control rests on the resolver only | Mandatory allowlist tests (AC-SEC-1) |
| H7: Close fails during a hung prepare | Fallback stops with `PLAYER_STUCK` | Accept; tighten startup deadlines |
| HW-F2: AVPlay won't follow the 302 | Internet Archive needs pinned mirror URLs | Publisher resolves mirrors (DEC-29) |
| HW-S1 fails | No durable progress or revocation | Bounded `localStorage` fallback; Lane A production blocked (DEC-08) |
| Rights reviews yield few titles | Small in-app catalog | Honest labels; handoff for breadth; user lane |
| TMDB terms refuse the use | No metadata breadth | Provider metadata only; DEC-09 alternatives |
| Freshness-authority cost or host | Cold-start Play locked for Lane A | DEC-19 free comparison; DEC-26 for Lane B |
| Certificates expire 2027-10-26 | Install and sign blocked | Renew before S13 |
| REA Android tooling blocked (Smart App Control) | Less REA evidence for future APK work | JADX/Apktool CLI; or a Linux host for REA |
