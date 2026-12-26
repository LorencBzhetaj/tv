# LORI TV — Phase tracker

## B6a Jellyfin client, 2026-12-26 — DONE ON THE PC, READY_FOR_REVIEW

The Jellyfin client now negotiates direct or server-made playback, audio, text subtitles, sign-out on the server and automatic fallback. 837 of 837 tests pass against a **simulated** server; no real server and no TV was used. Details, limits and the home-network proposal (not applied): [B6A-JELLYFIN-2026-12-26](B6A-JELLYFIN-2026-12-26.md). **B6b is NOT STARTED**: it needs a real server chosen by the owner.

## Return to product development, 2026-12-26

Technical recovery is closed: STAB-5d6e59c is installed and SDB works. Development resumes in Package 3B, between B5 (done on the PC) and **B6, the first real provider**. Status matrix, remaining roadmap and first task: [PRODUCT-GAP-ANALYSIS-2026-12-26](PRODUCT-GAP-ANALYSIS-2026-12-26.md). The owner approved B6a the same day; see above.

**SDB decision (owner, 2026-12-26):** use only `C:\tizen-studio\tools\sdb.exe`, version 4.2.25. Do not use the extension copy, version 4.2.36: Smart App Control blocks it, and Windows protection stays on. `tools/tv-regression` scripts now use `LORI_SDB`, then Tizen Studio, and the extension copy only when nothing else exists.

Browser integration stays **BLOCKED**. HW-01 to HW-14 stay **UNVERIFIED** individually.

## STAB hardware-tested baseline — READY_FOR_REVIEW

Owner reports successful physical operation on Samsung UE50M70HAUXXH, Tizen 10.0. This supersedes the earlier awaiting-feedback note. SDK launch confirmed. Individual HW-01–14 observations including 30-minute stability still need explicit evidence. Browser integration remains BLOCKED. P0-01 resolved with LORITVDev.wgt. Standardize future WGT transfer names on the application suffix without spaces, preserving signed bytes and IDs. See [release hash, hardware matrix and Model A Hybrid gap analysis](STAB-HARDWARE-HYBRID.md).

## STAB recovery — INSTALLED_AWAITING_MANUAL_VALIDATION

Samsung UE50M70HAUXXH Tizen 10.0. install-permit exit 0. Installing with spaces failed even after permit and after clean removal. Short package ID removal failed. Full LoriDv0001.LORITVDev removal succeeded, absence confirmed. SDK getTVInstallCmd formats the remote path without quotes. Using a byte-identical copy named LORITVDev.wgt resolved P0-01. Platform reported install completed, exit 0, 27.426 s SDK, 31.308 s wall. Before/after LORI registrations identical including all three pilots. STAB-5d6e59c package 0.1.0, no live version readback. Launch exit 0, PID 14805, 5.886 s CLI wall, not render latency. HW-01 visual confirmation pending. HW-02 to HW-14 NOT_EXECUTED. Evidence under %USERPROFILE%/lori-evidence/STAB-permit-1798072441272. No rollback or resigning.

## STAB-5d6e59c physical attempt 2026-12-24 — DEPLOYMENT_FAILED / READY_FOR_REVIEW

Owner authorized normal Dev replacement and potential Dev-only data loss, superseding the prior data-risk hold. Preflight PASS. Samsung UE50M70HAUXXH Tizen 10.0 online, approved WGT SHA-256 0f3cf6aa39b0e50317cd7b69f8d26f68f03541ab3a17eab664e98ccbf5288ec7, LoriDv0001.LORITVDev 0.1.0, seven rollback files present. One tizen.bat install -s 192.168.0.5:26101 -n "LORI TV Dev.wgt" -- <permanent release directory> attempt. Transfer PASS. Installation FAIL (P0), exit 1, SDK 8.628 s, wall 12.780 s. "Failed to install Tizen application." Platform log blank, log_enable disabled, local cli.log only records InstallCLI invocation. No evidence identifying the specific cause. Revocation remains unverified.

Before/after applist identical for Dev, AVPlay 09B, AVPlay Test and HLS 10A. Production ID not visible in either inventory. Installed version, data and build UNAVAILABLE. No manual uninstall, retry, rollback or launch. HW-01 through HW-14 NOT_EXECUTED. All runtime metrics UNAVAILABLE. Browser integration remains BLOCKED. No confirmed P1-P3 findings. Evidence outside Git under %USERPROFILE%/lori-evidence/STAB-1798071189297. Next obtain installer diagnostics or version evidence before any retry. For rollback identify the prior build first, recheck its matching rollback hash and obtain separate approval. No guaranteed data restoration.

## STAB physical preflight — READY_FOR_REVIEW, installation BLOCKED

Existing SDB session, no reconnect. Host 192.168.0.15, TV 192.168.0.5:26101, UE50M70HAUXXH online (device). SDB capability reported TV profile, platform and platform build 10.0, armv7/32, secure protocol enabled, appcmd_support disabled. Firmware revision not independently read. Actual SDB is under %USERPROFILE%\.tizen-extension-platform\server\sdktools\data\tools. Private shell 0 getduid result matched TestDevice and the distributor SAN URN:tizen:deviceid in signature1.xml exactly. Same pinned leaf as local profile. No identifiers retained. Revocation remains UNVERIFIED.

shell 0 applist returned LORI TV Dev / LoriDv0001.LORITVDev without a version. Incoming WGT 0.1.0 SHA-256 0f3cf6aa39b0e50317cd7b69f8d26f68f03541ab3a17eab664e98ccbf5288ec7. Rollback 7/7 hashes match, no user-data restore guarantee. Samsung https://developer.samsung.com/smarttv/develop/faq/data-and-file-handling.html documents removal and local Web storage loss for Studio test updates. No verified non-removing SDK update or full backup. Do not install over existing Dev. No uninstall, launch, settings change or package write.

After separate approval on a safe target verify launch/Home, UI, remote focus and Back, authorized AVPlay pause/resume/replay, profile isolation and parental restrictions, persistence after reopen and repeated playback/navigation stability. No STAB hardware acceptance claimed.

## STAB local signing — READY_FOR_REVIEW, TV deployment blocked

On baseline 2427fd93 the isolated STAB-5d6e59c copy was signed once with Windows tizen.bat package -t wgt -s LORI_TV_Development (exit 0, no SDB). Earlier unsigned status refers to the preserved stage. Frozen B4 and STAB each matched 1262/1262, rollback 7/7. Artifact outside Git at %TEMP%\lori-stab-cu2t1ew7rfh\out\LORI TV Dev.wgt, SHA-256 0f3cf6aa39b0e50317cd7b69f8d26f68f03541ab3a17eab664e98ccbf5288ec7. LoriDv0001.LORITVDev 0.1.0, config and all runtime bytes unchanged.

Independent offline Temurin 21 check in sibling verify/Check.java verified ZIP CRC, both pinned in-period leaves, RSA-SHA512 signatures over exclusive canonical SignedInfo, SHA512 file references and C14N11 #prop. Author 1263/1263 and distributor 1264/1264 prove both signing key matches. No CA trust or revocation inference. Windows distributor PartialChain is optional. No AIA or CRL distribution points found. Current revocation and DUID evidence remain unavailable.

Keep Smart App Control enabled. Second trusted Windows PC with official SDK needs no private keys. Run sdb version and sdb devices, verify the current TV endpoint before any separately approved connection, confirm model, DUID privately and list registrations. No update over existing Dev with data at risk. IndexedDB per-key storage and separate credential handles provide no verified full export/restore. WGT rollback cannot recover user data. No TV action or push.

Final Docker Node 24.22.2 regression passed strict TS and static TV/Dev/Home builds. 812/812 outside browser (TV 724 including signing separation, catalog API 15, publisher 14, Manager 26, relay 18, Samsung H 15, exit 0). Historical Java fixture assertions 22/22 nested. Browser integration 0/2 exit 1 NO_BROWSER, no nested acceptance. Host Chrome outside approved isolation. Log %TEMP%/lori-98f8-79c031fe/bf60e14729ad4656baa151da236ee0a8.log.

Latest [B4 isolated benchmark and B6 continuation](B4-BENCHMARK-LOCAL.md) through 0f60ad2 — READY_FOR_REVIEW locally. Full suite 755/755 plus one additional rotation test in 35/35 targeted. Samsung signing and hardware blocked, real Jellyfin pending image approval. B7 local handoff hardening and B8 unsent draft only.

Previous record. Latest [B6 protocol evidence](B6-LOCAL-PROTOCOL.md) through 45fbe4e — local READY_FOR_REVIEW, 748/748 PC. B4 BLOCKED by SDB application control, independent trust, device authorization and data-safe update gates. Preserve outFinal/dev. No TV or external provider activation.

Previous record. Latest [B4 trust recovery](B4-TRUST-RECOVERY.md) from 9eb2186 — BLOCKED before signing. 739/739 PC tests passed through 3e4b66c. [B6 local preparation](B6-INTEGRATION-GATES.md) READY_FOR_REVIEW. New build is validation-only. Preserve original outFinal/dev. Obtain authoritative Samsung distributor-chain evidence and data recovery guarantees. No device access. B7 and B8 remain deferred.

Prior [B4 hardware attempt](B4-HARDWARE-STATUS.md) from ba5bf94 — BLOCKED before signing. Samsung distributor root unverified (PartialChain). No WGT or device changes. Resolve chain trust and data preservation before installation. Earlier readiness notes below are historical.

B5 local checkpoint accepted. [B4 preparation](B4-INTEGRATED-ACCEPTANCE.md) READY_FOR_REVIEW, 731/731 Linux tests and integrated catalog check passed. Unsigned Dev only. Physical Samsung acceptance pending approval. [B6 design](B6-INTEGRATION-GATES.md) READY_FOR_REVIEW. Trusted authority, legacy migration, service access and production activation remain open.

## M8 trust, DEC-24 prerequisites, E6 Apps, Remote probe — 2026-12-03

- M8: catalog verifier and cache done (ECDSA P-256). Waiting for DEC-10 key and DEC-19 host.
- DEC-24 media preflight done; the gate stays closed.
- E6: Apps screen verified on the TV.
- Remote: TV-side channel PASS; LAN admission BLOCKED, pending a user check.
- See [APPROVALS-2026-12-03](APPROVALS-2026-12-03.md).

## M4–M7 integration — 2026-12-03

- M4 Live/Guide/zapping/health (synthetic fixture, verified on the TV), M5 Source Manager (network-gated), M6 handoff UI, and M7 quality and profiles are integrated in the dev identity.
- Production keeps all of these disabled.
- ADR-006 PIN accepted and integrated; dev privileges (tv.inputdevice, application.launch/info, keymanager) approved and verified on the TV (build 586fc95a); the user confirmed the physical CH±/play-pause keys.
- Open: DEC-30, DEC-09/24.
- E1–E8 not started. See [HANDOFF](HANDOFF.md).

## P2 dev-device gate — 2026-12-03

**P2 EXECUTED (user-authorized).**
- LORI TV Dev was installed and tested on the UE50M70HAUXXH: browse, search, playback, audio and subtitles, resume, Back release, 30 cycles, and a 1 h soak, all PASS.
- Four TV defects were found and fixed.
- The `tz.exe` Smart App Control blocker is resolved: the official Tizen Studio 6.1 CLI signs with the existing profile, and no security setting was changed.
- **Final-build regression PASS** on build 1b7fcc52 (30/30 cycles).
- The M7 quality setting is verified on the TV (build 03d79851).
- Physical-remote checks A–E PASS (user-reported, build 03d79851). **P2 COMPLETE.**
- See [HANDOFF](HANDOFF.md). DEC-24 remains BLOCKED.

## S1 hardware gate — 2026-12-03

**S1 EXECUTED on the UE50M70HAUXXH (Tizen 10.0) with user approval.**
- All planned rows were recorded, except L1-2..4, which were skipped because the apps are not installed, and L1-5, which stays disabled.
- Harness defects in H8 and H11 were re-run with the corrected API.
- Results and decisions: [experiments/samsung-h/README.md](../experiments/samsung-h/README.md). Evidence: `experiments/samsung-h/evidence/2026-12-03/`.
- **Security finding:** AVPlay ignores CSP, `<access>` and runtime narrowing. The media origin is controlled in-app only, and a play-time `mediaOriginApproved` check was added. Nothing was widened.
- IndexedDB is durable across a power cycle; WidgetData is the credential store.
- The integrated app is still not installed (P2 needs approval). DEC-24 remains BLOCKED.

## Integrated app gate — 2026-12-03

**M0–M3 host scope COMPLETE locally (not pushed). Nothing is physically verified.**
- The integrated app is done:
  - the screens, the bundled catalog trust, the resolver, the session controller, progress and the player overlay run in the app frame;
  - two identities: production (network-locked, no player, no privileges) and LORI TV Dev (`filesystem.read`, `connect-src 'none'`, `media-src 'self'`).
- Host evidence: 273/273 Node tests including `uri-security`, `tsc` exit 0, production and dev stages verify PASS. The browser walkthrough PASSED (not TV evidence).
- Content: only the packaged test clip plays. The LORI Archive titles are rights-pending and metadata-only, and no commercial content is available.
- **Blocked on the user:**
  - S1 Steps A–D;
  - per-item rights approval;
  - P2 sign and install of LORI TV Dev.
- DEC-24 remains BLOCKED.

## S0 records gate — 2026-11-29

**S0 COMPLETE locally (not pushed). S1 PREPARED, NOT EXECUTED.**
- Final-Spec-03 is adopted as the baseline (`docs/final-spec-03/`).
- The user decisions are recorded in the [2026-11-29 ADR refinement](ARCHITECTURE_DECISIONS.md#final-spec-03-baseline-and-recorded-user-decisions--2026-11-29).
- The reviewed H2 harness fix (D1–D3) is committed.
- Host evidence: 216/216 Node tests, `tsc` exit 0, H2 harness 8/8, Java security assertions 22/22.
- No physical Samsung test has run on any `dev-*`, Content Engine or experiment code.
- DEC-24 (production network gate) remains BLOCKED.

S1 needs explicit approval for signing the development stages, the LAN lab server and firewall rule, and installing test apps. Details are in [HANDOFF](HANDOFF.md).

## Technical audit 01 gate — 2026-11-06

**READY_FOR_REVIEW; no phase completed or started.** Audit verdict: NO-GO for Phase 10 AutoStream implementation, design work only. On local unpushed commit `c33b3132492f8dc7c10ddda2fb4bea2a7bab1074`, Node 24.11.1 on the Windows host passed 193/193 tests with 0 skipped, including 22/22 Java security assertions, and `tsc --noEmit` exited 0. This was not the isolated sandbox earlier records require; the user decides whether it satisfies that gate. All player and provider results are mock or fixture evidence, and no physical Samsung test has run on this code. Development playback modules exist, but no document records Phases 09A–09C or their authorization. Open findings and next steps are in [HANDOFF](HANDOFF.md#current-handoff--technical-audit-01-checkpoint-2026-11-06). The online freshness authority direction, boundary and cold-start/LKG rules are approved and unimplemented.

## Master roadmap review gate — 2026-11-05

**READY_FOR_REVIEW (documentation only).** The [master delivery sequence](ROADMAP.md#master-delivery-sequence--2026-11-05) adds AutoStream, unified Movies and Series, LORI Home and safe Samsung optimization while retaining canonical phase ownership and acceptance criteria. Implementations 01–05 have scoped fixture evidence (strict typecheck and 132/132 tests). Implementation 06 is a design specification and 07 is a prepared probe. 07B packaged the probe. 07C passed ZIP/CRC, both RSA-SHA512 signatures and 7/7 author plus 8/8 distributor digests in isolation. Samsung chain trust, applicable revocation status and target DUID remain open. The next separate gate is 07D. The existing phase table and dated records below preserve their original scope and historical evidence.

**Historical, as of 2026-11-01: Phase03A final targeted revocation-evidence correction source READY_FOR_INDEPENDENT_REVIEW; execution acceptance BLOCKED pending approved sandbox. Thirteen new cases;145 intended Node cases /93 core cases, NOT EXECUTED for current source. Original22 Java assertions protected. All24 entry dirty paths retained; no staging/commit/push. Phase03 Live TV and Phase04 VOD NOT STARTED. Older evidence is historical.**

| Phase | Status | Evidence | Approved by user? |
|---|---|---|---|
| 00 Compatibility | COMPLETED (accepted playback/navigation scope) | R6 MP4 and controls PASS; R8 HTTPS HLS >30s + Stop PASS; remote PASS. Deferred gates listed below | Physical results and checkpoint commit/push approved; checkpoint published |
| 01 UI/UX specification | COMPLETED (accepted scope) | Approved checkpoint f174f9ec1c406aea834f18352bf23b160c782d92; later deferred layouts preserved | Yes; not Phase02 execution approval |
| 01.5 Interactive design preview | COMPLETED (accepted/published) | Checkpoint 170540900012a0bf67a1aa5e1a7d1c4dad125d46; Full View/direct immersive OK/Back restoration; simulated only | Yes; no production/native evidence inferred |
| 02 Tizen shell | M1/M2 accepted; M3 COMPLETED; M4 architecture READY_FOR_REVIEW; M4–M6 implementation NOT STARTED | M3 evidence preserved; M4 contracts/security/cost specification only | Product policy/documentation approved; source checkpoint and implementation need separate approval |
| 03 Live TV/EPG | PENDING | None | No |
| 03A Content Engine foundation (within 03) | Source READY_FOR_REVIEW; not accepted | Fixture foundation only. Host run of 193/193 tests and 22/22 Java assertions on 2026-11-06; audit findings open; production trust, persistence, hosting and providers absent | Targeted correction approved; online freshness direction approved; no hosting/provider/TV approval |
| 04 Movies/Series/Search | PENDING | None | No |
| 05 Profiles | PENDING | None | No |
| 06 Sports/Player | PENDING | None | No |
| 07 Remote | PENDING | None | No |
| 08 Manager | PENDING (full admin when needed) | Minimal publisher planned in 03A; full Manager deferred from initial MVP | No implementation approval |
| 09 Release | PENDING | None | No |

Statuses: PENDING → IN_PROGRESS → BLOCKED / READY_FOR_REVIEW → COMPLETED. Never set COMPLETED without command output or physical-device evidence and explicit user acceptance.

## Current M3 acceptance gate — 2026-10-31

User confirms D-pad,OK/Enter,Back/Return,Menu,Full/Standard,EN/SQ,language persistence,modal trapping,focus/scroll restoration and Samsung Home return PASS. ACCEPTANCE_TESTS records each separately. Signed M3 build/package verification and installation PASS; corrected package-ID launch exit0 PID357. Diagnostic full-ID uninstall exit0; installed list confirms only production remains among LORI apps. M3 signed WGT: apps/tv/Build/package/Debug/package.wgt; SHA-256 033d277b734293e483dc6d53b3b8f9faa7bf463503e7f083ebd6aa7576731e4d. M1 rollback: apps/tv/Build/m1-reference/package.wgt; SHA-256 8382afd1b3266330ee6fbe45723fea574e71dc5600a521075abe78d18f63b2ee. Both hashes rechecked unchanged for this documentation closure. Build/package artifacts remain ignored and must not be committed. M1 restores the original boot baseline, not M2/M3 functionality.

Physical repeated/held-key timing, Cancel-first exit and deliberate Exit/relaunch remain PENDING, as do optional keys, soak and quantified overscan/readability. M3 accepted in confirmed scope, not universal capability certification. M4 review requires separate authorization; M4–M6 NOT STARTED. This documentation checkpoint is prepared, not committed or pushed.

## Historical M3 local review gate — 2026-10-30

Preflight16 M2 source hashes matched; originals preserved before extension. Four required modules and three test files added; M2 frame/preferences/tokens retained. All46 tests (18 previous+28 M3),22 XMLDSig assertions,3×1000 deterministic stress actions,50 input-owner cleanup cycles,strict typecheck/static build/SDK schema+inventory PASS.12 browser mode/locale/viewport cases PASS,0 console warnings/errors; root Back Cancel/rapid protection and preference dialog restoration checked. No optional-key request or tv.inputdevice privilege, no new signing/package/deploy. M1 rollback hash unchanged. M3 READY_FOR_REVIEW, physical T02-M3-12 PENDING; M4–M6 NOT STARTED, Content Engine NOT IMPLEMENTED. No commit/push.

## Historical M2 closure / M3 planning gate — 2026-10-29

User visual approval accepted. Final18 Node tests and22 Java security assertions PASS; strict typecheck, unchanged-runtime rebuild, SDK XML/schema/stage inventory PASS. Footer/main share a boundary without overlap:12 browser cases (2 modes×2 locales×3 viewports), focus outline clearance minimum28.17px,6 Menu/Escape restores PASS;0 console errors/warnings. No application correction needed. EN/SQ and view reload persistence plus storage fallback PASS. M2 COMPLETED for approved local scope; physical TV PENDING. M1 WGT hash preserved; no signed M2 package/deploy. Detailed proposed M3 input/focus/history plan and file scope in HANDOFF; no M3 source created. M3–M6 NOT STARTED, Content Engine NOT IMPLEMENTED. Current task documentation only; no commit/push.

## Historical M2 frame/design/localization gate — 2026-10-29

Home-only responsive frame, approved tokens/branding, Full default/Standard preference, modal Menu, complete EN/SQ resources and guarded local preferences implemented. Temporary PC DOM-order keyboard behavior isolated; final remote focus is M3. T02-M2-01..10 local evidence recorded in ACCEPTANCE_TESTS; 18 tests including existing22 Java security assertions, strict typecheck/static build, runtime inventory and SDK schema PASS. Browser view/language persistence, overlay input/restore and viewport checks PASS; user visual acceptance PENDING. M2 unsigned staging only; preserved M1 signed fixture hash unchanged. No TV/AVPlay/routes/catalog, no dependency installation, no commit/push. M2 READY_FOR_REVIEW, M3–M6 NOT STARTED, Content Engine NOT IMPLEMENTED.

## Historical M1 accepted checkpoint gate — 2026-10-29

User explicitly approved M1 Git checkpoint. Final typecheck/static build, all 8 tests/22 security assertions, runtime reproducibility, SDK schema/config/inventory, both cryptographic signatures/all 13 reference digests and certificate continuity/dates PASS. Original WGT hash unchanged; no resigning or TV work. M1 PASS / COMPLETED (identity/toolchain only); checkpoint commit/push authorized. No full PKI chain/revocation claim. Manifest and privacy/scope checks required before staging; exact outcome returned in final report. M2–M6 NOT STARTED; Content Engine NOT IMPLEMENTED.

## Historical M1 final gate — 2026-10-29

M1 technical verification PASS / READY_FOR_REVIEW. Strict URI resolver accepts only exact allowlisted relative paths and SDK encoded slash; signed XML unchanged. Both author/distributor cryptographic signatures, all 13 reference digests, certificate continuity and dates, identity/config/schema/content/CRC checks PASS using existing Java 8 XMLDSig. No full chain trust/revocation claim. Typecheck and 8 Node tests PASS (original 7 plus 22 Java adversarial assertions). Original WGT hash unchanged: 8382afd1b3266330ee6fbe45723fea574e71dc5600a521075abe78d18f63b2ee. No rebuild/resign/TV/commit/push. User acceptance pending; M2–M6 NOT STARTED; Content Engine NOT IMPLEMENTED. Earlier blocker records below are historical.

## Historical M1 gate — 2026-10-29

Algorithm/staging resolution: Java compile, strict typecheck, seven tests, runtime hashes, package content/config/path/privacy and SDK schema PASS. RSA-SHA512 and SHA512 are explicitly allowlisted alongside SHA256; no SHA1 or arbitrary algorithms. Crypto run stops at encoded Reference URI assets%2Ficon.png versus assets/icon.png. No URI policy change or retry; both cryptographic signatures/reference digests UNVERIFIED. Author certificate continuity/dates PASS, distributor UNVERIFIED; no chain/revocation claim. WGT unchanged; M1 BLOCKED pending narrow URI resolution review. See latest HANDOFF. M2–M6 NOT STARTED; Content Engine NOT IMPLEMENTED.

## Historical documentation gate — 2026-10-28

2026-10-29 M1 follow-up: approved named RSA-SHA256 URI substitution compiled successfully under Java 8. Existing WGT hash unchanged (`8382afd1b3266330ee6fbe45723fea574e71dc5600a521075abe78d18f63b2ee`); content/config/schema checks PASS. Both packaged signatures declare RSA-SHA512; strict RSA-SHA256 gate stops verification before cryptographic validation. Author certificate continuity/date check passed; distributor continuity and both cryptographic signatures/reference digests UNVERIFIED; no full PKI claim. Typecheck PASS, tests 6 PASS / 1 inventory FAIL because packaging added SDK output directories to staging. Five runtime build hashes unchanged. No rebuild/resign/TV action or retry. M1 remains BLOCKED; see HANDOFF. This supersedes the older compilation blocker below.

Current execution update: FREE-FIRST architecture checkpoint is approved at baseline `2e98a3c450bddc0c1ae490f4c5c3fdc657debe4f`. User authorized Phase02 M1 identity/toolchain only. Package/application `O12p0Tvvrb` / `O12p0Tvvrb.LORITVProduction` allocated by installed SDK, target 10.0; strict TypeScript 7.0.2 + esbuild 0.28.2 boot, no runtime dependencies, privileges, external origins or media. Local typecheck/build, seven tests and secure SDK schema validation passed. One `tz pack-chain` build exited 0 with existing development profile. WGT SHA-256 `8382afd1b3266330ee6fbe45723fea574e71dc5600a521075abe78d18f63b2ee`; content/configuration checks passed. Cryptographic verification BLOCKED: SDK Java 8 cannot compile `SignatureMethod.RSA_SHA256`; signatures/digests/certificate continuity/CRC validation remain unverified. No retry, rebuild or TV contact. See current HANDOFF evidence; historical documentation-only authorization below is superseded by this M1 approval. M1 awaits blocker review, M2–M6 NOT STARTED, Content Engine NOT IMPLEMENTED; no commit/push.

User Final Content Engine Architecture Decisions (FREE-FIRST) approved policy/documentation changes only. ADR-004/005/008, ARCHITECTURE.md section 13, roadmap 03A boundary and CE-01..16 acceptance targets are documented, not implemented. Product decisions: playable-only automatic catalog without mandatory playlist entry; global categorization subject to rights/territory; provider ads allowed/preserved, no LORI ads; production AVPlay with approved immersive OK/Back semantics. Free-first hosting recommendation is conditional Actions/Pages versus Cloudflare Pages; no account, workflow, host, signing key or paid backend created. Named providers and actual target region are unresolved.

Gate status READY_FOR_REVIEW for documentation. Phase00/01/01.5 accepted checkpoints stay closed; no playback/preview modifications or repeated device tests. Existing phase-session records below retain original historical statuses; current accepted-state summary above supersedes stale pending checkpoint wording. Git staging/commit/push and Phase02/03A implementation require separate approval.

## Gate report template
- Phase / git branch / commit
- Implemented vs deferred
- Files changed
- Automated tests: commands, counts, failures
- Real TV/phone tests: model, firmware, logs, observed result
- Security/content rights checks
- Open risks and blockers
- Reviewer notes
- User approval and next phase prerequisites

## Phase 07B — LORI Cast
Status: **NOT STARTED**. Dependencies: Phase 00 transport/codec proof, Phase 07 pairing. Required evidence: iOS/Android + Samsung casting tests, privacy/non-mirroring check, auth/revocation tests, unsupported media behavior, mockup approval. No completion claims without device evidence.


## v3.3 Phase 07B External Media (planning only)
- Gallery casting: PENDING — no implementation/device test.
- Local file casting: PENDING — no implementation/device test.
- Direct video URL casting: PENDING — no implementation/device test.
- Security and cleanup test evidence: PENDING.
- External-media dedicated mockups: PENDING.


## v3.4 enhancements — planning only
- Sleep Timer: PLANNED; design and Samsung test PENDING.
- Channel Zapping: PLANNED; remote key verification PENDING.
- Stream Health: PLANNED; implementation and live stream tests PENDING.
- Mini Player/PiP: FEASIBILITY GATE; real-device AVPlay behavior UNVERIFIED.
- Four dedicated enhancement mockups: PENDING.
- No implementation or test is complete.


## v3.5 Multi-agent readiness
- Codex instructions (`AGENTS.md`): PREPARED; not executed.
- Claude instructions (`CLAUDE.md`): UPDATED; not executed.
- Handoff protocol (`docs/HANDOFF.md`, `docs/MULTI_AGENT_WORKFLOW.md`): PREPARED; no repository/device evidence yet.
- Canonical remote: https://github.com/LorencBzhetaj/tv.git; read-only remote query and fetch succeeded on 2026-10-26 with no refs.
- All implementation phases remain PENDING until explicitly approved.

## 2026-10-26 preparation gate
Status: READY_FOR_REVIEW (documentation/Git only; not Phase 00 execution). User confirmed Samsung UE50M70HAUXXH, 50-inch Mini LED, software T-X22UDHDEUC-0100-1, displayed version 213.2, and TV/Windows PC on same LAN. These are user-reported observations; actual Tizen/API version remains UNVERIFIED. T00-01 PARTIAL; T00-02/03/04 NOT RUN. No SDK install, TV modification, signing, diagnostic code or device test occurred.

Corrected ADR numbering, Cast requirement language, mockup inventory, phase transitions and manifest. Local repository main/origin prepared; no commits or pushes. See PHASE_00_COMPATIBILITY_PLAN.md and DOCUMENTATION_REVIEW_2026-10-26.md. Next gate requires separate approval for tooling/device operations and diagnostic implementation.

## 2026-10-26 — Step A environment inspection
- User approved Samsung Developer Environment Setup only; interactive user-performed TV changes, no automatic changes. Software installation requires asking first. No certificates, diagnostic application or Phase 01 work authorized.
- Baseline f817880965423b17039fd75a59b5423b53a0d6c6 on main, tracking origin/main; working tree clean before this documentation update.
- Verified PC: Windows 11 Home 64-bit, OS 10.0.26200; approximately 377.9 GiB free on C at inspection.
- No tizen/sdb/java commands on PATH; no matching SDK/JDK uninstall entries, Tizen/Java environment variables, or Samsung/Tizen installation in inspected default/top-level locations. Custom/portable installations elsewhere are not ruled out.
- Active Wi-Fi LAN IPv4/default route identified. Addresses retained in chat only, not committed documentation. Cloudflare WARP and virtual adapters present; no routing/VPN/firewall settings changed. TV IPv4 not supplied.
- Developer Mode NOT VERIFIED; no SDK connection attempted. Actual Tizen/API/web-engine/player capabilities UNVERIFIED. T00-01 PARTIAL; T00-02/03/04 NOT RUN.
- Waiting for user to open Samsung Home > Apps and describe available App Settings/gear UI. Stop at this interaction boundary. Installation/component procedure and capability verification boundary updated in PHASE_00_COMPATIBILITY_PLAN.md.

## 2026-10-26 — Remote compatibility diagnostic attempt
- Existing four-file documentation/manifest diff inspected before editing; prior setup sections retained. No staging/reset/commit/push.
- Discovery independently confirmed SDB 4.2.36, connected Samsung model, platform_version 10.0, cpu_arch armv7 and profile tv. User reports original diagnostic successfully displayed.
- Extended existing LORITVDiagnostic source only: preserved baseline identity/text, nine-tile focus grid, six-key observations (not PASS), Enter activation, Back/Cancel/explicit Exit, 24-entry log, visibility/window/pageshow focus restoration. Config XML, application ID, build YAML and signing selection unchanged.
- One local Node VM/DOM simulation validation PASS: syntax, six-key observations, direction targets, Enter/repeat suppression, safe Cancel/Back, visibility/window focus restoration, 24-entry bound, explicit exit only, baseline/config preservation. This is not a browser-rendering or physical-TV PASS.
- One build invocation: tz build -w PROJECT (exact local path in chat). Exit code 0, no stdout/stderr; existing .wgt unchanged with SHA-256 edf1355e4281e17777329aa084f06dd3e0b34c833227b2fd069e85ad48f3bc5d. Packaged HTML/JS/CSS do not match updated sources. Artifact gate FAIL. Installation/launch NOT ATTEMPTED. No retry.
- Likely workflow mismatch: installed VS Code extension Build Project implementation calls tz pack-chain --proj-dir=PROJECT, not standalone tz build. Proposed correction needs approval: use the same extension build pipeline once, verify WGT source/hash/signatures, then one install/run cycle. No certificate regeneration.
- Original source/config/YAML and signed WGT backed up under ignored private/phase00-remote-before. Local workspace, generated output and deployment caches now ignored.
- All physical key, focus, Back and lifecycle checks remain PENDING until user tests the updated package after a successful approved build/install. Phase 00 not complete.

## 2026-10-26 — R1 acceptance and R2 icon preparation
- R1 corrected pack-chain attempt succeeded: package e2d4152734a4cdba6e3746161c9e9b915df78361bb6427a4599912c74f656c00; signatures/reference digests verified, install and launch returned 0, PID 5911. Earlier build-blocked notes remain historical.
- User explicitly confirms Arrow navigation, Enter/OK, Back/Cancel, Exit/relaunch and focus navigation PASS on UE50M70HAUXXH / Tizen 10.0. These are user-reported physical results, not simulated evidence. Detailed lifecycle/event-log imagery was not supplied; icon references are not remote-test evidence.
- R2 icon: installed project/template both use 117x117 RGBA PNG. Generated one approved-reference-based mark with built-in imagegen; exported packaged icon.png (117), branding PNGs (512/1024). No captions, wordmark, mockup UI or extra text. config.xml retains icon.png and explicitly declares 117x117 dimensions.
- R1 index.html, main.js, css/style.css and build YAML unchanged byte-for-byte against private R2 backup. App/package identity and existing LORI_TV_Development signing retained.
- One tz pack-chain --proj-dir=PROJECT build returned 0. New WGT SHA-256 9b6111ed07c915c0b5f0364441b48933890a1fc83b4a8a146eac4504a1f0f737. Packaged icon and R1 sources match; config matches after SDK whitespace normalization; identity correct. Both signatures and all 10/11 reference digests verify; certs match R1.
- R2 NOT INSTALLED/LAUNCHED: verified SDK installer previously explicitly uninstalls before reinstalling; no supported no-uninstall flag found in installed help. User forbids uninstall without approval. No alternate mutating command, workaround or retry attempted. Existing TV app remains R1.
- R3 audio/video plan is report-only; no media downloaded or playback code, network permissions, dependencies or TV settings changed. No staging/commit/push.

## 2026-10-26 — R2 physical acceptance and R3 audio preparation
- R2 replacement cycle previously completed once: uninstall/install exit 0, launch exit 0, PID 7168. User now explicitly confirms custom launcher icon, Samsung Apps launch and preserved R1 remote functionality PASS. No cache workaround used.
- R3 scope: isolated audio.html screen reached through Tile 9 (Audio R3); original R1 main.js/CSS untouched, same nine-tile navigation, original icon and config unchanged. Return/Back stops audio and opens R1 at its normal Tile 5 focus. Build YAML adds only required asset paths, preserving profile/API/signing.
- Fixture: Wikimedia Media-440Hz.ogg, PD-self/public-domain dedication by original uploader Bre Dun. Downloaded original SHA-1 matches source page. Existing FFmpeg converted repeats to 11.994195 s mono MP3, 44.1 kHz/96 kbit/s, 144867 bytes, SHA-256 10c05e551d19fbe9242182f08124ec20713941c80f998436db4099fa1a96b4ae. Source, license and transformation in packaged media/LICENSE.txt. No dependency installed.
- No autoplay, no initial src, preload none, explicit Load/Play. Local invalid-audio.mp3 intentionally triggers error; Recover loads valid fixture but requires explicit Play. No URL input/network privilege/retry loop. Audibility stays PENDING unless the user explicitly chooses the TV-speaker confirmation control; property/event PASS is not audible sound evidence.
- One local Node VM/DOM/media-event simulation validation PASS: syntax, load/play/pause/resume, advancing time, volume/mute/unmute, manual audibility only, expected error/recovery, remote focus/Back, pause on hide/no auto-resume, timeout and bounded log, source/asset integrity. No browser-rendering or Samsung audio PASS claimed.
- One pack-chain build exit 0; R3 WGT SHA-256 38c298b3a6c57dc946323e17918c1e9601dbd8d9526b73c642e842923d018434. Eleven runtime/fixture/license entries byte-match source; config matches after whitespace normalization. Both signatures and 17/18 referenced digests validate, certificates match R2, active LORI_TV_Development unchanged.
- Status: R3 preparation READY_FOR_REVIEW; no uninstall/install/launch attempted. R2 rollback retained under ignored private/phase00-r3-before. No staging, commit, push, R3 video/AVPlay or Phase 01. Await explicit deployment approval, then user real-TV audio observations.

## 2026-10-26 — R3 confirmation and R4 preparation
- R3 deployed in the prior approved single cycle: uninstall/install exit 0, launch exit 0, PID 8112. User says R3 Audio physically tested and works. Record only this general confirmation; metadata/no-autoplay, individual controls, volume/mute, intentional error/recovery, lifecycle and TV-speaker-specific result are not individually evidenced, so T00-A01..A06 stay PENDING.
- Verified R3 package 38c298b3a6c57dc946323e17918c1e9601dbd8d9526b73c642e842923d018434 preserved as rollback under ignored private/phase00-r4-before. Pre-existing uncommitted documentation/project/branding changes preserved.
- R4 isolated video.html opened from Tile 8; Tile 9 Audio retained. R1 main.js/CSS, R3 page/code/fixture, icon and config identical to R3 backup. App ID/package/profile/certificates unchanged; build YAML adds only new asset paths.
- Media generated locally with existing FFmpeg: 12 s moving testsrc2 pattern, H.264 Constrained Baseline L3.0, 640x360@24 yuv420p, AAC-LC mono 44.1 kHz. MP4 789753 bytes. Public-domain R3 soundtrack; generated composition dedicated CC0. License/provenance and video-fixture.json packaged.
- HLS VOD: same streams remuxed to four 3 s MPEG-TS segments, local relative playlist version 6, ENDLIST, unencrypted, no network/server/auth. Complete MP4 and HLS decode validation PASS; exact codec/hash/access record verified. Local file HLS runtime support is PENDING, not a claim of HTTP/live/adaptive streaming support.
- Implementation: separate HTML5 MP4/HLS and AVPlay MP4/HLS load actions, explicit Play, no autoplay. One player at a time, AVPlay absolute local path, setListener/display in IDLE, prepareAsync to READY, state-guarded play/pause/seek/stop/close, queued cleanup while preparation/seek is pending. In-app fullscreen and safe Back; 24 redacted log entries; picture/sound require user buttons.
- Local validation PASS: syntax and simulated DOM/media/AV state tests cover player exclusivity, no autoplay, controls/seek, async guards/queued cleanup, local HLS loads despite empty capability hint, missing API handling, fullscreen/Back, error/recovery, lifecycle cleanup and preserved protected files. No Samsung picture/audio PASS claimed.
- One pack-chain build exit 0, WGT 1782994 bytes, SHA-256 f981155f45f203476c5cba5ecb90911cce77c79e63f64de575e71eee2e21e0a8. All 23 runtime/media/license entries match source; config/identity/protected assets match R3. Both signatures and 29/30 reference digests verify with unchanged certificates and LORI_TV_Development.
- R4 preparation READY_FOR_REVIEW. No install/uninstall/launch, commit/push, new dependency or network permission. All R4 physical video/audio/fullscreen/HLS/AVPlay checks PENDING. Await explicit approval for one controlled deployment.


## Phase 00 R5 — 2026-10-26 — BLOCKED at package verification
- User physical evidence: HTML5 video PASS; AVPlay playback FAIL. Exact AVPlay runtime error/stage still pending. No blanket audio/video subtest acceptance inferred.
- Approved AV-only instrumentation added to video.js, video.html and css/video.css. HTML5 branches/event handlers, AV source resolver/lifecycle, media, identity, signing configuration and icon preserved. Persistent redacted stage/error panel; both detailed callback arguments; runtime API/scheme/source observations; bounded existing 24-event log. No source-path correction.
- One local validation pass (node private/validate-r5.cjs): PASS for existing mock regressions, stage/error persistence through cleanup, two-argument callback, redaction, absent API and unsupported scheme. Mocks do not establish native TV results.
- One build: tz pack-chain --proj-dir=C:/Users/Public/tv/LORITVDiagnostic; exit 0. Build selected existing LORI_TV_Development author/distributor certificates. WGT SHA-256 b1d4185f92d72970b693be4729ecaa52c1c58683e844c983f2413b42b1cdd821.
- Package verification STOPPED: checker rejected SDK directory entry .tizen-rds/ as Unexpected packaged entry. Checker did not distinguish directory entries from files. No conclusion of package corruption; content/signature verification incomplete. No retry, install or launch. Existing TV R4 untouched.
- R4 rollback preserved in ignored private/phase00-r5-before/LORITVDiagnostic.wgt; SHA-256 f981155f45f203476c5cba5ecb90911cce77c79e63f64de575e71eee2e21e0a8. Private validation/build helpers and records remain ignored.
- Git main baseline f817880965423b17039fd75a59b5423b53a0d6c6; earlier modifications preserved; nothing staged, committed or pushed. Phase 01 not started.
- Next requires approval: correct the verification helper to skip directory entries, complete source/protected-content and cryptographic signature verification on the existing WGT, then perform the single authorized deployment only if checks pass. No rebuild needed merely for this checker error.


## Phase 00 R5 verification follow-up — 2026-10-26 — BLOCKED, not deployed
- User authorized correction of checker and verification of existing package, no rebuild. Added ignored private/verify-r5-package.ps1: explicit directory handling; strict required-file inventory from YAML plus config/signatures; unsafe/encoded/duplicate path rejection; missing-file and byte-mismatch checks retained. No application source changes.
- One verification attempt: expected package SHA-256 b1d4185f92d72970b693be4729ecaa52c1c58683e844c983f2413b42b1cdd821 PASS; then STOP, exit 1: Unexpected packaged FILE: .tizen-rds/baseline-manifest.json. Archive also contains build-manifest.json, changelist.json and deploy-state.json under .tizen-rds; these SDK metadata files contain machine-specific paths. Directory acceptance must not imply acceptance of its files. No sensitive values printed.
- Mandatory content/privacy gate failed; source comparison and cryptographic signing verification not reached. Prior build profile report is not substituted for completed signature verification. No install, launch, rebuild, retry, certificate/source/media changes, commit or push. R4 rollback remains preserved at private/phase00-r5-before/LORITVDiagnostic.wgt.
- Existing R5 WGT cannot satisfy strict no-unintended-local-files policy unchanged. A separately approved SDK exclusion correction and new signed build would be needed; do not edit the signed ZIP or silently permit deployment metadata. Physical R5 panel and AVPlay tests remain unverified.


## Phase 00 R5 packaging exclusion — 2026-10-26 — BLOCKED at configuration comparison
- Installed SDK templates/config/tizen_web_project.yaml documents excludes as matched-pattern exclusion; extension server DEFAULT_INPUT_IGNORE_PATTERNS identifies .tizen-rds/** as RDS state. Project excludes omitted RDS state, so generated JSON with local paths entered the WGT. Git ignore does not control WGT packaging.
- Minimal project change: tizen_web_project.yaml excludes adds .tizen-rds and .tizen-rds/*. No playback/source-path/media/identity/API/signing changes. Ignored checker now takes explicit expected hash and rejects .tizen-rds directories as well as unexpected files; remaining strict checks retained.
- One local validation PASS: exact two-entry YAML delta, protected files unchanged before build, R4 rollback hash intact. Old R5 artifact preserved privately.
- One build: tz pack-chain --proj-dir=C:/Users/Public/tv/LORITVDiagnostic; exit 0; existing LORI_TV_Development selected. WGT SHA-256 243d24346b4370cd51381c8af40f89f7dc8d76d80ff36e45cb5fce0a0a5836bd.
- Verification: hash PASS; full archive inventory/path scan passed (no .tizen-rds or unexpected metadata); required-file/source comparison STOPPED with Source/package mismatch: config.xml. Cryptographic signing verification not reached. XML serialization is a hypothesis only; no normalization, retry or additional build attempted.
- Deployment NOT ATTEMPTED. R5 panel not physically confirmed; TV remains prior R4. No install/run, certificate changes, commit/push or Phase 01. Need separately approved read-only config difference diagnosis before proceeding.


## Phase 00 R5 final verification attempt — 2026-10-26 — BLOCKED at verifier parsing
- Approved narrow config-only trailing XML whitespace correction attempted in ignored private/verify-r5-package.ps1; no application/source/media/package changes or rebuild.
- Execution STOPPED before package validation: PowerShell ParserError line 49, Missing closing parenthesis in method call. The agent introduced a quoting/substitution error while generating checker text. No repair/retry was attempted under user stop-on-failure rule. Checker must be repaired and syntax-validated under new approval before reuse.
- Java signature verifier did not run. No SDB mutation, installation or launch occurred. R5 hash remains 243d24346b4370cd51381c8af40f89f7dc8d76d80ff36e45cb5fce0a0a5836bd. Physical panel/AVPlay tests remain pending. No certificate, identity, commit/push or Phase 01 change.


## R5 final verification — 2026-10-26 — verified package; device gate blocked
- Ignored package checker repaired and PowerShell parser validation PASS. Config securely XML-parsed with DTD/external resolution disabled; only terminal XML whitespace allowed; remaining file comparisons byte-exact; strict inventory/path/duplicate checks retained.
- Existing R5 SHA256 243d24346b4370cd51381c8af40f89f7dc8d76d80ff36e45cb5fce0a0a5836bd PASS; all 26 packaged files accounted for; required application assets/source match; no RDS or unexpected/private files. No rebuild or application code changes.
- Existing Java VerifyWgt PASS: author signature plus 25 reference digests; distributor signature plus 26 reference digests; preserved R4 certificate continuity and certificate time validity. This is not a general PKI trust-chain audit.
- Device gate STOPPED: Target device confirmation failed; SDB devices output did not satisfy exact expected serial/device/model check. No retry/install/launch. Do not infer connection root cause from this alone.
- R4 rollback current SHA256 f981155f45f203476c5cba5ecb90911cce77c79e63f64de575e71eee2e21e0a8. Physical R5 panel and AVPlay MP4/HLS remain pending. No commit/push or Phase 01.


## Phase 00 R6 — 2026-10-26 — deployed, physical MP4 result PENDING
- User R5 physical evidence: API exists; both local MP4/HLS prepareAsync fail InvalidValuesError code 26 PLAYER_ERROR_INVALID_URI.
- Approved change only video.js valid AVPlay MP4 branch: filesystem.pathExists/isFile on wgt-package/media/video-test.mp4; filesystem.toURI returned value forwarded unchanged to av.open; no URI prefix/decode/strip or fallback. config.xml adds only filesystem.read privilege required for file existence/type checks. R5 panel/stages preserved, source description identifies R6; HTML5 and AVPlay HLS resolver unchanged.
- One local mock validation PASS: R4/R5 regressions plus unchanged platform URI forwarding, missing file and security exceptions stop before open without fallback. Native media behavior still PENDING.
- One tz pack-chain --proj-dir=C:/Users/Public/tv/LORITVDiagnostic build exit 0; SHA256 78c001846eeb8c42934503b0803d85ade004dc604a0829fd5fd31ce372c3e875. Strict package inventory/path/source/privacy checks PASS (26 files); config differs only permitted final whitespace. Java author/distributor signatures and 25/26 reference digests PASS; certificate continuity/time validity PASS, not a general PKI trust-chain audit.
- R5 rollback private/phase00-r6-before/Debug/LORITVDiagnostic.wgt hash 243d24346b4370cd51381c8af40f89f7dc8d76d80ff36e45cb5fce0a0a5836bd; R4 rollback private/phase00-r5-before/LORITVDiagnostic.wgt hash f981155f45f203476c5cba5ecb90911cce77c79e63f64de575e71eee2e21e0a8, both checked intact.
- SDB exact target UE50M70HAUXXH device confirmed; one tz install replacement targeted only k5qDkEn7ez.LORITVDiagnostic exit 0; one tz run exit 0 PID14532 debug0. No reconnect/retry, HTTPS or source-format fallback.
- Next: user opens Video, selects AVPlay MP4 load once, photographs source/stage/error panel; if READY press Play and report visible moving picture/audible sound separately. Do not infer physical success from command results. No HLS change or Phase 01. No commit/push. Existing uncommitted work preserved.


## Phase 00B R7 — 2026-10-26 — deployed; physical local HLS PENDING
- R6 accepted physical results closed: MP4 picture/audio, pause/resume, seek, fullscreen/Back, stop/reload and R1 navigation PASS per user. Not repeated.
- Only runtime delta: video.js valid AVPlay HLS branch checks packaged playlist + segment-00.ts through segment-03.ts via pathExists/isFile; toURI(wgt-package/media/hls/playlist.m3u8) returned unchanged to av.open. No fallback/network. Exact inverse insertion check confirms all other JS unchanged; MP4, HTML5, lifecycle, panel, fixtures/config/privileges preserved.
- One focused local mock validation PASS: five file checks, exact URI forwarding, no autoplay, explicit play, missing playlist/segments and empty URI stop without fallback. Native local HLS remains unverified.
- One tz pack-chain --proj-dir=C:/Users/Public/tv/LORITVDiagnostic build exit 0; WGT SHA256 eabfadde769f5a40759fd49909a5673f4f925ae0cdd66fc3f7e5b45b069b88fa. Strict package source/config/inventory/path/privacy checks PASS (26 files). Author/distributor cryptographic signatures and all 25/26 reference digests PASS; R4 certificate continuity/time validity PASS (not general PKI chain audit).
- R6 rollback private/phase00-r7-before/Debug/LORITVDiagnostic.wgt hash 78c001846eeb8c42934503b0803d85ade004dc604a0829fd5fd31ce372c3e875 and R4 private/phase00-r5-before/LORITVDiagnostic.wgt hash f981155f45f203476c5cba5ecb90911cce77c79e63f64de575e71eee2e21e0a8 both checked intact.
- Correct UE50M70HAUXXH device confirmed; one targeted tz install replacement exit0; one tz run exit0 PID19699 debug0. No retries, commit/push or Phase01.
- User next: Video > AVPlay HLS load once; photograph R7 source/stage panel on READY/FAIL; if READY press Play and confirm moving pattern/audio. Stop on failure; no alternate source. This establishes local HLS only, not HTTP network reliability.


## Phase 00B R8 — 2026-10-26 — BLOCKED at packaged config gate, not deployed
- R7 user photo: local HLS filesystem URI/source checks passed but prepareAsync timed out then TypeMismatchError PLAYER_ERROR_NOT_SUPPORTED_FORMAT; no network conclusion.
- Approved fixed Apple gear1 HTTPS test implemented as separate av-https-hls action/observation in video.js/video.html. Exact URL unchanged; explicit Play and existing single-player lifecycle retained. MP4/local HLS branches unchanged; remote grid extended for seventeenth action; network-specific metadata/source description. No external media packaged.
- config.xml adds internet privilege, exact Apple host access subdomains=false, CSP media-src self/file/exact HTTPS host and connect-src self/exact host. No wildcard origin, HTTP fallback or TLS bypass. Installed Tizen10 SDK XSD validation PASS; explicit CSP directive checks PASS. One focused mock pass PASS for fixed URL, explicit play, buffering/time/errors, no fallback, cleanup and remote action reachability.
- One tz pack-chain --proj-dir=C:/Users/Public/tv/LORITVDiagnostic build exit0, existing LORI_TV_Development. WGT SHA256 526030eeb6c890682af3f84538ab7f321f57ca47b01e68e5c4bca79c9e00ea11.
- Strict package verification STOPPED: Configuration differs beyond trailing document whitespace. No normalization/retry; cryptographic signing verification, device check, installation and launch NOT REACHED. Need approved read-only source/package config diff; do not infer semantic equivalence.
- R7 preserved privately at private/phase00-r8-before/Debug/LORITVDiagnostic.wgt; R6 at private/phase00-r7-before/Debug/LORITVDiagnostic.wgt. No source/certificate/identity fallback, commit/push or Phase01. Physical R8 remains pending.


## R8 final verification — 2026-10-27 — package verified; device gate blocked
- Approved config comparison-only correction: secure parsing plus installed SDK XSD validation; exactly one identical root access/CSP each may relocate; all remaining XML/declaration/order/internal text strict apart from final document whitespace. Other asset byte/path/inventory checks unchanged. No app/source changes or rebuild.
- Existing R8 hash 526030eeb6c890682af3f84538ab7f321f57ca47b01e68e5c4bca79c9e00ea11 PASS; 26-file content/inventory/config/privacy checks PASS; SDK schema PASS. Existing Java helper author/distributor signatures and all 25/26 reference digests PASS, certificate continuity/time validity PASS; not general PKI trust-chain audit.
- R6/R7 rollback hashes checked intact. SDB devices returned empty list; mandatory target identity/status check FAILED. No retry/reconnect/install/run. HTTPS action included in verified package, runtime access and physical playback not confirmed.
- No commit/push or Phase01. Next requires restored/confirmed TV connection and approved single deployment of existing verified WGT; no rebuild needed.


## Phase 00 accepted checkpoint — 2026-10-27 (Europe/Budapest)
This entry supersedes earlier preparation/deployment/pending summaries for the tested scenarios only. User has explicitly confirmed physical results on Samsung UE50M70HAUXXH, Tizen TV 10.0.

| Scenario | Physical result | Scope of evidence |
|---|---|---|
| R6 AVPlay packaged MP4 | PASS | Moving picture, TV-speaker sound, pause/resume, seek +/-3s, fullscreen/Back, Stop/reload, return to R1 |
| R8 AVPlay HTTPS HLS VOD | PASS | Moving picture, sound, advancing playback clock, >30s uninterrupted across segments, Stop/Close successful |
| R7 AVPlay packaged local HLS | FAIL; non-blocking for Phase 01 | Files accessible; prepareAsync timeout followed by PLAYER_ERROR_NOT_SUPPORTED_FORMAT. Not a general HLS failure |
| Intentional failed-load recovery | PENDING; deferred | Expected invalid-fixture error observed; Recover + explicit Play success not confirmed. Revisit Phase 06 stability/player work and Phase 09 regression |
| Remote navigation | PASS | Prior user-confirmed arrows/OK/Back/focus/exit/relaunch; R1 return navigation confirmed |

- Working deployed R8 WGT: LORITVDiagnostic/Debug/LORITVDiagnostic.wgt; SHA-256 526030eeb6c890682af3f84538ab7f321f57ca47b01e68e5c4bca79c9e00ea11. tz install and tz run each succeeded once, exit 0; launch PID20473 debug0. Package, configuration/SDK schema and author/distributor XML signatures with 25/26 reference digests passed before deployment. Certificate continuity verified; not a general PKI chain audit.
- Proven MP4 approach: check wgt-package/media/video-test.mp4 using tizen.filesystem.pathExists/isFile, generate tizen.filesystem.toURI, pass returned URI unchanged to av.open; filesystem.read required for checks. No manual prefix, decode or scheme stripping.
- Proven HTTPS HLS approach: exact fixed Apple test URL https://devstreaming-cdn.apple.com/videos/streaming/examples/bipbop_4x3/gear1/prog_index.m3u8 passed unchanged to av.open; internet privilege, access limited to https://devstreaming-cdn.apple.com with subdomains=false; CSP media-src self/file/exact HTTPS origin, connect-src self/exact origin. No wildcard network origin, HTTP downgrade, TLS bypass, packaged remote media or automatic fallback.
- Shared lifecycle: explicit selection/open, listener/display setup, prepareAsync, explicit Play, one active player, Stop/Close; bounded diagnostics. Existing HTML5 functionality preserved; no broader codec/DRM/live/ABR compatibility inferred from one fixed HLS rendition.
- Remaining independent gates: detailed R3 audio subtests, HTML5 local HLS, full lifecycle/soak and error recovery, subtitles/track/quality selection, phone transport/casting, CH keys and conditional PiP remain unverified unless separately evidenced. They are not silently marked PASS. Phase 01 may specify conditional states; implementation promises remain gated.
- Phase 00 playback/navigation checkpoint accepted; checkpoint documentation READY_FOR_REVIEW. Phase 01 NOT STARTED and requires separate approval. No code/UI changes, build/device tests, staging, commit or push in this closure session.


## Phase 01 session — 2026-10-27 — READY_FOR_REVIEW (not completed)
- User approved specification/planning only from committed checkpoint 1a2a71ff2982cd7b4a35f43e6efc13535d5e0de2; entry main clean, no pending code changes.
- Reviewed existing instructions/architecture/ADRs/roadmap/handoff/acceptance/UI/Cast/enhancement specs, phase prompt and all 37 concept PNGs. No external provider/SDK/media investigations repeated.
- Updated existing UI_UX_SPEC with screen/navigation inventory, per-screen Samsung remote focus maps, loading/empty/error/offline/player states, proposed design tokens/component inventory, companion workflows, approval register and proposed Phase02 sequence. Existing mockup index and acceptance evidence updated.
- Findings: Favorites absent from sidebar concepts; preview/Back/background-player policy unresolved; Startup page concept conflicts with mandatory Home; Sports chip absent in result image; eight Manager content areas blank; missing enhancement/external-cast layouts. No architectural choice silently approved.
- Blocking review choices: D01 Favorites, D02 preview, D03 player/Back, D04 visual tokens, D05 language, D12 shell identity/location/stack/focus approach. PIN/Cast/timer/retry/next-episode and Manager/external-media layout choices remain explicit later implementation gates.
- Validation: document and asset-integrity checks only; no UI tests, physical-TV review, build/install/dependency changes or production shell. Diagnostic checkpoint remains unchanged. Phase01 T01-01 PARTIAL; user approval and missing visual detail required.
- No staging/commit/push. Next: user reviews proposal/decisions; Phase02 requires separate authorization.


## Phase 01 final closure — 2026-10-27
- User final approval supersedes default/automatic mini-player ideas: no-overlay Player Back always Stop/Close -> origin -> restore focus/scroll. Active dialogs/keyboard consume Back first; hidden controls/fullscreen do not. Failure remains visible until safe release or explicit app exit. No default background playback.
- Approved English default/Albanian extensibility, dedicated Favorites with Home/Live sections, explicit-selection Live preview, premium visual direction and production app separation. Concrete token baseline and centralized navigation/focus proposal documented.
- Written specification COMPLETE for approved scope; closure READY_FOR_REVIEW. Deferred Manager/external-cast detail, PIN, Sleep Timer, optional mini-player/PiP, recovery/soak/unverified capabilities remain unimplemented and do not block initial shell unless a direct dependency emerges.
- Phase02 proposed directory apps/tv and distinct app identity/stack/focus engine still require explicit approval; no directory/dependency/certificate created. Final T02 acceptance includes Player release failure and origin restoration.
- Seven existing planning/manifest files updated; no diagnostic/mockup changes, runtime tests/build/signing/install, staging/commit/push or Phase00 retest. Final document/manifest integrity checks recorded in session output.


## M4 architecture-only gate — 2026-10-31

GLOBAL country-aware rights, FREE-FIRST/PAID-IF-JUSTIFIED and BROAD approved-provider expansion documented in ARCHITECTURE section15 with existing ADR refinements. CE-01..16 and specification refinements remain PENDING execution. No named provider, signature scheme or host selected; phase ownership unchanged.23 known local source paths verified/preserved byte-for-byte; separate source checkpoint precedes development. Documentation/manifest edits only, no app/package/workflow/account/TV/build/stage/commit/push. M4 ARCHITECTURE REVIEW READY_FOR_REVIEW; M4 IMPLEMENTATION NOT STARTED.


## Test reproducibility review gate — 2026-10-31

Existing45 public tests independently PASS;6 new prerequisite tests PASS. Strict npm test requires private hash-pinned M1/R8 WGTs plus SDK Java/Javac: missing fixtures explicitly NOT EXECUTED/exit1 (51 PASS/1 expected prerequisite failure), wrong hash rejected before Java. Original trusted external fixture paths give52/52 PASS plus positive signature baseline and unchanged22 Java assertions, zero skips. Unique temporary copies protect originals; no fake fixture, assertion removal or crypto bypass. Runtime/signing identity/lockfile unchanged. README provisioning/result semantics updated;76-entry planning manifest refreshed. Full PKI trust/revocation not claimed. READY_FOR_REVIEW; no stage/commit/push or Phase03A work.
