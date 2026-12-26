# LORI TV — Execution Roadmap v3.5

Latest: [B6a Jellyfin client](B6A-JELLYFIN-2026-12-26.md), done on the PC with a simulated server; next is B6b with a real one.

Before it: [product gap analysis and remaining order, 2026-12-26](PRODUCT-GAP-ANALYSIS-2026-12-26.md). It continues Package 3B at B6 and adds no phase. The entries below are earlier records.

Latest [B4 isolated benchmark and B6 continuation](B4-BENCHMARK-LOCAL.md) through 0f60ad2 — READY_FOR_REVIEW locally. Full suite 755/755 plus one additional rotation test in 35/35 targeted. Samsung signing and hardware blocked, real Jellyfin pending image approval. B7 local handoff hardening and B8 unsent draft only.

Previous record. Latest [B6 protocol evidence](B6-LOCAL-PROTOCOL.md) through 45fbe4e — local READY_FOR_REVIEW, 748/748 PC. B4 BLOCKED by SDB application control, independent trust, device authorization and data-safe update gates. Preserve outFinal/dev. No TV or external provider activation.

Previous record. Latest [B4 trust recovery](B4-TRUST-RECOVERY.md) from 9eb2186 — BLOCKED before signing. 739/739 PC tests passed through 3e4b66c. [B6 local preparation](B6-INTEGRATION-GATES.md) READY_FOR_REVIEW. New build is validation-only. Preserve original outFinal/dev. Obtain authoritative Samsung distributor-chain evidence and data recovery guarantees. No device access. B7 and B8 remain deferred.

Prior [B4 hardware attempt](B4-HARDWARE-STATUS.md) from ba5bf94 — BLOCKED before signing. Samsung distributor root unverified (PartialChain). No WGT or device changes. Resolve chain trust and data preservation before installation. Earlier readiness notes below are historical.

[B5](B5-LOCAL-EVIDENCE.md) accepted locally. [B4 integrated Dev](B4-INTEGRATED-ACCEPTANCE.md) prepared unsigned with 453 actual titles. Next verify data-safe installation, real device performance, focus, persistence, long playback and outage recovery. Larger synthetic runs are separate. [B6](B6-INTEGRATION-GATES.md) requires an owner-approved adapter, service and rights, registry recovery and an independent trusted head before rollout. No production activation.

**2026-11-05 planning update:** See the master delivery sequence at the end of this document for current progress and the next approval gate. Earlier dated authorization and status entries are historical.

**Current authorization (2026-11-01): Phase03A final targeted revocation-evidence correction, exported-artwork deferral and focused regression coverage only, entry a9c80f7. Source READY_FOR_INDEPENDENT_REVIEW; execution acceptance BLOCKED until approved sandbox validation. No current test PASS. Approved policies/phase ownership preserved. Phase03 Live TV and Phase04 VOD NOT STARTED; no provider/hosting/TV/Git publication authorized.**

| Phase | Goal | Deliverables | Exit gate |
|---|---|---|---|
| 00 | Samsung feasibility | model/firmware verification; signed test .wgt; AVPlay/HTML5 codec test; pairing transport spike; ADRs | Device evidence and risks approved |
| 01 | UI/UX implementation spec | validate 35 individual mockups and two overview boards; complete focus maps; responsive states; accessibility; component map | User approves final UI and flows |
| 01.5 | Interactive preview | Approved Full View/direct immersive fixture prototype; checkpoint 170540900012a0bf67a1aa5e1a7d1c4dad125d46 | User accepted and GitHub checkpoint verified; no production implementation |
| 02 | TV shell | Separate production identity/config approval, Home/navigation/focus, immersive Samsung AVPlay controller boundary and abstract catalog/provider contracts using fixtures; no real providers | Focus/route/controller fixtures; native integration and any TV deployment separately authorized |
| 03 (03A foundation) | Content Engine + Live TV/EPG | Free-first scheduled static publisher, approved automatic Live ingestion, provenance/eligibility, refresh/cache/revocation and authorized EPG; channel search/zapping/health | Content Engine acceptance plus existing T03 switch/failure/timezone tests; no manual playlist required |
| 04 | Movies/Series + Search | Metadata joined only to authorized playable VOD, eligible seasons/episodes, global/category search, tracks | No metadata-only watchable entries; source rights and Samsung playback evidence |
| 05 | Profiles + Personalization | watchlist, progress, favorites, kids/PIN, profile switching | Isolation and PIN bypass tests pass |
| 06 | Sports + Smart Player | approved sports metadata/content linkage, advanced reliability, quality/recovery | No inferred sports rights; graceful provider failure and playback soak |
| 07 | LORI Remote | PWA, pairing, D-pad, keyboard, voice fallback, Send to TV | Device pairing/revoke/reconnect tests |
| 08 | Full LORI Manager (when needed) | protected admin, editing/import/EPG mapping/audit; builds on Phase03A publisher | Later approval when editing/sync justifies it; deferred from initial MVP, not deleted from future product |
| 09 | Release audit | regression, performance, security, package signing, installation guide | Real-device acceptance and user approval |

## For every phase
1. Read CLAUDE.md and all relevant docs; inspect git status.
2. Respond with scope, changed files, assumptions, risks, tests. Wait for approval if significant decision needed.
3. Implement ONLY current authorized phase in small changes.
4. Run typecheck, lint, unit/integration, build; real-device steps as applicable.
5. Two fix attempts max per root cause, then stop with evidence.
6. Report test commands/results, unresolved risks, manual checks, files changed, commit hash if authorized.
7. Update phase tracker only with verified evidence. Wait for user's explicit go-ahead before next phase.

## Suggested release milestones
v0.1 after phase 02; v0.5 after phase 05; v0.8 after approved later modules (Phase08 Manager only when needed); v1.0 after phase 09 for accepted release scope. These are scope gates, not calendar dates; deferred Manager scope must be explicit, never reported implemented.

### Phase 07B — LORI Cast (new mandatory subphase, after Phase 07 pairing)
**Scope:** selective video-only handoff from LORI Remote to the TV; authorized catalog item, supported direct URL, and required Gallery/Files paths subject to independent feasibility validation. TV playback controls sync to phone. Full-phone screen mirroring is in scope as a separate explicit mode (user-approved 2026-12-04) through supported platform mechanisms; selective casting never mirrors. 
**Deliverables:** cast command contract, TV cast receiver handler, PWA cast flow, casting status/error UX, threat model, integration/device tests, and design mockups for Cast Picker, Casting and Unsupported Media.
**Exit gate:** selected video plays on TV without phone notifications/screens; unauthorized/revoked sessions fail; invalid/DRM/unsupported media fail safely; Wi-Fi loss/reconnect is handled. The implementation may be blocked by device capabilities, and must report that rather than fake support.
**Sequence:** Phase 07 -> 07B -> 08 -> 09. v0.8 milestone requires Phase 07B acceptance as well.
**Status (2026-12-05):** stage 1 catalog handoff = Send to TV (implemented, host tested). Stage 2 direct URL: `cast-url` command (relay schema + TV parse), `cast/cast-url.ts` SSRF rules (https/443, no credentials, no IP literals, no local names, .m3u8/.mp4 only), host-only TV confirmation, kids fail closed, plays only through the existing media-origin gate (never widens what plays), PWA "Cast a video link" — **implemented + host tested; relay not enabled (DEC-24); HW unverified.** Gallery/Local Files: feasibility-gated, not started (needs transport decision). Mirroring: Samsung Screen Mirroring/AirPlay guidance pending.


### v3.3 extension — Phase 07B External Media
**Mandatory scoped deliverables:** Gallery picker -> secure temporary media handoff; Files picker -> same secure pipeline; direct Video URL input -> strict validation and TV playback. Implement in this order, behind feature flags, with independent acceptance gates. Discovery/feasibility is required before committing to transport design; a relay must be approved explicitly because it may incur costs. Update UI spec, threat model and per-source test evidence. Universal casting from arbitrary apps/websites and protected streams is out of scope.


### v3.4 — Four enhancements integrated without adding phases
- **Phase 00:** spike/test Tizen CH+/CH− key availability, AVPlay surface resize/reparent and mini-player memory/lifecycle; capture exact model and firmware. PiP remains feasibility-gated.
- **Phase 01:** specify UI/focus states for timer, channel zapping overlay, stream health indicator and mini-player; mockups pending.
- **Phase 03:** implement Channel Zapping + Stream Health as part of Live TV, with authorized fallback only.
- **Phase 06:** implement Sleep Timer and **conditional** in-app Mini Player/PiP as Smart Player capabilities; never power off TV or promise native PiP.
- **Phase 09:** regression/soak/security/device tests for all four, with feature flags and safe fallback.
- **Exit gates:** see `docs/TV_ENHANCEMENTS_SPEC.md` and `docs/ACCEPTANCE_TESTS.md`. No code has been started.

## v3.5 dependency clarification
Sequence: 00 -> 01 -> 01.5 -> 02 -> 03 (03A foundation first) -> 04 -> 05 -> 06 -> 07 -> 07B -> 08 when needed -> 09 -> final accepted release scope. Earlier phases may define authorization/session interfaces and use fixtures, but may not claim profile/cast integration PASS before Phases 05/07B exist. Repeat cross-feature parental, timer and cast tests at the dependency gate and Phase 09. Gallery/Files/Video URL remain separately feasibility-gated; no claim of full 07B acceptance while unresolved. Phase03A is a subphase, not a new product/platform or an always-on backend.


## Phase01 closure and Phase02 entry — 2026-10-27
Player rule updated by the final approved Phase01.5 contract: Play/Watch enters immersive fullscreen directly; OK shows controls; Back closes topmost dialog then hides visible immersive controls without stopping. Back with controls hidden, or from Normal Player, Stop/Close + return to exact origin/focus/scroll; explicit presentation control preserves the session. No automatic mini-player/background playback. English default, Albanian additional, dedicated Favorites and explicit-selection-only Live preview remain approved. This supersedes the older Phase01 uniform Back rule.
Phase02 proposed order: directory/identity/configuration approval -> tokens/shared components -> Home/sidebar -> centralized focus/history/modal handling -> fixture skeletons -> player Stop/Close barrier -> settings/capabilities -> focused validation and separately approved device cycle. Candidate React/TS/Vite and ADR-007 focus implementation remain proposals.
User defers detailed Manager layouts, external casting implementation, PIN enforcement, Sleep Timer, advanced recovery/performance/stability and unverified hardware to their owning phases. Optional mini-player/PiP/background playback is future work only and excluded from initial Phase02; this supersedes earlier enhancement scheduling if it implies default availability. Missing later-phase art is not a shell blocker absent a demonstrated direct dependency. Existing future product requirements/feasibility gates remain, not silently deleted. No Phase02 execution authorized in this closure task.

## Free-first Content Engine placement — 2026-10-28

ADR-004/005/008 policy and [ARCHITECTURE.md section 13](ARCHITECTURE.md#13-free-first-content-engine-contract--2026-10-28) govern the new requirements. Phase03A implements provider registry/ingestion, source/territory/expiry eligibility, EPG normalization and bounded scheduled artifact publication before Live integration. Initial MVP has no mandatory paid infrastructure/PC/manual playlist. Hosting selection, named provider/publication permissions and source format/device evidence are gates, not assumptions. Public static data only; no secrets, provider tokens, paid failover or app backend by default.

Dependency order: approved production shell/abstract fixtures (02) -> publisher/schema/allowlist/cache tests (03A) -> separately approved real Live provider/native playback tests (03) -> authorized VOD and linked metadata (04) -> advanced sports/reliability (06). Full Manager (08) is not a dependency for automatic catalog updates. No media integration or infrastructure creation is approved by this documentation checkpoint. New measurable tests CE-01..CE-16 are in ACCEPTANCE_TESTS.md; existing T03/T04/T06/T08 semantics remain.


## Historical Phase02 M3 proposed next milestone — approval required at planning time

M2 closed with18 tests/22 security assertions and12 browser footer/view/locale cases PASS; no footer overlap bug or runtime correction. Detailed M3 input/focus/history architecture, seven proposed new files, exact modification scope, test matrix and risks are in HANDOFF. ACCEPTANCE_TESTS T02-M3-01..12 all PENDING.

Sequence after approval: typed remote actions/repeat guard -> optional Tizen key adapter -> explicit region/node focus graph and modal scopes -> bounded origin/focus/scroll history -> integrate existing Home/frame/preferences -> PC browser and regression checks. Optional Menu/media/colors require actual supported-key intersection and proposed tv.inputdevice privilege; OS Home/volume/power remain owned by Samsung. Native-select versus app-owned option-dialog decision and ADR-007 implementation choice need review. Synthetic nested screens test the stack only, no catalog/profile/Favorites/player implementation.

First obtain separate M2 checkpoint approval if desired, then explicit M3 source/config approval. Physical Samsung validation/deployment is a later separate gate; prior diagnostic key/playback results do not certify production focus. No M3–M6 auto-start; no providers, paid infrastructure, Content Engine or AVPlay scope.


## Historical M3 implementation review checkpoint — 2026-10-30

Local explicit input owner, Tizen adapter, graph/scopes/scroll manager and bounded Back stack implemented without new dependencies or privileges. Existing Home/frame/preferences integrated; inactive M2 PC adapter retained but unbundled. Native select presentation gains app-owned remote choice dialogs, approved tokens unchanged. Only Home is rendered; nested routes tested synthetically, no catalog/provider/player integration. Future Player leave requires explicit release guard; no playback behavior implemented.

46 tests,22 security assertions,3×1000 stress sequences,50 input-owner cleanup cycles and12 browser cases PASS; schema/inventory/typecheck/build PASS. Actual mandatory/optional key delivery, timing, lifecycle/Exit and Samsung readability remain physical-device gates, not reuse of diagnostic PASS. Next: user review, then separately authorized checkpoint/device-validation step. M3 not automatically completed or published; M4–M6 NOT STARTED.


## M3 accepted completion / M4 boundary — 2026-10-31

M3 COMPLETED in user-confirmed scope: actual Samsung D-pad,OK,Back,Menu,view modes,EN/SQ,language persistence,modal trapping,focus/scroll restoration and Home-return PASS. Signed WGT and cryptographic/digest/configuration checks PASS, one installation and corrected launch succeeded. Obsolete diagnostic removed using full application ID; production preserved. Physical held-key timing, Cancel-first exit, deliberate Exit/relaunch, optional keys, quantified overscan/readability and soak remain PENDING, not silently passed. Existing local46 tests/22 security assertions remain recorded evidence.

Next permissible milestone is a separate M4 architecture and requirements review against approved shell/fixture plans, identifying scope, contracts and acceptance criteria before implementation. M4–M6 NOT STARTED. No Content Engine/provider/AVPlay work, workflow, hosting or infrastructure is authorized. M2/M3 source/checkpoint remains uncommitted; exact inventory review and separate Git approval required.


## M4 architecture review workstream — 2026-10-31

ARCHITECTURE section15 owns detailed system/contracts/flows/security/cost specification; ADR-004/005/008 dated refinements record approved policies versus open gates. Sequence: review contracts and unresolved provider/territory/signing/cache/host decisions -> separately checkpoint existing M2/M3 source -> obtain exact implementation authorization. No extra numbered phase. Phase02 interfaces/fixtures ->03A publisher/Content Engine ->03 Live/EPG ->04 VOD ->06 sports/reliability ->08 Manager. GLOBAL/BROAD imply neither worldwide rights nor promised content counts. Paid-if-justified needs measured benefit and separate spend/deployment approval. M4 ARCHITECTURE REVIEW READY_FOR_REVIEW; M4 IMPLEMENTATION NOT STARTED.

## Master delivery sequence — 2026-11-05

LORI TV is a Samsung Tizen streaming app for authorized Live TV, Movies and Series, Sports Center, TV Guide and EPG. The planned experience includes global and category search, recommendations and filters, Continue Watching, Watchlist, Favorites, family profiles, parental controls, subtitles and audio selection, supported voice search, smart quality selection, details and trailers. LORI Remote, Send to TV, LORI Cast and compatible media sharing, and LORI Manager retain their approved scope. LORI Home and safe TV optimization follow a working authorized streaming experience. The existing sleep timer, zapping, stream health, conditional mini-player/PiP and Cast feasibility gates still apply.

### LORI AutoStream Engine — NOT IMPLEMENTED

The standard flow is select a movie or episode, press Play, and resolve an available, authorized, Samsung-compatible source without manual provider setup. Keep six boundaries: catalog/metadata, provider registry, provider adapters, source resolver, playback authorization/evidence, and the Samsung AVPlay engine. Reuse the Content Engine, ADR-004/005/008 and the [trusted state specification](CONTENT_ENGINE_TRUSTED_STATE_SPEC.md).

- Discover only approved integrations from the registry and accept configuration updates through verified, scoped and revocable policy. Adapter interfaces isolate provider failures and untrusted data. Match titles and episodes by stable identifiers and reviewed mappings.
- Check availability and rank only eligible sources. Recheck rights, territory, expiry, revocation and device evidence at Play, after authorized URL refresh and before fallback. Use bounded retries and provider health monitoring. Mark media available, unavailable or unverified according to evidence. A metadata match or HTTP success alone cannot enable Play.
- Validate Samsung media and track compatibility. Select supported audio/subtitle tracks and quality levels. On failure, close the current session before switching to another eligible source. Preserve the approved immersive playback and remote behavior.
- Stream directly, with no automatic downloads or permanent movie-file storage. Jellyfin and manual M3U/Xtream are optional advanced features. Exclude unauthorized scraping, mirror tracking, DRM bypass and promises of free commercial catalogs. Preserve independent rights pins, credential separation, bounded transport, SSRF controls and signed catalog/revocation gates.

Acceptance requires a default flow without manual setup, deterministic matching and selection, authorized URL renewal and fallback, explicit failure and unverified states, and physical Samsung evidence for the approved source and tracks. Exercise tampered config, revoked rights, expired URLs and provider outage. A fallback cannot revive a denied source.

### Movies and Series integration — NOT IMPLEMENTED

Unify posters, descriptions, genres, cast, ratings, seasons, episodes, details and trailers with search, recommendations, filters, Watchlist and Continue Watching. Attach available source, quality and subtitle information only when independently supported. TMDB is a metadata candidate subject to terms and attribution. Video access requires separate provider authorization. Evaluate authorized streaming integrations and compatible addon protocols, including the architectural approaches of Stremio and Nuvio. Do not auto-trust addons or execute their code on the TV. Acceptance requires correct episode identity, authorized metadata/artwork use and clear unavailable states without fabricated playback.

### LORI Home — NOT IMPLEMENTED

Plan a personalized custom launcher app inspired by the user reference images: glass-style presentation, dynamic wallpaper, app shortcuts, time/weather, music and live sports scores, quick access to LORI TV, D-pad navigation and performance-conscious animation. Native Samsung Home replacement, Home-button interception and automatic startup require separate platform feasibility evidence. Acceptance requires responsive remote navigation, approved shortcut behavior and measured animation performance on the target.

**Preserved scope (2026-12-02):** [LORI_HOME_AND_DEBLOAT_SPEC](LORI_HOME_AND_DEBLOAT_SPEC.md) records all nine required items: custom Home screen, personalized launcher, installed-app discovery, launching and organization, favorites and shortcuts, hiding apps, reversible debloat, restoration of original settings and Manager integration. It also separates launcher-level work from system-level work, evaluates MIT Couch TV and Haven reuse, and marks Tizen 10 compatibility UNVERIFIED. It remains a final milestone (E6) after the core media app is stable.

### Samsung safe debloat and optimization — NOT IMPLEMENTED

Inventory installed apps, record a performance baseline, and propose removal only of unused removable apps, supported Home customization and supported background-activity reductions. Measure before and after, document reversibility and rollback, and obtain approval before device changes. Root, firmware, service-menu and system-level changes require separate risk assessment and explicit authorization. Acceptance requires measured impact and confirmed rollback paths.

**Preserved scope (2026-12-02):** see [LORI_HOME_AND_DEBLOAT_SPEC §4](LORI_HOME_AND_DEBLOAT_SPEC.md#4-debloat-design-e7). System-level changes are performed by the user in Samsung's own UI, one approved item at a time, with a baseline record and a tested rollback. It remains the final milestone (E7).

### Planning labels and dependencies

The labels below identify delivery groupings. The canonical phases above and their specifications, acceptance IDs and release gates retain ownership. In particular, existing Phase 07 is Remote, 07B is Cast, 08 is Manager and 09 is Release. Implementation 07B–07D of the Trusted State Probe is separate from Cast. Planning 08, 09 and 16 refer to the work below. Each grouping needs its own execution approval.

| Planning label | Scope and exit gate | Existing ownership or dependency |
|---|---|---|
| 07D | Samsung certificate trust and device authorization. Establish applicable trust anchors, chain and revocation policy, and privately confirm target DUID authorization. **PENDING**, next review. | Probe 07C cryptographic PASS. Installation approval remains separate. |
| 08 | Real-device trusted-state testing. Record widget WebCrypto, nonce, UTF-8, clone, IndexedDB transaction/restart and clock evidence. **PENDING**. | 07D and separately approved device procedure. Supports ADR-008 and Phase 03A. |
| 09 | First authorized playback integration. Prove one approved source from rights and eligibility through AVPlay, including Stop/Close and error handling. **NOT IMPLEMENTED**. | Target evidence, provider approval and approved production trust design. Phase 02/03/04 boundaries apply. |
| 10 | LORI AutoStream Engine. Prove policy-controlled discovery, matching, refresh, ranking and bounded eligible fallback. **NOT IMPLEMENTED**. | Planning 09, ADR-004/005/008 and existing CE acceptance. |
| 11 | Automatic Movies and Series catalog. Verify metadata rights, episode mapping, search and playable-source linkage. **NOT IMPLEMENTED**. | Planning 10 and canonical Phase 04. Profile-dependent features retain Phase 05 gates. |
| 12 | Live TV, EPG and Sports Center. Verify authorized channels, guide timing, sports rights, switching and health. **NOT IMPLEMENTED**. | Planning 10 and canonical Phases 03/06. |
| 13 | Profiles, Watchlist, subtitles, playback UX and remaining approved features. Verify profile isolation, PIN enforcement, tracks and remote behavior. **NOT IMPLEMENTED**. | Canonical Phases 05/06/07/07B and conditional Phase 08 Manager dependencies. |
| 14 | LORI Home. Verify launcher feasibility, focus and performance. **NOT IMPLEMENTED**. | Accepted streaming experience and separate platform review. |
| 15 | Samsung safe debloat and optimization. Verify removable scope, measurement and rollback. **NOT IMPLEMENTED**. | Stable streaming baseline and separate approval for changes. |
| 16 | End-to-end testing, acceptance and release. Preserve physical, regression, security, signing, rollback and user release gates. **PENDING**. | Canonical Phase 09 and all applicable scope dependencies. |

### Verified progress and next task

- Accepted Phase 00 scope includes R6 local MP4, R8 HTTPS HLS and remote navigation. Phase 01 and 01.5 are complete for their approved scopes. Phase 02 M1/M2/M3 are accepted within their documented boundaries.
- Phase 03A has a validated fixture foundation. Implementations 01–05 added bounded transport, M3U parsing, fixture adapter, media evidence and active-catalog revocation/rollback coverage. Latest scoped run: strict TypeScript and 132/132 tests PASS in isolated Docker. Production trust, hosting, providers and playback remain incomplete. The pending Windows/Java suite is a separate gate from probe verification.
- Implementation 06 produced the proposed trusted state specification. Implementation 07 prepared the [probe procedure](TRUSTED_STATE_TV_PROBE.md). 07B produced the separate probe package `c3Wvtu8t9D` with SHA-256 `02b0ec061cc7efadebaeb0ed3d0a17cc6e3df32179c0257d50f540c2e9dd73a3`.
- 07C cryptographic verification **PASS** in isolated Temurin 21: exact ZIP inventory and CRCs, author and distributor RSA-SHA512 signatures, and 7/7 author plus 8/8 distributor reference digests. Certificate continuity and dates do not establish Samsung platform trust or target device authorization. Chain, applicable revocation policy, DUID and installation authorization remain open.
- **Next recommended action: Phase 07D**, after separate approval. Establish Samsung certificate trust and target authorization before asking for installation and physical testing approval.


### Verified progress and next task — update 2026-11-29

The section above is historical: its 132/132 figure and "next recommended action: 07D" are superseded.

- **Host tests, last verified 2026-11-23 on the Windows host with temp files redirected:**
  - `node --test` (all except `uri-security`): **216/216**;
  - `tsc --noEmit`: exit 0;
  - `experiments/samsung-h/tests/h2-harness.test.mjs`: 8/8.

  The S0 re-run results are recorded in [HANDOFF](HANDOFF.md).
- **Architecture:** [Final-Spec-03](final-spec-03/FINAL-ARCHITECTURE.md) is the approved baseline, with decisions recorded in the [2026-11-29 refinement](ARCHITECTURE_DECISIONS.md#final-spec-03-baseline-and-recorded-user-decisions--2026-11-29). The delivery order is [IMPLEMENTATION-PLAN](final-spec-03/IMPLEMENTATION-PLAN.md) steps S0–S13 plus extensions E1–E8. They map onto the canonical phases and the planning labels above, which keep ownership.
- **Next:**
  - S0 (records, H2 fix commit) is done in this checkpoint;
  - **S1, the Samsung hardware validation session**, is prepared but needs approval for signing, the LAN lab server and firewall rule, and installation;
  - hardware-independent local work (S3–S5 host-side parts) may proceed under the 2026-11-29 authorization.

  The production network gate (DEC-24) stays blocked.

## Post-research functional completion — 2026-12-05 (user-approved direction)
Source: competitive investigation 02 (`C:\Users\Krris\lori-research\competitive-02\`, 8 reports, read in full). Concepts only: no GPL or proprietary code, strings or assets. Every item below is clean-room TypeScript.

### Open functional acceptance issues (not cosmetic; open until physically verified)
| Issue | State |
|---|---|
| Search keyboard→results black flash | Fixed in code (0ca1fb4): LORI on-screen keyboard with a read-only mounted field, so no IME and no window resize (TV probe: 0 resizes). The Samsung keyboard stays an option. **Needs a TV install and physical check.** |
| Trailer must play the exact video | Code (4a6c441): watch URL plus Smart Hub `PAYLOAD`. Dev-only variants A/B/C for one physical session. No public document confirms a Tizen YouTube deep link. **Needs a TV install and physical check.** If none works: document it and propose the official in-app YouTube IFrame player under a separately approved network delta. |

### Accepted improvements, placed in existing phases
| # | Improvement | Class | Phase / module | State |
|---|---|---|---|---|
| 1 | Live channel variant merge (canonical key, HD/FHD/4K/RAW rank, manual merge/unmerge, members as fallbacks) | MISS | M4 Live / `live/channel-merge.ts`, Manager | Wired 2026-12-05 (host-tested, not yet on the TV): the live service builds canonical channels; zapping walks them; the player falls back through playable variants within the profile's quality cap (`live/variant-fallback.ts`); Manager shows variant groups with merge/split/re-merge, using the same TS merge key; decisions are exported in lineup v2 |
| 2 | EPG mapping ladder (manual → tvg-id by priority → exact name → normalised name with +1 awareness → one-edit suggestions only; "guide ran out" fallback) | IMP | M4 / `live/epg-match.ts`, Manager | Wired 2026-12-05 (host-tested): the live service links guides across prioritised sources; Manager guide ids arrive as tvg-ids through the signed lineup; Manager EPG suggestions use the shared merge key |
| 3 | Atomic guide store (generation swap, last-known-good, refresh overdue on resume) | MISS | M4 / `live/guide-store.ts` | Wired 2026-12-05 (host-tested): `live/live-loader.ts` persists fresh guides atomically and falls back to last-known-good; the dev app uses it at startup |
| 4 | Player recovery refinements (started = position advanced ≥ 1 s, live freeze → reload once → next, forward-jump guard, suspend/restore check) | IMP | M2/M4 `player/`, `resolver/` | **Host tested 2026-12-05:** verified start (3 s advance, stricter than 1 s), freeze watchdog → bounded reopen (live 2/10 min, VOD 1) → resolver next, release on app hide (resume via Continue Watching), and the new VOD forward-jump guard (undo once, then FORWARD_JUMP recovery; user seeks and live exempt). Needs device verification |
| 5 | Format learning (profile/codec/container; demote only after 2 independent failures) | IMP | `resolver/ranking.ts` | Wired 2026-12-05 (host-tested): `resolver/intelligence.ts` codec learning from AVPlay's measured VIDEO track or name hints; demoted after 2 decoder failures (network failures never count), one success restores; bounded per-device store |
| 6 | Quality menu from the preflighted HLS master; declared vs measured quality | IMP | `net/media-preflight.ts`, player UI | Partly wired 2026-12-05: measured height replaces the declared label in ranking and the quality cap, and an overstated label is reported (not punished). Quality menu logic host tested (`player/quality-menu.ts`: master variants, one choice per height, failed codecs hidden, cap respected); the player UI needs DEC-24 (the TV cannot read remote playlists yet) |
| 7 | Shared-upstream awareness: sources behind one upstream count as one when choosing the next fallback; different hostnames are not proof of independence | IMP | `resolver/` | Wired 2026-12-05 (host-tested): one upstream (host + path, query ignored) is tried once; the best-ranked alias is kept and the others are reported |
| 8 | Shaka Player (Apache-2.0) as the DEC-24 option 1 engine for Lane A HLS (preventive request filtering) | IMP | isolated feasibility package | Lab on the TV 2026-12-05: offline rows PASS incl. SH-10 30 min soak (324 cycles, 0 failures, heap +8 MB) and SH-06 by clock (drift −1 ms/25 s, 0 stalls; frame counters unavailable on the hardware plane); AVPlay comparison in the evidence; networked HTTPS experiment and dual-engine design prepared (`experiments/shaka/DEC24-HTTPS-EXPERIMENT.md`, `DUAL-ENGINE-ARCHITECTURE.md`, `player/engine-select.ts`, Shaka off); networking awaits approval. **2026-12-06:** the Shaka SessionController adapter (`player/shaka-session.ts`) is host tested and fits the router; not bundled until DEC-24 + owner approval |
| 9 | "Where to watch" chips from TMDB watch providers (server-side, regional, JustWatch/TMDB attribution) → Lane C handoff | IMP | catalog-api, Details | **Implemented + host tested** (publisher watchProviders AL→GB→US; Details chips → provider app by name; streaming-service rails on Movies/Series, subscription/free only). Real data needs a TMDB enrich run (owner) and the DEC-09 terms check; HW unverified |
| 10 | Add source from phone via LORI Remote (fills fields, secrets never echoed, TV confirms) | IMP | relay + Settings | Wired 2026-12-05 (d740751, host-tested): phone form → relay → TV confirmation; the password is never stored or echoed |
| 11 | Sports Center event→channel mapping on a licensed feed (mocked fixtures first) | MISS | Phase 06 | Wired 2026-12-05 on a labelled TEST fixture (host and DOM tested, browser-checked, not yet on the TV): Sports screen (Live/Upcoming/Results, sport filter), strict feed parser (never invents results), event → channel via broadcaster merge key and guide titles, Watch only for live/imminent events on a playable channel, kids information-only. Licensed feed still a decision |
| 12 | Manager declarative import rules (strip/rename/category map) feeding the merge key | IMP | Manager | Wired 2026-12-05 (host and browser tested): per-source rules (literal strip, rename, group map, skip groups) applied at preview with counts; stable ids, merges and authorization kept; cleaner names feed the merge key; Manager "Rules…" editor (EN/SQ) |
| 12b | Signed live lineup (Manager export → `scripts/sign-lineup.mjs` → TV `live/lineup.ts`: DEC-10 verification, anti-rollback, join with TV-held streams) and series/episode export (Manager episodes → seed → publisher) | IMP | Manager, M4/M5 | Done 2026-12-05 (host-tested). **TV side done 2026-12-05 (host and DOM tested, not yet on the TV):** series and episodes are read from verified publications (an episode plays only with a verified, approved-origin, unrevoked stream), Details lists episodes and OK plays one, Continue Watching shows the series card; a packaged `[Test]` series exercises it in Dev (63724bb). The Dev app applies a signed lineup at startup: verify, anti-rollback, join with TV-held streams, fall back to the current channels; Settings > Sources shows the version (see the lineup commit). Also fixed: the publisher refused every series with an IMDB id (its `\d` was missing) |
| 13 | EPG programme search; Back restores the exact view and scroll | IMP | `search/`, navigation | Programme search wired 2026-12-05 (host and DOM tested, not yet on the TV): "On TV" in Search over mapped guides; airing first, accent-folded, 24 h window; OK on an airing programme opens the channel, later ones show the start time; never for kids profiles. Back already restores view and scroll |

**Mini player (TV_ENHANCEMENTS_SPEC D), 2026-12-05:** `player/mini-player.ts` coordinator + `SessionController.resize()` (one surface resized to a corner, kept across recovery reopens, cleared on release; never a second stream) — host tested, **flag OFF**, not in the player UI until the device proof MP-1..4 (surface resize, overlays above video, focus, lifecycle/memory). If the proof fails: report BLOCKED and keep return-to-player.

**Device result 2026-12-05 (integrated-0399cb4):** the mini player resize (MP-1) is accepted by AVPlay while playing (visual check pending). The second-`<video>` test showed **one decoder per app**: starting an HTML5 video paused AVPlay. **Multi-Watch with two live streams is BLOCKED on the UE50M70HAUXXH**; the options for owner decision are a single stream with static Now/Next tiles, or a sequential quick-switch view.

**Owner decision 2026-12-05: Multi-Watch Quick Switch (implemented in the Dev app, host-tested, not yet on the TV).** Live TV shows up to four pinned channels as tiles: a logo badge (a monogram; remote logos are never loaded), number and name, Now/Next from the EPG, and the active channel marked "Watching". Exactly one stream plays, in the existing single-surface player; CH± there switches only between the pinned channels; a blocked pinned channel never opens. Static previews appear only if a legitimate packaged image source exists (none today). Selection is per profile (`stores.quickSwitch`). Code: `src/live/quick-switch.ts`, `app/screens.ts` (Live), `app/player-view.ts` (ring); tests `tests/multi-watch.test.mjs`. **Scope of the limitation:** the one-decoder finding was measured on the UE50M70HAUXXH (Tizen 10) only and is not generalised to other Samsung models. The single-stream mini-player architecture is kept.

**Future optional:** a second simultaneous stream only on a model where hardware proves it (never played silently); live pause, recording, NAS, Stalker (user-issued portal only); bundled `<tizen:service>`.

**Rejected:**
- embed aggregation and named "server" menus, including SigmaPlay's nested third-party players;
- client-side API keys;
- torrent/debrid;
- CORS-bypass proxies and STB/MAC emulation;
- the undocumented ESPN API and its VPN-block workaround;
- `access origin="*"`;
- any GPL code or strings.

**TV findings 2026-12-06 (integrated-88fbf87), fixed in code:** the series primary action now tags the player title with the episode; ±10 s are disabled until playback is verified (the controller refuses seeks for ~3 s while it checks the stream); an episode stopped in its first 10 s shows "Continue S1 E3" without "· 00:00". Need the next approved install. The pre-install package checklist (secrets, LAN addresses, relay, sockets, WebRTC, network calls) is now automatic in `package-dev.mjs`. Health check 2026-12-07: `docs/HEALTH-CHECK-2026-12-07.md` (no critical findings; M9 RC requirements listed). The c76c550 Dev package is installed; the three 2026-12-06 fixes and the full regression pass on the TV (`experiments/p2/evidence/2026-12-07/integrated-c76c550/`). A 4 h soak of the installed 88fbf87 passed 3300/3300 cycles, heap flat 10–14 MB; start time rises ~17 % in the second hour after a launch and recovers on relaunch (watch item for M9; evidence `m9-soak-88fbf87`).

### Device feasibility gates (tests, not code)
1. Shaka MSE on this TV: one Lane A HLS VOD and one live, compared with AVPlay.
2. A second `<video>` beside AVPlay: decides PiP and Multi-Watch.
3. YouTube exact-video handoff (above).

## Product direction clarification — 2026-12-12 (owner)

**LORI TV is not an open-licence or public-domain-only application.** The agreed Hybrid architecture is inspired by SigmaPlay, Stremio, Nura Player and Haven. It requires:

- a comprehensive universal catalog of modern and classic movies and TV series;
- catalog discovery independent of playback availability;
- dynamic metadata:
  - trending, popular, upcoming;
  - genres and collections;
  - seasons and episodes;
- automatic source discovery across integrated providers and authorized add-ons;
- automatic source ranking, quality selection and fallback;
- **no** mandatory personal IPTV subscription, Jellyfin server or manual source selection;
- official-app handoff as a secondary option.

**Blender and public-domain films are playback-validation seeds, not the content limit.**

**Broad commercial-content provider integration stays explicitly OPEN on the roadmap.** It is an open workstream after package 3 acceptance, not part of package 3, and it reuses the existing research:

- `C:\Users\Krris\lori-research\competitive-02\` (SigmaPlay deep analysis, IMD TV, StremioK);
- `C:\Users\Krris\lori-research\competitive-03\` (provider candidate matrix, catalog and add-on architecture).

The project rules still apply to every provider:

- licensing, DRM, territorial and provider terms;
- no access-control bypass;
- signed-origin approval per server.

SigmaPlay's own embed-aggregator playback pattern stays rejected (Competitive-02, authorization), while its catalog and discovery experience remains a model.

Already in place for this direction:

| Piece | Where |
|---|---|
| TMDB discovery rails, independent of playback | package 2 |
| Parallel provider discovery, ranking, quality limit, fallback | package 3, W1 and W8 |
| Title merging across sources | W2 |
| Authorized add-ons | W6 |
| Official-app handoff | W7 |

## Additions from COMPETITIVE-DEEP-04, 2026-12-19

Details: `docs/PACKAGE-3B-B5-REPORT-2026-12-19.md`, sections 4 to 6. Nothing here changes the approved order.

| Phase | Addition | Needs |
|---|---|---|
| B6 | Start before the slowest provider; look for sources while Details is open; reason per provider; same height first; same release family; next episode for on-demand series | One real provider |
| Sports Center | Events without two teams (F1, MotoGP, UFC, tennis), day groups, unknown times, team aliases, tabs with counts | Nothing |
| Sports Center | TheSportsDB fixtures through the catalog service (covers Kategoria Superiore) | Owner approval of the source |
| B8 | RTSH TANI by name in the permission letter; recent and hidden channels; dated broadcaster table | Owner sends the letter |
| Package 5 | SIMKL with code approval; release calendar | Account registration by the owner |
| Package 6 and 7 | Two-pane Live TV and Sports, "Up to S1E7", weekly list; hold-to-move in LORI Home | Redesign phase |
