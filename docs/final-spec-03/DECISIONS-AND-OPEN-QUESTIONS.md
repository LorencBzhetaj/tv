# LORI TV — Decisions and Open Questions (Final-Spec-03)

**Revision 3** · 2026-11-29. Revision 2 is preserved in `..\Final-Spec-02\`; its §2 conflict tables for DEC-01, DEC-04, DEC-11 and DEC-24 remain the authoritative analysis and are not repeated here.

`docs/ARCHITECTURE_DECISIONS.md` owns ADR numbering. Nothing in this document is recorded in the repository.

**Status vocabulary.**

| Status | Meaning |
|---|---|
| **APPROVED-ADR** | Recorded in the repo's ADRs |
| **USER-APPROVED (not yet recorded)** | Approved in chat; no ADR refinement exists yet |
| **USER-RETAINED BLOCKED** | The user explicitly kept it blocked |
| **PROPOSED** | Recommended here, not approved |
| **HW-DEPENDENT** | Decided by a TV test |
| **OPEN** | Not yet decided or recommended |

## 1. Register

| ID | Decision | Status | Recommendation in revision 3 | Blocks |
|---|---|---|---|---|
| DEC-01 | Automatic sequential fallback (eligible, authorized only; notified; release between attempts) | USER-APPROVED (not yet recorded) | Record as an ADR-005/§15 refinement; closes P01-D10 | M06 |
| DEC-02 | Budget values | PROPOSED; HW-DEPENDENT (H6, H7) | 3 attempts / 45 s / 15 s startup / 3 s verification / 5 s release. **Ladder:** buffering 20 s live / 30 s VOD; frozen clock 10 s; reopen budget live 2 per 10 min, VOD 1. Nura reference: 25 s / 4 reconnects. Measure on the TV | AC-RES, AC-REC |
| DEC-03 | Play-time evidence threshold | PROPOSED | Profile evidence required for Lane A eligibility; individual and local success used for ranking only | Lane A Play |
| DEC-04 | Device-local user-source lane | USER-APPROVED (not yet recorded) | Record the user-credential class and lane boundary (ADR-005, §13/§15) | Lane B |
| DEC-05 | Network policy shape | HW-DEPENDENT (H1–H3) | Ceiling + runtime narrowing only if H2 passes fully and a security review accepts it | DEC-24, Lane B, user add-ons |
| DEC-06 | LAN HTTP / self-signed HTTPS | HW-DEPENDENT (H4, H5) | HTTP to private hosts only; never a certificate bypass | LAN Jellyfin |
| DEC-07 | Credential store | HW-DEPENDENT (H8, H9) | WidgetData → KeyManager → session-only | Lane B persistence |
| DEC-08 | Durable store engine | HW-DEPENDENT (HW-S1; probe `c3Wvtu8t9D` must be rebuilt) | IndexedDB if it passes; else bounded `localStorage`, and Lane A production is blocked | Progress, revocation |
| DEC-09 | TMDB terms, attribution, key custody | OPEN, **priority 1** | Publisher-only key; attribution; confirm non-commercial personal use. Nura's backend-proxy pattern is noted but not needed: the publisher builds static metadata | Metadata, search breadth, handoff |
| DEC-10 | Catalog signing, envelope, host, keys | OPEN (ADR-008 gate) | Choose after the planning-08 WebCrypto evidence | Lane A production, LORI add-ons |
| DEC-11 | Next-episode autoplay | USER-APPROVED (not yet recorded); values in DEC-27 | Record as a §15 refinement; closes P01-D07 | FR-H6 |
| DEC-12 | Profiles and PIN (ADR-006) | CLOSED 2026-12-03: local convenience lock, reset by clearing app data (ADR-006) | Implemented in the dev identity | FR-E1 (R1-b) |
| DEC-13 | VOD midstream fallback | PROPOSED | After the ladder: one fallback at `last − 10 s`, at most 2 per session | §7.6 |
| DEC-14 | External subtitle sources | PROPOSED | Provider and user-server subtitles only; no OpenSubtitles | M08 |
| DEC-15 | MPEG-TS and Xtream URL forms | HW-DEPENDENT (H10) | Add `ts` only after H10-2 | Xtream |
| DEC-16 | Catalog caps and shard layout, incl. the **TMDB-wide metadata index** size | OPEN | Keep the caps for R1; budget the metadata-only index separately (proposed ≤ 20,000 compact records, measure TV memory) | Search breadth |
| DEC-17 | Hung-prepare policy | HW-DEPENDENT (H7) | Stop with `PLAYER_STUCK` unless H7-1 passes | AC-RES-3 |
| DEC-18 | Does CSP bind AVPlay media? | HW-DEPENDENT (H1) | The resolver allowlist stays mandatory either way | DEC-05 |
| DEC-19 | Freshness authority host and cost | OPEN (direction APPROVED-ADR 2026-11-06) | Free-alternative comparison per ADR-004 | Lane A cold-start Play |
| DEC-20 | Trailers | PROPOSED: defer | YouTube app handoff first | FR-E9 |
| DEC-21 | Documentation sync + commit of the H fix | PROPOSED; needs approval | Record DEC-01/04/11 and DEC-24 status, B0, H status, Audit 02, the investigations and Final-Spec-03 | All implementation |
| DEC-22 | Official-app handoff | PROPOSED, **priority 1** | Approve as the secondary Lane C; licensed availability data only; no undocumented Samsung operations without explicit approval | FR-X |
| DEC-23 | Identity without TMDB IDs | PROPOSED | Provider-scoped key + reviewed alias | Lane A PD items |
| DEC-24 | Production network gate | **USER-RETAINED BLOCKED** | Prerequisites in revision 2 §2 + AC-NET-1..3; **adds** the `application.launch` and `application.info` privileges for handoff (X11) to the reviewed diff | All production playback and handoff |
| DEC-25 | Track API shape | HW-DEPENDENT (H11) | From H11 | FR-P11 |
| DEC-26 | Does the cold-start authority lock apply to the user lane? | OPEN | Recommended: catalog lane only; conservative reading (all Play locked) until decided | Lane B cold start |
| DEC-27 | Autoplay countdown and chain values | PROPOSED | 10 s countdown; chain limit 3 | AC-AUTO |
| **DEC-28** | Add-on protocol and user-added add-ons | **PROPOSED (revised after Addendum 01)** | Adopt the Stremio-compatible protocol for Lane A (LORI static signed add-ons) **and** opt-in, data-only user add-ons in Lane B under the seven rules of §5.4. Haven's evidence (QuickJS remote extensions, debrid/torrent chains) confirms that the "data only" and stream-filter rules are essential | FR-A |
| **DEC-29** | Internet Archive origin and redirect policy | PROPOSED; HW-DEPENDENT (HW-F2) | Pin resolved mirror origins at publish time if AVPlay follows the 302; otherwise resolve to the `d1`/`d2` server via the metadata API and allow `*.archive.org` mirrors only with a reviewed pattern | `lori-archive` |
| **DEC-30** | Live channel admission (Lane A) | PROPOSED | Broadcaster's own CDN; terms permit third-party apps; no header spoofing; territory satisfied; per-channel review. Lane B live follows the user's attestation | `lori-live` |
| **DEC-31** | Embedded players | PROPOSED | **Reject third-party embed hosts outright.** Official embeds (YouTube IFrame) stay deferred and need an ADR for a non-AVPlay player; trailers start with app handoff | FR-E9 |
| **DEC-32** (new) | User-add-on kill switch in the signed control | PROPOSED | Add a boolean `userAddonsAllowed` (default true when the feature is enabled) to the CatalogControl schema v2; the TV disables all user add-ons when false | FR-A5 |

## 2. Approval decisions waiting on the user

Ordered by what unblocks the most.

1. **DEC-21**: allow the documentation sync in the repository and the commit of the H-experiment fix. This includes writing the dated ADR refinements for DEC-01, DEC-04 and DEC-11, and recording DEC-24 as retained blocked.
2. **The H1–H11 hardware session**, plus the new HW-F1, HW-F2, HW-L1 and HW-A1 checks: signing the development stages, the lab server on the LAN, installing four test apps. Each step is approved separately.
3. **DEC-28**: approve the revised add-on policy (Lane A protocol + opt-in user add-ons under the seven rules).
4. **DEC-09 and DEC-22**: TMDB use and official-app handoff.
5. **DEC-26** cold-start scope; **DEC-27** autoplay values; **DEC-32** kill switch.
6. **DEC-29 / DEC-30** Lane A admission rules; **DEC-31** embed policy.
7. Later: DEC-10 / DEC-19 (signing, host, authority, any cost), DEC-12 (profiles), DEC-16 (sizes), DEC-24 gate proposal.

## 3. Conflicts with recorded documents (summary)

The full tables are in revision 2 §2.

| Approval or proposal | Conflicting text still in the repo | Resolution route |
|---|---|---|
| DEC-01 | `UI_UX_SPEC.md:257` P01-D10 "no automatic fallback"; `ARCHITECTURE.md:283` "explicit Retry precede advanced recovery" | Dated refinement (DEC-21) |
| DEC-04 / DEC-28 | ADR-005 "no reusable secrets in TV"; `ARCHITECTURE.md:135` "no secret-bearing descriptor"; `ARCHITECTURE.md:229`; `registry.permits` HTTPS-only | Dated refinement: user-credential class; credential handles |
| DEC-11 | `ARCHITECTURE.md:283` "No … autoplay"; `UI_UX_SPEC.md:171/195/196` | Dated refinement; closes P01-D07 |
| DEC-22 | None. It needs new privileges, which falls under DEC-24 | Gate |
| DEC-28 user add-ons | ADR-005 "untrusted alternatives are denied" | The refinement must define user add-ons as a user-lane, user-attested class, outside catalog eligibility |

## 4. Remaining limitations

These are not decisions; they are facts to keep visible.

| Area | Limitation |
|---|---|
| Content availability | In-app playback is limited to reviewed public-domain and open content, official broadcaster channels whose terms allow it, and the user's own sources. **Current commercial titles are handoff-only or unavailable.** The TMDB catalog is **metadata, not content** |
| Licensing | Per-item and per-channel reviews have not started; TMDB terms are unconfirmed; broadcaster terms are unconfirmed; the user's IPTV terms are the user's responsibility |
| Hardware | H1–H11, HW-F1/F2/L1/A1/K1/S1/P1/P2 are all **not executed**. MOV and MKV playback, the redirect, tracks, credential storage and durable storage are unknown |
| Tooling | REA's Android tools are blocked by Smart App Control (not disabled, by instruction). JADX and Apktool work through their CLIs |
| Infrastructure | Signing scheme, host and freshness authority are unchosen; no cost is approved |
| Records | HANDOFF and ROADMAP are stale; three user approvals exist only outside the repository |

## 5. Unresolved questions (carried over; one closed)

Items 1–11 of revision 2 remain open. **Closed:** Blender availability is verified (Addendum 01 §4.4).

**New:**
- 12. Whether Tizen reports network-change events to a widget (needed for recovery step R3).
- 13. App IDs and payload formats for Tubi, Plex and Samsung TV Plus on this model (HW-L1).
