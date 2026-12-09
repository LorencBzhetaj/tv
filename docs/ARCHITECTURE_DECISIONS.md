# Architecture decisions and unresolved gates

## Decision record format
Every ADR must include Context, Options, Decision, Evidence, Risks, Date, Approver. Never silently decide an unverified TV capability.

| ADR | Decision required | Evidence before approval |
|---|---|---|
| 001 | Exact TV model, firmware, Tizen version, supported dev install | On-device settings screenshot and signed .wgt smoke test |
| 002 | Target playback evidence and remaining format/audio/subtitle capabilities; production AVPlay selected by ADR-005 | Existing R6 MP4/R8 HTTPS HLS evidence retained; no blanket provider/DRM PASS |
| 003 | LAN peer link vs authenticated outbound relay | Test phone-to-TV communication on real Samsung and iPhone/Android |
| 004 | Free-first static publisher APPROVED as architecture policy; host recommendation conditional | Public-data rights, free budgets and actual TLS/CORS/cache tests before deployment; backend only by separate approval |
| 005 | Playable-only/provider/ad policy APPROVED; named provider integrations pending | Provider registry, rights/publication evidence, territories, source resolution and native playback evidence |
| 006 | Profile/PIN storage and threat model | Verified TV storage and lock-bypass tests |
| 007 | Explicit custom TypeScript graph/scopes implemented locally for M3 | Local tests/browser PASS; physical D-pad/Back/capability acceptance PENDING |
| 008 | Signed versioned atomic catalog + bounded refresh/LKG/revocation APPROVED as design | Scheduling, expiry/outage, signature/schema/digest, rollback and migration acceptance still unimplemented |

## Recommended boundaries
- `apps/tv`: TV-only UI and platform adapters. No admin secrets.
- `apps/remote`: phone PWA and paired command client. No direct arbitrary playback URL command.
- `apps/manager`: protected admin UI; backend only when approved.
- `packages/domain`: typed models and authorization policies.
- `packages/catalog`: safe M3U/XMLTV parsing and search index.
- `packages/player`: capability interface and player state machine.
- `packages/protocol`: schema-validated paired commands and ACKs.
- `packages/design`: shared colors/type/spacing, with platform-specific components.
- `services/api`: optional hosted relay/catalog API only after ADR approval.

## Content model constraints
`StreamSource` must carry source provenance, allowed use/rights status, expiry, format, supported region and capability requirements. Movie metadata is distinct from playability. Content provider rights must be checked before listing playable actions. Provider credentials never published to TV bundles or client JSON.

## Update design
App binary: signed Tizen package updates via documented developer/install method, subject to Samsung policies. Catalog: signed/versioned JSON, staged publish, checksum, schema version, cached last-known-good and rollback. Never promise unattended TV package updates without validating device/channel support.

## Security baseline
Secure pairing (short-lived code, TV approval, revocation, rate limiting); admin auth/RBAC; import size/time bounds; no unsafe XML entities; no SSRF; source URL validation; CSP; audit logs; profile data deletion; minimal retention; no automatic third-party rights circumvention.

## LORI Cast decisions pending Phase 00 / 07B
- ADR-C01: Verify Tizen app can receive commands from paired PWA over local transport; if not, choose authenticated relay with operating-cost implications.
- ADR-C02: Confirm AVPlay/HTML5 supported source formats and CORS/network requirements for direct URLs.
- ADR-C03: Decide whether personal phone files are feasible without persistent phone-server dependencies; defer if not.
- ADR-C04: Determine per-profile parental PIN enforcement and whether incoming cast requires on-TV confirmation.
- ADR-C05: Check built-in Samsung AirPlay availability separately; it is not LORI Cast functionality.

## v3.5 register normalization — 2026-10-26
The numbered table in this document is authoritative: 001 device/install, 002 playback, 003 transport, 004 catalog hosting, 005 providers, 006 PIN, 007 focus, 008 updates. Earlier architecture prose incorrectly used 002 for focus; corrected without changing an approved technical decision. Historical normalization status (2026-10-26) was pending evidence/approval; later records/evidence supersede that blanket status.

Cast references: C01 refines 003, C02 refines 002, C03 covers selected-file transfer, C04 applies 006 to incoming-cast confirmation, C05 records built-in AirPlay separately. Required Gallery/Files/URL paths remain feasibility-gated, with BLOCKED status and explicit scope review if infeasible. External URL SSRF denial is distinct from a future narrowly authenticated local transfer capability.

Provider authentication is unresolved: never embed reusable provider credentials in public bundles/catalogs. Evaluate provider-approved short-lived playback authorization or an approved service architecture under 004/005; do not assume all IPTV sources can be supported.

## ADR-004 — Free-first static Content Engine

- **Context:** user requires no mandatory recurring infrastructure cost, no always-on PC and no permanent application backend for the initial personal TV. Automatic catalog updates must precede a full Manager.
- **Options:** scheduled hosted publisher with GitHub Pages; same publisher with Cloudflare Pages; always-on paid API/database (rejected as mandatory MVP).
- **Decision:** approve static/free-first architectural policy only. Recommend GitHub Actions + Pages conditionally; Cloudflare Pages is the evaluated alternative for configurable headers. Actual host/account/workflow deployment remains unapproved. Publisher duties, limits, security and comparison are canonical in [ARCHITECTURE.md section 13](ARCHITECTURE.md#13-free-first-content-engine-contract--2026-10-28); no duplicate infrastructure service required. Move foundation to Phase03A; Phase08 Manager remains optional/full administration.
- **Evidence:** user Final Content Engine Architecture Decisions (FREE-FIRST); official GitHub/Cloudflare sources linked in section 13, checked 2026-10-28. This is document research, not an operating service or TV endpoint test.
- **Risks:** public exposure, data-republication restrictions, quotas/free-plan changes, missed or disabled schedules, CDN freshness. Block deployment if public-data rights or acceptance targets cannot be met.
- **Date / approver:** 2026-10-28 / user approved product/free-first constraint and documentation-only evaluation. Specific host selection/deployment approval still required.
- **Status:** architecture policy APPROVED; coherent documentation READY_FOR_REVIEW; no implementation.

## ADR-005 — Playable-only eligibility, provenance and advertisements

- **Context:** metadata APIs are not streaming providers; user wants automatic playable catalog with international categorization and no mandatory playlist/URL entry.
- **Options:** metadata-heavy discovery (not eligible as main watchable catalog); approved/resolvable sources joined to metadata (selected); unrestricted URL aggregation/scraping (rejected).
- **Decision:** main catalog/search/Home includes only source-eligible records; internal metadata and unavailable saved references remain distinct. Registry approval covers API/media/CDN/artwork origins, rights evidence, publication permission, territories, auth/DRM, ads, quota and expiry. Unknown providers/domains and untrusted alternatives are denied. No reusable secrets in TV or public catalogs; secret/token/entitlement-dependent providers wait for optional approved backend. No LORI-injected advertisements, pop-ups, ad-page redirects, embedded ad players or unapproved tracking; original provider ads are allowed and preserved. No universal premium/free/geo/DRM promises. Section 13 defines eligibility and per-source UNKNOWN versus native profile/device evidence.
- **Playback boundary:** production Samsung AVPlay; HTTPS HLS/MP4 target evidence is the existing Phase00 baseline, not blanket compatibility. Phase01.5 direct immersive/OK/Back contract stays authoritative. This policy supersedes the older automatic choice of HTML5 in production; HTML5 diagnostic evidence is preserved without code changes. Further native formats/DRM remain separate tests/approval.
- **Evidence:** user explicitly approved these product rules on 2026-10-28; existing R6 MP4/R8 HTTPS HLS acceptance recorded in HANDOFF.md. No new provider has passed rights/availability/Samsung validation in this checkpoint.
- **Risks:** territory unknown, rich-catalog expectations versus limited permitted sources, changing rights/ads, unavailable media after listing. Retain eligibility timestamps and clear failure/removal behavior; no HTTP-200-as-DEVICE-PASS.
- **Date / approver:** 2026-10-28 / user for policy, not named providers.
- **Status:** policy APPROVED; per-provider integrations PENDING; documentation READY_FOR_REVIEW.

## ADR-008 — Scheduled refresh, atomic snapshots and safe expiry

- **Context:** no manual playlist and no backend require bounded scheduled publication, safe TV caching, revocation/expiry and host-independent contracts.
- **Options:** generated catalog commits per refresh (rejected); complete static artifacts with immutable revisions and signed control (selected); dynamic authenticated API (optional later).
- **Decision:** build/validate/sign a bounded snapshot, deploy artifact without generated Git commits, verify remotely, activate only complete hash/schema/signature-valid revision. TV retains last-known-good and highest policy sequence/tombstones. Rollback publishes new policy sequence and never revives revoked/expired rights. CI secrets hold independent catalog signing keys; TV holds public trust keys; existing Tizen signing material unchanged. Section 13 owns six-hour publisher/15-minute TV polling, <=24-hour validity, <=30-minute online revocation target after successful publish, EPG/metadata cadence and budget defaults. These are acceptance targets, not proven host/device capabilities. Quota or scheduler failure stops publishing, never triggers automatic spending or indefinite playback from stale cache.
- **Migration:** stable normalized contracts, IDs and trust policy allow future host/backend behind existing interfaces; new origins/security/costs require approval. Paid services, authentication or token generation are not implicit fallbacks. Binary updates remain signed/manual-channel gated, distinct from catalog updates.
- **Evidence:** user free-first/update requirements; host/scheduler sources in section 13; no generated artifacts, workflow, signing key or account created.
- **Risks:** offline revocation cannot be immediate; scheduler/CDN delay, stale clocks, partial uploads and compromise. Fail closed at validity expiry, enforce tombstones during rollback and test invalid-clock/outage paths.
- **Date / approver:** 2026-10-28 / user for free-first/update requirements and documentation scope; parameter/hosting/native implementation acceptance pending.
- **Status:** design APPROVED for documentation checkpoint review; all runtime verification PENDING.


## ADR-007 — Local explicit remote/focus/navigation engine

- Context: approved vanilla TypeScript/esbuild M1 toolchain and preserved uncommitted M2 frame; prototype geometric navigation is not production authority.
- Options: retain temporary DOM-order adapter; add a library/framework; implement explicit local graph and scoped input/history.
- Decision: explicit graph with stable region/node IDs, remembered anchors, modal snapshots and bounded navigation stack. One event owner normalizes mandatory keys; optional Tizen registration remains off without demonstrated requirement. No added privilege or dependency. Old PC adapter is unreferenced, preserved source.
- Evidence:46 Node tests,22 XMLDSig security assertions,3×1000 stress actions and50 ownership cleanup cycles PASS;12 local browser cases, keyboard dialog/menu/exit safety and zero console errors PASS. Node constructor parameter properties were replaced by erasable typed fields for the existing Node24 test runner; no test loader introduced.
- Risks: actual optional keys, IME/OS lifecycle and system forced long-Return exit, repeat timing and overscan are device-specific. Native preference popup keyboard handling uses app-owned option dialogs for deterministic M3 behavior; no visual token redesign. Real route rendering and Player release integration remain later scope.
- Date:2026-10-30. Approver: user explicitly authorized M3 implementation in attached request; local implementation READY_FOR_REVIEW, user acceptance/physical-device release gate not yet complete. No other ADR renumbered or policy changed.


## M4 product-policy confirmation and ADR refinements — 2026-10-31

Dated refinement of004/005/008, not ADR renumbering. Earlier dated statuses remain historical. User approved GLOBAL, FREE-FIRST/PAID-IF-JUSTIFIED and BROAD; architecture documentation only. Detailed contracts: [ARCHITECTURE section15](ARCHITECTURE.md#15-m4-final-content-engine-specification--2026-10-31).

- ADR-004: static HTTPS/Actions+Pages initial candidate, Cloudflare alternative retained. No mandatory backend/home PC/paid subscription. Paid service recommendation requires measured material benefit and separate budget/service approval before purchase/provisioning. Host/endpoint/account validation PENDING; no automatic spending permission.
- ADR-005: international/BROAD taxonomy covers Live/sports channels/movies/series/seasons/episodes/EPG/categories/languages/artwork. Country/provider/item rights intersect; unknown required territory fails closed; worldwide grants need evidence; UI language/timezone cannot prove territory. Zero LORI ads/pop-ups/untrusted players; native provider ads preserved. Eight metadata/rights/technical/device/playback dimensions stay separate. No named provider approved.
- ADR-008: signed control/digests/sequence/tombstones/LKG/rollback/freshness retained. RSA-SHA256/ECDSA-P256 or other candidates require target evidence and approved exact-byte envelope/bootstrap/rotation/time policy; no scheme chosen. Mandatory/lazy shards and active versus total cache budgets remain open. Valid revocations persist independently of failed content refresh.
- ADR-007: M3 graph/scopes/history and accepted physical navigation preserved; no focus framework or route/player rewrite. Dated local-only evidence is superseded by accepted M3 records, not erased.
- Evidence: user M4 final decisions; existing project acceptance. New provider/hosting/crypto-runtime claims UNVERIFIED. Risks: limited permitted coverage, unknown territory, stale schedules, native redirect constraints, public exposure and reset/clock replay.
- Status: product policies APPROVED; detailed architecture READY_FOR_REVIEW; M4 IMPLEMENTATION NOT STARTED. Phase02 fixtures and03A/03/04/06/08 ownership unchanged.23 source paths need separate checkpoint before future development.


## ADR-004/008 refinement: online freshness authority — 2026-11-06

Dated refinement, not ADR renumbering. Earlier entries remain historical where this section narrows them.

- **Context:** Independent Technical Audit 01 finding N2. ADR-004 requires static hosting with no permanent backend, and CE-10 allowed LKG during a hosting outage. The [trusted state specification](CONTENT_ENGINE_TRUSTED_STATE_SPEC.md) finds that static artifacts alone cannot detect restoration of the whole TV database after a revocation. AutoStream depends on reliable revocation and freshness.
- **Options:** static-only with the rollback risk formally accepted; a minimal online authority (selected); an approved hardware-backed monotonic store with a trusted clock, which remains a possible replacement only after target evidence.
- **Decision:** the user allows a minimal online freshness authority as a narrow exception to ADR-004's no-backend policy. It answers a TV nonce with an authenticated statement binding namespace, trust epoch, current sequence and control digest, key-policy generation, UTC time, audience and short validity, and it retains its own monotonic policy state.
- **Boundary (approved by the user on 2026-11-06):** the static publisher remains the catalog delivery path. The authority does not stream, proxy or transcode media, serve the catalog, hold provider credentials, issue provider tokens, manage accounts or process profiles, watch history or personal data. Any wider role needs its own approval.
- **Cold-start and LKG rules (approved by the user on 2026-11-06, not implemented):** a cold start without a verified authority response stays locked and disables Play. During a running session, bounded LKG use is allowed only with known current policy, trusted elapsed time and unexpired leases. Unreachable authority never extends a lease.
- **Not approved:** host, account, signing algorithm, statement wire format, key custody, territory source, deployment or any spending. ADR-004 paid-if-justified rules and CE-01 still apply; a paid authority needs measured benefit, a free-alternative comparison, a monthly cap and separate approval. Free-plan viability for this signed, stateful endpoint is unverified.
- **Evidence:** user decision in chat on 2026-11-06, the trusted state specification and Audit 01. No service exists and nothing was tested on the TV.
- **Risks:** availability becomes a cold-start dependency for playback, an operating cost may appear, and the authority's signing key and state become high-value targets. TV TLS and network behavior are unverified. The production package currently has no `internet` privilege and `connect-src 'none'`, and its verifier enforces this; changing them needs a separate reviewed gate that does not weaken unrelated controls.
- **Date / approver:** 2026-11-06 / user for the online-authority direction, its boundary and the cold-start and LKG rules.
- **Status:** direction, authority boundary and cold-start/LKG rules APPROVED; implementation NOT STARTED. AutoStream prerequisites are unchanged.


## ADR-008 refinement: revocation with rejected content — 2026-11-07

Dated refinement, not ADR renumbering. It resolves the N13 policy conflict from Security Re-Audit 01C.

- **Context:** the uncommitted N7 remediation rejects a signed control before policy acceptance when its revision or shard carries an authenticated BOM. Other authenticated noncanonical content advances policy, and ADR-008 keeps valid revocations independent of failed content refresh.
- **Decision:** if a control is authentic, canonical, valid, unexpired and not a replay, its revocations apply. An authenticated BOM in a revision or shard rejects content activation only. The LKG catalog stays unchanged, and revoked sources leave the eligibility projection. An invalid or unauthenticated control changes no policy. Signature, digest, freshness, sequence and replay checks are not weakened.
- **Date / approver:** 2026-11-07 / user.
- **Status:** policy APPROVED; implemented, committed on the checkpoint branch. N14 and N15 remain open separately.


## Final-Spec-03 baseline and recorded user decisions — 2026-11-29

Dated refinement. It does not renumber ADRs. Earlier entries remain historical where this section narrows them, and none of their text is edited. The approved architectural baseline is [Final-Spec-03](final-spec-03/FINAL-ARCHITECTURE.md), copied byte-for-byte into `docs/final-spec-03/` with its `SHA256SUMS.txt`. Where Final-Spec-03 and ADR-004/005/007/008 disagree, this section states the resolution; anything not resolved here stays governed by the ADRs.

**Approver:** the user, in chat. DEC-01, DEC-04 and DEC-11 were approved on 2026-11-23. DEC-09, DEC-21, DEC-22, DEC-26, DEC-27, DEC-28, DEC-29, DEC-30, DEC-31 and DEC-32 were approved on 2026-11-29, and DEC-24 was retained blocked on the same date.

**Evidence:** Audit 02, Content-Ecosystem-01, Competitive-Deep-01 with Addendum 01, and Final-Spec-02/03, kept outside the repository at `C:\Users\Krris\LORI-TV-Investigations\` with SHA-256 inventories. No decision below is supported by a Samsung test yet; every HW-DEPENDENT value stays PROPOSED.

### DEC-01 — Automatic sequential fallback (refines ADR-005 and ARCHITECTURE §15)

- **Context:** the product goal is "press Play, LORI handles source selection". §15 required explicit Retry before advanced recovery, and UI_UX_SPEC P01-D10 kept "no automatic fallback" for the initial boundary.
- **Options:**
  - manual Retry only;
  - automatic fallback among already-eligible sources (selected);
  - unrestricted fallback (rejected).
- **Decision:** the resolver tries eligible, authorized sources of the same WorkKey one at a time. Before each attempt it rechecks eligibility. Before the next attempt the AVPlay session must be confirmed released (`NONE`), and never two sessions. Every substitution is announced ("Trying another source (k of N)"), so §15's "without silent playback substitution" still holds. "Same-item alternatives must be preapproved" is satisfied by current eligibility (Lane A) or by user approval of the source (Lane B). There is no authorization, geo, HTML5 or untrusted fallback, and no discovery during playback. Explicit Retry remains the terminal action after all attempts fail. This closes P01-D10 for the resolver; the numeric budget stays DEC-02 (PROPOSED, H6/H7).
- **Risks:** retry storms; slow native release (A3). Mitigated by the budgets and the `PLAYER_STUCK` stop.

### DEC-04 and DEC-26 — Device-local user-source lane (refines ADR-005, ARCHITECTURE §13/§15 and the 2026-11-06 cold-start rule)

- **Context:** ADR-005 keeps reusable secrets out of the TV, and providers with secret-bearing playback wait for an approved backend. The §13 PlaybackResolver row excludes secret-bearing descriptors. The 2026-11-06 rule locks Play on a cold start without an authority response.
- **Decision (DEC-04):** a separate, opt-in, device-local Lane B for the user's own Jellyfin, Xtream-compatible, M3U and user-added add-on sources. The rules:
  - Credentials are entered by the user and kept only in the device credential store (DEC-07, HW-DEPENDENT). They never reach the publisher, catalog, authority, logs, exports or IndexedDB.
  - Descriptors carry a credential handle. The secret is joined only at transport or open time and redacted everywhere.
  - ADR-005's secret rule continues to govern catalog providers and operator secrets.
  - Lane B items are never published or merged into the signed catalog; they join only by WorkKey.
  - The user attests rights. Origins are user-approved; plain HTTP is allowed only for private-range hosts after acknowledgement.
  - SSRF and redirect rules apply.
- **Decision (DEC-26, resolving the conflict explicitly):** the 2026-11-06 cold-start lock is **narrowed to catalog-lane (Lane A) Play**. Lane B Play does not depend on the availability of LORI's catalog host or freshness authority, because Lane B carries no catalog rights state. Security checks that still apply to Lane B, offline included:
  1. the Lane B gate (enabled source, approved origin, canonical URL, credential present, format, add-on stream filter);
  2. the last **verified** CatalogControl held in durable state, including the DEC-32 user-add-on kill switch, is enforced, and a newer verified control applies as soon as it arrives;
  3. **no cross-lane revival** — a Lane B candidate whose canonical URL or stable source ID matches a revoked or denied Lane A source is refused;
  4. user revocation (disable or remove) applies immediately.

  The ADR-008 freshness, lease and LKG rules for Lane A are unchanged.
- **Risks:** a user can add unauthorized sources. LORI's role is limited to a neutral player with no directory, promotion or circumvention.

### DEC-11 and DEC-27 — Optional next-episode autoplay (refines ARCHITECTURE §15 "no autoplay"; closes UI_UX_SPEC P01-D07)

- **Decision:** a per-profile setting, **Off by default**. When On, it applies only at the end of a completed series episode whose next episode exists and is eligible:
  - a 10 s countdown with Play now and Cancel (Cancel focused; Back cancels);
  - the next episode starts only through the resolver and the PIN gate;
  - at most 3 consecutive autoplays, then "Still watching?".

  Never for live TV, movies, trailers, Home or cold start (T02-01 unchanged). With the setting Off, explicit choices stay as P01-D07 required.

### DEC-09 — TMDB metadata

- **Decision:** TMDB is the metadata and identity source, used only on the publisher; the API key never ships to the TV. It is **subject to verification of TMDB's current terms and attribution requirements before any public or production use**; that verification is still open. Metadata never implies playability; metadata-only titles are labelled and never playable.

### DEC-22 — Official application handoff (Lane C)

- **Decision:** a secondary "Watch on <app>" action using licensed availability data, with `tizen.application.launchAppControl`. It never starts automatically. Undocumented Samsung operations need explicit approval. The required `application.launch` and `application.info` privileges are part of the DEC-24 gate.

### DEC-28 and DEC-32 — Stremio-compatible add-ons (refines ADR-005 "untrusted alternatives are denied")

- **Decision:**
  - **Lane A:** LORI's own static, signed add-ons (data transport; LORI's signed catalog stays the trust root).
  - **Lane B:** opt-in user add-ons. The user types an HTTPS manifest URL; there is no directory or recommendation.
  - **Data only:** no code execution of any kind.
  - **Stream filter:** HTTPS HLS/MP4 `url` streams on approved origins, plus `externalUrl` as a handoff offer. Rejected: `infoHash`, `nzbUrl`, archive URLs, `ytId` (pending DEC-31 approval of a specific player), `proxyHeaders`, `notWebReady`, Referer/User-Agent requirements.
  - **Bounds:** ≤ 2 MiB, ≤ 10 s, ≤ 4 concurrent requests.
  - Per-add-on disable and remove; the source name is shown on each stream.
- **DEC-32:** CatalogControl v2 carries `userAddonsAllowed`. When a verified control sets it to false, every user add-on is disabled, offline included (per DEC-26 item 2).
- User add-ons are a user-attested Lane B class outside catalog eligibility, so ADR-005's denial of untrusted alternatives continues to govern Lane A.

### DEC-29 and DEC-30 — Lane A admission

- **DEC-29 (approved in principle):** Internet Archive items are admitted only after per-item rights review. The redirect to `*.archive.org` mirrors needs:
  - HW-F2 evidence that AVPlay follows it;
  - a reviewed origin policy (pin the resolved mirrors at publish time, or a reviewed pattern);
  - redirect revalidation.
- **DEC-30 (approved):** a broadcaster live stream is admitted only when all of these hold:
  - it is served from the broadcaster's own or declared CDN;
  - the broadcaster's terms permit third-party app playback;
  - no header spoofing is needed;
  - territory is satisfied;
  - it has passed per-channel review.

### DEC-31 — Embedded players (refines ADR-005 "production AVPlay" and §15 "no untrusted players")

- **Decision:** third-party embed hosts are prohibited. An official, authorized, compatible embedded player (for example a provider's own embed for its own content) may be used only after its own registry approval, terms review and device validation. Each such player needs a separate dated approval; none is approved by this entry. AVPlay remains the production player for LORI-resolved streams.

### DEC-21 — Documentation synchronization

- **Decision:**
  - record these decisions;
  - update HANDOFF, PHASE_TRACKER and ROADMAP;
  - commit the reviewed H2 harness fix locally, without pushing.

### DEC-24 — Production network gate: RETAINED BLOCKED

- The production package keeps `connect-src 'none'`, `media-src 'none'` and no privileges.
- Opening the gate needs:
  - H1–H3 evidence and the DEC-05/DEC-18 decisions;
  - H6/H7;
  - the Lane B tests if Lane B is enabled;
  - AC-SEC, AC-LANE and AC-NET acceptance;
  - an independent security review;
  - a reviewed verifier change;
  - the user's approval of the exact manifest diff.

**DEC-24 experiment, 2026-12-09 (owner-approved, lab identity `LoriShk001.LORIShakaLab` 0.2.0 only):**
- Done and rolled back. Results: `experiments/shaka/evidence/2026-12-09-dec24/RESULTS.md`.
- No security blocker:
  - no request left the single approved origin;
  - a cross-origin child was refused before any request (N4);
  - a direct `fetch` outside the guard was blocked by the package CSP (N6);
  - runtime revocation works (N9);
  - recovery after a Wi-Fi loss works (N8b).
- The Tizen runtime did not apply CORS to the `<access>` origin (N2).
- Shaka played real HTTPS HLS, but retained +22 MB over 30 min (N7). It stays out of Dev until that is explained.
- Native AVPlay remains unbound by CSP and `<access>` (S1 H1); for AVPlay the in-app gate and media preflight are the controls.
- **Outcome:** option 1 is supported for the **Dev identity** (explicit origin list, AVPlay engine), subject to approval package 2. **Production stays BLOCKED** under the conditions above.

## ADR-006 — On-device parental PIN: convenience lock, reset by clearing app data (DEC-12) — 2026-12-03

**Status:** ACCEPTED (user decision, 2026-12-03).
**Decision:**
- The parental PIN is a local convenience lock, not a security boundary. It has 4 digits and is stored only on the TV as a per-device salted, iterated SHA-256 hash in the app's IndexedDB; the PIN itself is never stored. After 5 wrong attempts the PIN locks for 60 s, doubling up to 30 min, and the counter survives restarts.
- The PIN is required to leave a kids profile for a non-kids one, to remove a profile, and to change or clear the PIN.
- **Reset:** a forgotten PIN is reset only by clearing LORI's app data or reinstalling, which also removes profiles, progress and sources. The UI says so. There is no remote or online reset until a Manager exists (DEC-10/DEC-19).
- **Threat model:** stops a child switching profiles or changing settings on the remote. It does not resist anyone who can clear app data, use Developer Mode or another TV input. Kids profiles fail closed: only titles with an explicit kids-safe certification are shown, and kids profiles have no Live TV.

**Consequence:** DEC-12 is CLOSED for R1-b with this model. A stronger model (Manager-backed or account-backed) is a later decision.

## Dev-identity privileges — 2026-12-03

**Status:** ACCEPTED (user decision, 2026-12-03), **dev identity `LoriDv0001.LORITVDev` only**. Production stays privilege-free under DEC-24.
**Added:** `tv.inputdevice` (CH± keys), `application.launch` and `application.info` (official-app handoff and installed-app detection), `keymanager` (persistent Lane B credentials; S1 H9 showed KeyManager works).
**Not added:** `internet`. The network gate (DEC-09/DEC-24) is unchanged, so Lane B sources stay saved but are not fetched or played.
