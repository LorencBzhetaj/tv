# LORI TV — Agent handoff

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

Latest [stabilization, unsigned candidate, recovery steps and first TV session](STABILIZATION-2026-12-23.md), code at 5d6e59c. Local only: nothing signed, installed or pushed. Run tests in a clone: `scripts/test.mjs` replaces `Build/dev`.

Previous record. Latest [B4 isolated benchmark and B6 continuation](B4-BENCHMARK-LOCAL.md) through 0f60ad2 — READY_FOR_REVIEW locally. Full suite 755/755 plus one additional rotation test in 35/35 targeted. Samsung signing and hardware blocked, real Jellyfin pending image approval. B7 local handoff hardening and B8 unsent draft only.

Previous record. Latest [B6 protocol evidence](B6-LOCAL-PROTOCOL.md) through 45fbe4e — local READY_FOR_REVIEW, 748/748 PC. B4 BLOCKED by SDB application control, independent trust, device authorization and data-safe update gates. Preserve outFinal/dev. No TV or external provider activation.

Previous record. Latest [B4 trust recovery](B4-TRUST-RECOVERY.md) from 9eb2186 — BLOCKED before signing. 739/739 PC tests passed through 3e4b66c. [B6 local preparation](B6-INTEGRATION-GATES.md) READY_FOR_REVIEW. New build is validation-only. Preserve original outFinal/dev. Obtain authoritative Samsung distributor-chain evidence and data recovery guarantees. No device access. B7 and B8 remain deferred.

Prior [B4 hardware attempt](B4-HARDWARE-STATUS.md) from ba5bf94 — BLOCKED before signing. Samsung distributor root unverified (PartialChain). No WGT or device changes. Resolve chain trust and data preservation before installation. Earlier readiness notes below are historical.

Branch checkpoint/b0-2026-11-21 from accepted local B5 checkpoint 3b94879. B4 preparation READY_FOR_REVIEW. [Exact candidate, commands, evidence, rollback and acceptance session](B4-INTEGRATED-ACCEPTANCE.md). a56fd95 packaged season support, e9f359e independent comparison, 438849e validator isolation, 06043ed benchmark preparation. 731/731 local tests passed. Only outFinal/dev is the unsigned 453-title candidate. Next approval covers signing and a data-safe Dev-only hardware session. No signing or TV activity yet. [B6 and trust dependencies](B6-INTEGRATION-GATES.md). Earlier observations below are historical.

## Product direction (owner, 2026-12-12)

LORI is a Hybrid universal catalog of modern and classic films and series, with automatic source discovery, ranking and fallback across integrated providers and authorized add-ons. It needs no personal IPTV or Jellyfin, and official apps are a secondary option. Blender and public-domain films are validation seeds, not the content limit. Broad commercial-provider integration stays OPEN on the roadmap after package 3: `docs/ROADMAP.md`, "Product direction clarification".

## Package 3B B5 done on the PC, 2026-12-19: waiting for one signing and installation

- **Report:** `docs/PACKAGE-3B-B5-REPORT-2026-12-19.md`. Commits `4510ea4`, `82cf18d` (local only).
- **Done:** catalog in separate files (`app.js` 27.5 MB → 0.33 MB), complete seasons, lazy rows, memory bound of 2,000 titles, paging, universal search through the local catalog service, signed provider registry on the TV side.
- **Not verified:** everything on the TV. Targets and steps are in the report, sections 2 and 8.
- **Research COMPETITIVE-DEEP-04:** finished and reviewed; none of the seven platforms is an authorized provider. Output outside the repo: `~/lori-research/COMPETITIVE-DEEP-04`.
- **Tests:** 693 of 693. They replace `Build/dev` with the offline stage; rebuild the networked stage with `--catalog` afterwards.
- **Next:** owner approval for one signing and installation; then B6 with one real provider.

## Package 3B B4 measured on the TV, 2026-12-18: NOT ACCEPTED yet

- **On the TV:** LORI TV Dev `26fe8ef`, sha256 `453478ce…f05b`. Rollback `10eefe1`. The approved signing and installation is used; another needs the owner's approval.
- **Report and B5 design:** `docs/PACKAGE-3B-B4-ACCEPTANCE-2026-12-18.md`.
- **Two blockers:** the remote cannot enter Movies or Series with 453 titles (fixed in `1ec167f`, not installed); cold start about 18 s because the catalog sits inside `app.js`.
- **On the TV now:** `bench/catalogLimit` = 100 so the screens are usable. Remove the key for the full catalog.
- **Correction:** the provider registry is not wired into the TV app. Manager and tests only.
- **Open:** YouTube Back (`GROUP` launch mode to try, needs the owner at the TV); long Wi-Fi outage (needs the owner); real provider integration.
- **Tests:** 670 of 670.

## Package 3B approved and in progress, 2026-12-18 (local only)

- **Owner decisions D1–D7 recorded** in `docs/PACKAGE-3B-UNIVERSAL-CONTENT-ECOSYSTEM.md` §0, with the status of each workstream.
- **Done locally:** B1 identity, B2 publisher rows, B3 screens and filters, subtitle priority, provider registry (Manager; TV parser only, not wired), D5 installed-app marking, B5 row grammar in catalog-api, D6 templates (not sent).
- **Prepared:** B4 size key and `tools/tv-regression/b4-bench.mjs`; it needs an approved install.
- **Tests:** TV 597, catalog-api 13, publisher 14, Manager 26, relay 18, all pass; `tsc` clean.
- **Stop points:** signing or installing, new network origins, paid commitments, sending letters, VPS, deployment, Git push.
- **Open on the checklist:** YouTube Back (finding 4); long Wi-Fi outage regression.

## Package 3 ACCEPTED by the owner, 2026-12-18 (with open items)

- **Owner decision:** package 3 complete with its documented limits and open findings. Keep `c28fd59` for the next integrated Dev build; do not sign or install a separate build. 3B plan presented for D1–D7; no 3B code started.

- **On the TV:** LORI TV Dev `10eefe1`, sha256 `7fb96586…258f`. Both approved installations are used; another needs the owner's approval. Rollbacks: `8f451e9`, `fdd4cf8`.
- **Done:** all 13 steps. Report: `docs/PACKAGE-3-ACCEPTANCE-2026-12-17.md`. Two-hour online soak PASS (76 plays, 0 failures, start p95 4.5 s, heap flat at 10 MB). Wi-Fi loss of 27 s PASS. No real provider is accepted; provider rows are fixtures.
- **Open:** finding 4, Back from an official app (YouTube) lands on Samsung Apps, not LORI; a long Wi-Fi outage not repeated on this build.
- **Not on the TV:** `c28fd59`, one bounded retry when the media check loses its connection. 639 host tests pass.
- **TV connection:** the TV's DHCP address changed again; pass it through `LORI_TV` only, never in the repo. The owner set the Developer Mode host IP to the PC's current address.
- **TV clean-up (owner-approved):** only LORI TV Dev should remain. The production identity, LORI Home, LORI Remote Probe and LORI Shaka Lab were removed. Three old test apps (AVPlay Test, AVPlay 09B Test, HLS 10A Test) refused removal from the PC; the owner removes them with the remote.
- **Next plan, awaiting D1–D7:** package 3B (revised 2026-12-18, per workstream), `docs/PACKAGE-3B-UNIVERSAL-CONTENT-ECOSYSTEM.md`, before package 4. It waits for the owner's decisions D1–D7. Its first finding: the TV drops the IMDb ids, so add-ons cannot be asked for modern titles.

## Package 3 acceptance build inputs, 2026-12-12

- **Since `5a81f3b`:**
  - HLS addresses without `.m3u8` play only as fully checked playlists;
  - controlled provider fixtures (`--provider-fixtures`, SIMULATED);
  - integrated verification tests;
  - W9 verified: six Blender shorts on `video.blender.org`, added as pending review.
- **Bugs fixed:**
  - add-ons were never asked about LORI's titles;
  - Back during discovery could still open the player;
  - the offline Dev stage had picked up network calls;
  - TMDB-keyed sources did not join LORI's titles.
- **Next:**
  - the owner's approvals A1–A5 in `docs/PACKAGE-3-TV-ACCEPTANCE-PLAN.md`;
  - then one signing and installation, and the session.
- **Privacy of add-ons:** `docs/PACKAGE-3-ADDON-PRIVACY.md`.
- **Package 4:** a one-command, data-keeping provider update and reinstall.

## Package 3 host implementation, 2026-12-12 (approved P3-A..I)

- **Commits:** `b10958e`…`fdb09c7`, local only. They cover W8, W1, W2, W3/W4, W7, W5 and W6. Status and acceptance: `docs/APPROVAL-PACKAGE-3-2026-12-10.md` §0.
- **Every package 3 result is simulated:** fake servers, an in-memory add-on, the AVPlay mock. Real acceptance needs the owner's sources and exact origins, then one approved signing and installation (P3-H).
- **Default Dev builds list no API origin**, so the connector and add-ons stay inactive. The CSP of the package 2 profile is unchanged.
- **Next steps:**
  - the owner names sources and their exact origins, in a local `*.local.json` profile;
  - the owner approves the signing and installation;
  - a TV session.
- **Not done:** HLS addresses without `.m3u8` (W6), the W9 rights records, and P3-D plain HTTP.

## Package 2 accepted by the owner (2026-12-12)

- **Installed:** networked LORI TV Dev, built at fdd4cf8, sha256 `2150d630…e4b2`. All approved signings and installs are used; another one needs the owner's approval. Rollbacks in `apps/tv/Build/rollback/`: `LORITVDev-025dab2-net.wgt`, `LORITVDev-9102cfc-net.wgt`, `LORITVDev-ec92d40-offline.wgt`.
- **Origins:** `download.blender.org`, `video.blender.org`, `images-assets.nasa.gov`. Films: Elephants Dream, Tears of Steel, Big Buck Bunny, Sintel, Sprite Fright, Apollo 11 Restored Moonwalk. Internet Archive excluded (redirects to unapproved servers).
- **Result:** every testable check passed on this build: `docs/PACKAGE-2-ACCEPTANCE-2026-12-10.md`. This includes the quality setting, fallback inside the limit, a real Wi-Fi loss, and a 2-hour online soak (76 plays, 0 failures).
- **Not tested:** switching audio tracks online (no approved film has two).
- **Changed rule:** AC-RES-4. Past success decides only between files of equal quality; the quality setting comes first and is a strict limit for fallback.
- **Waiting on the owner:** the decisions P3-A to P3-I in `docs/APPROVAL-PACKAGE-3-2026-12-10.md` (updated 2026-12-12 against `dece48c`). DEC-24, the production gate, stays BLOCKED.
- **Tests:** 524 TV + 12 + 10 + 25 + 18, 0 failures. Nothing pushed; production and VPS untouched.

## DEC-24 experiment done; approval package 2 waiting, 2026-12-09

- **DEC-24 lab (owner-approved, `LoriShk001.LORIShakaLab` 0.2.0 only), done and rolled back to offline 0.1.0:** no security blocker. N4, N6 and N9 PASS; N8b recovery PASS; N2 shows no CORS enforcement for the `<access>` origin. N1: Shaka plays real HTTPS HLS (startup 3.8–5.9 s, bound by the origin's 1.3 MB TS segments). N7: 234/234 cycles OK, but +22 MB heap retention, so Shaka stays out of Dev. AVPlay was not re-tested (N10/N11 skipped by the owner); the S1 H1 limitation stands. Report: `experiments/shaka/evidence/2026-12-09-dec24/RESULTS.md`. Signer: `sign-lab.mjs --net` verifies identity, the single privilege, the single `<access>`, the exact CSP and the guard origin.
- **Waiting on the owner:** `docs/APPROVAL-PACKAGE-2-2026-12-09.md` (networked LORI TV Dev with 4 origins, AVPlay only, first titles with rights notes, TMDB terms, one install).
- LORI TV Dev (ec92d40) and production untouched. Nothing pushed; VPS untouched.

## Next: DEC-24 and real online content, 2026-12-09 (checkpoint e0edb3e)

- Performance milestone M1 accepted by the owner as resolved; do not reopen without a new reproducible regression.
- **Waiting on the owner:** the four DEC-24 decisions, in one request with recommendations, scope, risks, origins and rollback: `docs/DEC24-APPROVAL-REQUEST-2026-12-09.md`.
- **Online content plan:** `docs/ONLINE-CONTENT-SEQUENCE-2026-12-09.md`: provider verification status (S1 TV-verified: own test origin, Internet Archive 302, NASA MP4, Blender MOV/MKV, Xtream forms and LAN HTTP on lab media; none yet inside LORI TV), the 10-stage sequence with reuse map, and five grouped approvals.
- Networking stays disabled in LORI TV Dev and production until approved.

## Health check and Dev package c76c550, 2026-12-07 (local only)

- **Health check:** `docs/HEALTH-CHECK-2026-12-07.md`. Findings by severity: no critical; high H1 (three fixes not yet on the TV) and gated H2–H4; medium soak slowdown (M1, resolved 2026-12-09) and harness drops (M2); verified vs simulated table; exact M9 RC requirements.
- **Installed: LORI TV Dev @ c76c550 (owner-approved)**, sha256 `31756dca…2977bd`, same package as verified (218 files signed, 0 digest mismatches, `config.xml` identical to 88fbf87, content check clean). The TV and PC had new DHCP addresses; the owner updated the Developer Mode host IP. **Verified on the TV:** ±10 s wait for verified playback, the series title tag from the Continue Watching card, the resume label without "· 00:00". Full P2 and integrated regression PASS (cycles 30/30, start p95 885 ms; cancel30 30/30). Evidence: `experiments/p2/evidence/2026-12-07/integrated-c76c550/`. Observation for the owner: replaying a watched episode past 3 % clears its Watched mark (common convention, unchanged).
- **Harness:** `soak.mjs` records `batchMs`; `soak-summary.mjs` summarises a soak (drops are unknown, never passes).
- **Dual-engine item 2 (router) recorded as done; items 3–4 gated.** Remote device management, add-source-from-phone, Manager roles/revisions and the Live/EPG modules are present locally; their remaining steps are networking or owner gated.

## Continuation after 902f8d0 (local only), 2026-12-06

- **Fixes from the 88fbf87 TV run (host/DOM tested, not on the TV):** ±10 s disabled until playback is verified; "Continue S1 E3" without "· 00:00" when the resume point is the start; series primary title tag (902f8d0). Harness: `seekReady` scenario; `catalogOrder` now judges information-only fixtures only (playable entries come first by design); `launch.sh` reconnects SDB.
- **Automatic package content check:** `package-dev.mjs` refuses a Dev WGT carrying a JWT, private key, Bearer header, the TMDB API host, LAN addresses, relay paths, WebSocket/WebRTC/XHR/fetch/sendBeacon (`tests/package-content.test.mjs`). The installed 88fbf87 package passes it.
- **Shaka adapter:** `player/shaka-session.ts` (dual-engine work item 1), host tested with the router; not bundled.
- **Manager roles and revisions:** optional read-only viewer (403 ROLE for every write, audited with the actor; admin sets/clears it; viewer sessions end on change); audit shows who and filters by action; every export keeps `catalog-snapshot.json`; Settings → Catalog revisions restores one (restore point first, so it can be undone; sources/secrets untouched; publishing needs a new export and a higher signed sequence). Tests `roles.test.mjs`, `revisions.test.mjs`; browser-checked on the demo.
- **Owner decisions:** one ordered page, `docs/APPROVALS-PENDING-2026-12-06.md` (install, DEC-24 experiment, DEC-10, DEC-19, DEC-09, DEC-29, sports feed, casting F1–F6, Shaka in Dev, physical checks, M8/M9).
- **4 h soak on the installed 88fbf87 (not the M9 gate build):** 3300/3300 play/close cycles OK, 0 failures, JS heap flat at 10–14 MB. Start p50 ~915 ms in the first hour after a launch, ~1070 ms in the second (recovers after relaunch; slowest batch maximum 3.8 s); five batches lost inspector output (harness transport, each followed by a good batch). Watch item for the real M9: the second-hour slowdown, outside the JS heap. Evidence: `experiments/p2/evidence/2026-12-06/m9-soak-88fbf87/`.
- **Slowdown investigation (2026-12-07, c76c550 on the TV):** located to engine-native time in microtask checkpoints of the app's own playback path; reproduced with no inspector attached; 9 suspects ruled out by measurement; no fix applied. Evidence and tools: `experiments/p2/evidence/2026-12-07/PERF-INVESTIGATION.md`. Next: diagnostic Dev build for bisection (needs install approval).
- **M1 slowdown resolved (2026-12-09, ec92d40 on the TV):** the AVPlay `<object>` was inside the `#player` overlay, and each hidden→rendered transition created a new native plugin instance whose main-thread cost accumulated until relaunch. Fix 0112b5f: a persistent `.player-plane` layer behind the app holds the surface, rendered once and never hidden; the frame turns transparent while playing (`data-player=open`). Regression test `apps/tv/tests/player-surface.test.mjs`. Diagnostic switches (2334752) removed in ec92d40; the release build has none. TV results: 30-min phase soak 536/536, press→open 42 → 43 ms (baseline 86 → 169); 2-hour soak 2130/2130, 0 fails, press→open 41 → 42 ms; functional regression PASS (playback, tracks, subtitles, seek, Back release, resume, rewatch, series, Live, zapping, Guide, Multi-Watch, failure/retry, navigation). Two-source fallback is host-tested only (every packaged title has one source). Harness kept: `tools/tv-regression/phase-run.mjs` (per-batch saving, SDB re-forward without relaunch, process-scoped keep-awake), `phase-summary.mjs`, `reconnect.sh`. Owner to confirm visually that the picture shows on the TV while playing.
- **Tests:** 469 TV + 12 + 10 + 25 + 18, 0 failures; tsc clean.

## Installed: LORI TV Dev @ 88fbf87 (owner-approved), 2026-12-06

- Pre-install: 519/519 tests, tsc 0; identity, five privileges, no internet/`<access>`, CSP unchanged; both signatures cover all 218 files with matching SHA-512 digests; no secrets, relay or network code; production untouched. Package sha256 `7166842f…a9b3f4`.
- The TV's Developer Mode host IP had to be corrected by the owner (PC address changed); the same package was installed without rebuilding.
- TV: series (3 episodes play, Watched, Continue, Continue Watching card, resume, persistence after relaunch), signed lineup v1 / 3 channels in Settings → Sources, movie tracks/seek/Back, Live and CH±, Multi-Watch, cancel30 30/30, cycles 30/30 (start p95 880 ms, close p95 177 ms), AVPlay the only engine (no `<video>`, no Shaka). Evidence: `experiments/p2/evidence/2026-12-06/integrated-88fbf87/`.
- Fixed locally after the run (not on the TV): the series primary action now tags the player title with the episode ("· S1 E2"). Needs the next approved install.
- Polish candidates: disable ±10 s while the stream verifies (~3 s); "Continue … · 00:00" wording.

## Roadmap continuation (local only), 2026-12-05: after a37b38e was installed

**Committed (host and DOM tested; NOT on the TV yet):**
- **63724bb Series playback from publications (12b):**
  - episodes come from verified bundles; one plays only with a verified, approved-origin, unrevoked stream;
  - Details lists episodes (OK plays); Continue Watching uses the series card;
  - packaged `LORI Test Series [Test]` (3 episodes);
  - also fixes the publisher refusing every series with an IMDB id.
- **b0e85a0 Signed Manager lineup in the Dev app (12b):** verify, anti-rollback against the stored sequence, join with TV-held streams, fallback to current channels; Settings > Sources shows "Channel lineup · signed version 1, 3 channels". Production trust refuses the test signature.
- **a27a383 Gallery/local-file cast contract (no transport):** TV offer parse, confirm/refuse decision, MP4/MOV signature, bounded receive; relay `cast-file` and signalling shapes. Nothing calls it; the transport waits for F1–F6 and networking approval.
- **24b3457 Dual-engine integration point:** an engine router as a `SessionController`, in the Dev playback path with Shaka absent and off, so AVPlay only.

**Tests:** tsc clean; 458 TV + 12 + 10 + 21 + 18 service tests, 0 failures, 0 skipped.

**Needs the next approved install:** series episode play and resume, the lineup row, and a playback regression through the engine router (cancel30, cycles, Live, Multi-Watch).

**Blocked on the owner (unchanged):**
- physical checks (Search visuals, exact trailer, mini player, mirroring receiver);
- DEC-24 HTTPS experiment;
- gallery F1–F6;
- catalog host (DEC-19) and catalog networking;
- TMDB terms;
- rights per item;
- DEC-10 key;
- UI polish and debloat last.

## Installed: LORI TV Dev @ a37b38e (owner-approved), 2026-12-05

Verified on the TV (`experiments/p2/evidence/2026-12-05/integrated-a37b38e/`):
- `[Test]` titles sort last.
- Finished sports events say "This event has ended."
- Multi-Watch Quick Switch works: tiles, CH± within the pins skipping the blocked one, the active tile marked, one stream at a time.
- Cancellation is still 30/30 clean.
- The integrated regression passes.

Owner checks still open: Search visual acceptance, exact trailer, mini-player appearance, mirroring receiver.

## Fix verification — LORI TV Dev @ 701e092 installed (owner-approved), 2026-12-05

**Installed on the TV:** 701e092, after the full suite and tsc passed at that commit. WGT sha256 e7c641f6…c38392. Same id, the same five privileges, no internet, no <access>, CSP unchanged; 0 secret hits. Evidence: `experiments/p2/evidence/2026-12-05/integrated-701e092/`.

**On-TV results:**
- Playback cancellation: 30/30 clean in every phase (NONE/IDLE/READY/PLAYING); never restarted; always NONE.
- Sports: blocked-channel wording PASS.
- Fixture order: partial; fixed in ac82cb9.
- Integrated regression: all PASS (details in the evidence README).

**Committed after the install (host-tested, NOT on the TV yet):**
- ac82cb9: a finished or cancelled sports event says so; `[Test]` fixtures sort after every real title.
- d6b23d1: Multi-Watch Quick Switch (owner decision): up to four pinned channel tiles, one stream at a time, CH± within the pins (the phone's ch+/ch− follows the same ring).

**Waiting on:**
- Owner: approval to sign and install the next Dev build.
- Owner's eyes: Search visual acceptance, exact trailer A/B/C, mini-player appearance, Screen Mirroring receiver UI.
- Separate approvals: DEC-24 HTTPS experiment and gallery F1–F6.
- Decisions: TMDB terms, rights per item, DEC-10/DEC-19.

**Research rows 1–13** are wired in code. Remote and Manager cover their scope locally; their remaining work is networking-gated (DEC-24/relay hosting).

## Hardware regression — LORI TV Dev @ 0399cb4 installed (owner-approved), 2026-12-05
- Package verified before install: identity, five privileges (no internet), no `<access>`, CSP unchanged, signatures complete, no secrets. Installed with the official CLI.
- Results: `experiments/p2/evidence/2026-12-05/integrated-0399cb4/README.md`. All areas PASS except two findings, both fixed in code: hidden playback after an instant Back (3e1b60c, pre-existing since 586fc95a) and the Sports blocked-channel wording (837e572). **The fixes are not on the TV yet**; one more approved install is needed.
- Owner checks still open: the exact trailer video for A/B/C, and what the Samsung Screen Mirroring receiver shows after "Open Screen Mirroring"; mini-player visual (MP-1 passes by player state).
- Harness in the repo: `tools/tv-regression/` (M9 long run: `soak.mjs`).
- Docs: `docs/LORI_CAST_GALLERY_ARCHITECTURE.md` (recommendation: Samsung-native now, WebRTC LAN transfer after F1–F6); DEC-24 experiment adds server requirements, interception, revocation, native bypass N9–N11 and rollback.

## Current handoff — roadmap integration part 2 (local only), 2026-12-05

**Branch:** `checkpoint/b0-2026-11-21`. Commits are local only: not pushed, not deployed. No new LORI TV package was signed or installed in this part; the Shaka lab (`LoriShk001.LORIShakaLab`) is still installed from the approved lab install.

### Still open until physically confirmed
- Search (keyboard → results, Back) and exact trailer playback. The Dev-only Trailer A/B/C buttons stay until the owner picks one.

### Done in this part (host or browser tested unless stated)
- **Where to Watch** (dfd47de): TMDB watch providers (JustWatch attribution), AL→GB→US, on Details; the chip opens the provider's own app by name. Streaming-service rails on Movies/Series (subscription/free only). Information only. Real data needs a TMDB enrich run and the DEC-09 terms check.
- **LORI Cast stage 2** (56f377f): `cast-url` command, SSRF rules in `cast/cast-url.ts`, TV confirmation showing the host only, kids fail closed, plays only through the existing media-origin gate; PWA "Cast a video link". Off unless the build has a relay (DEC-24). Stage 1 (catalog) = Send to TV.
- **Phone mirroring** (e50f9c9): Settings guidance (Android Smart View, iPhone AirPlay where supported) and a launch of Samsung's Screen Mirroring receiver. LORI captures nothing.
- **Mini player** (3584b1e): coordinator and `SessionController.resize()`, one surface, never a second stream. Flag OFF until device proof MP-1..4.
- **Recovery** (a76c5cc): VOD forward-jump guard. Row 4 status recorded.
- **Quality menu logic** (c9a7f8e): per-height choices from the checked HLS master. The UI waits for DEC-24.
- **M8 review aid** (31b8f36): `scripts/manifest-diff.mjs`; a test keeps production with no privileges, no access and connect/media none.
- **Shaka (TV evidence)** (6449ed2): SH-10 30-minute soak PASS (324 cycles, 0 failures, JS heap +8 MB). SH-06 by clock (drift −1 ms over 25 s, 0 stalls); frame counters and `requestVideoFrameCallback` are unavailable on the hardware plane. Evaluation and AVPlay comparison are in `experiments/p2/evidence/2026-12-05/shaka-lab.md`. DEC-24 is **not** resolved; networking stays off.

### Tests
tsc exit 0; 437 TV + 12 + 10 + 21 + 16 service tests pass, 0 skipped (includes `uri-security`).

### Approvals needed before the next hardware step
- Sign and install a LORI TV Dev build with Sports Center, Where to Watch, mirroring guidance and the recovery guard.
- DEC-24 HTTPS experiment: an origin and lab networking (`experiments/shaka/DEC24-HTTPS-EXPERIMENT.md`).
- TMDB enrich run, for real Where to Watch data.

### Next (independent work)
- Gallery/Local Files cast (feasibility and transport decision), Remote improvements, remaining Manager functionality, Dynamic Catalog readiness, M9 soak harness. UI polish and debloat last.

## Current handoff — post-research functional completion, part 1 (local only), 2026-12-05

**Branch:** `checkpoint/b0-2026-11-21`. Commits are local only: not pushed, not deployed, no new TV install yet.

### Open acceptance issues (open until physically verified on the TV)
- **Search flash.** Fixed in code with the LORI on-screen keyboard (0ca1fb4): the field stays mounted, focused and read-only, so the Samsung IME never opens.
  - TV probes: `virtualKeyboard.overlaysContent` and `inputmode=none` are ignored; a read-only field means no IME.
  - The field→results move had 0 resizes, against 1.35 s of raster plus a flash before.
  - The Samsung keyboard stays available as a key.
- **Trailer exact video** (4a6c441). The default sends the watch URL plus the Smart Hub `PAYLOAD {"values":"v=KEY"}`. Dev-only "Trailer test A/B/C" buttons exist for the physical check.
  - No public Samsung or YouTube document confirms a Tizen deep link.
  - App-control data is allow-listed (`PAYLOAD` only).

### Done in this part
- Research 02 is folded into `docs/ROADMAP.md` (104da69).
- Live modules (3c6e211): `live/channel-merge.ts`, `live/epg-match.ts`, `live/guide-store.ts`. Host-tested, **not yet wired** into the Live screen, zapping or Manager.
- `docs/CATALOG-NETWORK-PROPOSAL.md` (0f60f7f): a catalog-only network delta, with an evaluation of the VPS that is still unverified.

### Tests
tsc exit 0; 446/446 pass with 0 skipped, including `uri-security`.

### Not started (next)
- Wiring the Live modules into the Live screen, zapping and Manager.
- Manager signed lineup importer and series export.
- Port separation.
- Remote WorkKey navigation, reconnect, device management, and add-source-from-phone.
- Shaka feasibility package.
- Resolver provider hierarchy.
- Sports Center fixtures.
- Where to Watch.
- Cast, PiP, M8 and M9.

## Previous handoff — Search transition measured; dynamic catalog merged and integrated (local only), 2026-12-05

**Branch:** `checkpoint/b0-2026-11-21`. Commits are local only: **not pushed, not deployed, no new TV install**. Network stays closed (DEC-24 not active).

### Search keyboard → results transition
Evidence: `experiments/p2/evidence/2026-12-05/search-transition-tv.md`, measured on the TV through CDP.
- **Raster cost.** About 1.35 s of raster per transition. It is identical with a blank page, so it comes from the native IME closing and the window resizing (568 → 1080), not from app rendering.
- **App work.** About 200 ms on the main thread, similar to an ordinary focus move.
- **Decision.** No code change: compact layout and the mounted field are kept.
- **Pending:** physical confirmation that the remaining flash is acceptable.

### Dynamic catalog API (merged 9185e46, from `claude/lori-catalog-api-b93569` @ 02f5f5f)
Reviewed:
- fixed origin, GET only, no redirects or credentials, bounded bodies;
- signed manifest with anti-rollback, expiry and revocation;
- bounded LRU and offline fallback;
- server bound to loopback, token and key kept outside the repo, image proxy with a fixed upstream and magic-byte check.

Fixes after review:
- **Client cache index:** read-modify-write is now serialized. Concurrent calls could lose index entries and escape the LRU bound.
- **Trust check:** concurrent calls share one in-flight check. Before, all but the first fell back to the bundle.
- **Flaky polling test:** settle time increased.

### Integration (screens)
- `CatalogService.merge()` is metadata only:
  - a new title is always `unavailable` with no sources or offers;
  - a known title only gains missing fields;
  - candidates and Lane A eligibility are never touched.
- **`app/catalog-feed.ts`** does the following:
  - loads row pages progressively (at most 3);
  - runs search with stale-answer dropping;
  - loads details and seasons on demand, with a 1.5 s timeout;
  - adds at most 1000 new titles;
  - skips bundled results;
  - stops on `stop()`.
- **Screens:**
  - Search swaps only `#search-results`, and never while a result card has focus; the swap is applied when focus returns to the field.
  - Details loads metadata before its single render.
  - An empty season fetches its episodes on demand.
  - Rails update on the next visit and are never rebuilt under focus.
- **Not wired into any entry point:** `feed` is null everywhere until DEC-24 and a catalog host (DEC-19) are approved.
- Remote image URLs are not rendered yet: `img-src 'self'` applies, and `LOCAL_IMAGE` is kept.

### Tests
- tsc exit 0.
- 435/435 pass with 0 skipped, including `uri-security`.
- New: `catalog-feed.test.mjs` (7) and `catalog-feed-screens.test.mjs` (5), with a test-only entry in `tests/fixtures/feed-app.ts`.

### Next
1. Physical confirmation of the Search transition.
2. YouTube trailer confirmation.
3. DEC-24 and catalog host decisions before any feed wiring.
4. Roadmap: Manager live-lineup importer and series export, Remote WorkKey navigation and reconnect.

## Handoff — LORI Manager (local only), 2026-12-04

**Branch:** `claude/lori-manager-dd1ebc`, local commits only, **not pushed**. Nothing is deployed; no VPS and no new dependencies. See [services/manager/README.md](../services/manager/README.md).

- **Server:** `services/manager/` uses `node:http` and listens on 127.0.0.1 only. Run `node services/manager/bin/manager.mjs passphrase`, then `node services/manager/bin/manager.mjs serve`, then open http://127.0.0.1:8787/.
- **Storage:** data lives in `%USERPROFILE%\.lori\manager\`; a folder inside the repo is refused. Writes are atomic.
  - `secrets.json` holds URLs, Xtream credentials and stream references. It is never sent to the browser, exported or logged.
  - The audit log is append-only and hash-chained.
- **Authentication:**
  - The passphrase is stored as an scrypt hash.
  - The session cookie is HttpOnly and SameSite=Strict. Sessions end after 30 min idle or 8 h.
  - A CSRF header is required, along with JSON content type, an Origin and Sec-Fetch-Site check, and a Host allow-list (DNS-rebinding guard).
  - Login is limited to 5 failures per 15 min, with an escalating lockout.
- **Features:**
  - Sources (M3U URL or file, XMLTV URL or file, Xtream, direct media origins): add, edit, enable/disable, delete, and a rights flag with a note.
  - Imports: validation preview, then commit.
  - Channels, categories (EN/SQ), EPG mapping (exact tvg-id or unique-name suggestions; ambiguous ones are never auto-applied), movies and series, audit view.
  - Web UI: strict CSP, no external assets, keyboard accessible, v3.5 tokens, EN/SQ.
- **Parsers:** ported into the service; apps/tv is unchanged.
  - M3U is ported from `live/user-m3u.ts`, with a time budget added.
  - XMLTV is ported from `live/xmltv.ts`. It now uses a linear indexOf scan, because the lazy-regex version is quadratic on unclosed tags.
  - Xtream `player_api` is new. It never builds stream URLs; it stores `xtream:<id>`.
  - The fetcher is https-only and SSRF-guarded: the address is checked inside the DNS lookup, at most 3 re-validated redirects are followed, and the size cap also applies after gzip. Fetching needs an authorized source.
- **Rights gate and export:** only sources that are enabled, authorized and carry a note are exported; nothing else is, not even metadata.
  - Changing an endpoint, credentials or origins clears the authorization.
  - Output: `lori-manager.seed.json` for `publish-addon.mjs` (movies only, because the seed format is movie-only) and `live-lineup.json` (metadata only, with no URLs).
  - A leak scan against every stored secret aborts the export.
  - **Signing remains the user's step**, with the DEC-10 key outside the repo. The tests sign only with the test-only stub.
- **Tests:** `services/manager/tests/` has 18 tests covering:
  - auth, CSRF, Origin, Host and the rate limit;
  - hostile M3U, XMLTV and Xtream input, and the parser limits;
  - SSRF;
  - the rights gate;
  - no credentials in API responses, exports, the audit log, `sources.json` or `catalog.json`;
  - that the seed is accepted by the real `publish-addon.mjs`.

  The full runner passes: 336 TV tests, 8 catalog-publisher tests and 18 manager tests. `tsc --noEmit` is clean. In a worktree, run with `LORI_TEST_WGT` and `LORI_SIGNING_REFERENCE` pointing at the main checkout's fixtures.
- **UI check:** done in the in-app browser against a scratch data directory: login, the dashboard, adding a source with the rights flag, export (EN), SQ, and the audit chain. No console or CSP errors.
- **Not done / open:**
  - The TV does not consume `live-lineup.json` yet; it needs a TV-side importer and a signature format.
  - Series are not in the seed format.
  - The Profiles screen from the mockup is not built, because profiles live on the TV.
  - Windows ACLs on `%USERPROFILE%\.lori\manager` are the user-profile defaults; they are not tightened further.

## Current handoff — LORI Remote relay prototype (local only), 2026-12-04

**Branch:** `claude/lori-remote-relay-85cb86` (worktree), local commits only, **not pushed**. Nothing is deployed; no VPS change, no TV install, no signing.

- **Relay** `services/remote-relay` (node:http, no dependencies; see its README):
  - pairing with an 8-symbol code (5 min, single use) or a QR of `<relay>/#pair=<code>`;
  - the TV confirms on screen before a phone is active; sessions expire after 8 h, and the TV can revoke one or all;
  - per-IP, global-pairing, per-session and per-TV rate limits; hashed secrets with constant-time comparison;
  - strict schemas (nav, playback, search, Send to TV = WorkKey only); SSE plus POST delivery, scoped to one TV.
  - Run it with `node services/remote-relay/bin/relay.mjs` (127.0.0.1:8788).
- **Phone PWA** `apps/remote`:
  - pairing by code, or QR scan where `BarcodeDetector` exists;
  - D-pad, playback keys, typed search plus Web Speech voice (feature-detected), results with Send, and paste-a-WorkKey Send;
  - EN/SQ, v3.5 navy/blue, strict CSP, shell-only service worker.
- **TV** `apps/tv/src/remote/`:
  - `relay-client.ts` holds the rules and the fetch/EventSource transport; `relay-dom.ts` feeds synthetic keys into the frame's own `installRemoteInput` path and shows the pairing/confirmation overlay; `qr.ts` is a QR encoder (byte mode, level M, v1–6).
  - Phone commands are ignored while a TV confirmation is open. Send to TV always asks on the TV. Kids profiles get no results and no Send.
  - **Unreachable** in production and in the default dev build (tested). It is bundled only with `LORI_REMOTE_RELAY=<origin>` at dev-stage build time, and still cannot connect: CSP stays `connect-src 'none'`. The needed delta is in [DEC-24 §6](DEC-24-NETWORK-GATE-PROPOSAL.md).
- **Tests:** `node apps/tv/scripts/test.mjs`: 345/345 TV (uri-security 22/22, with the fixture paths from the main checkout), 8 catalog-publisher and 15 relay tests; `tsc` clean. New: 15 relay tests and 9 TV tests (QR reference vectors, client rules with a fake transport, end-to-end against the real relay on 127.0.0.1, bundle absence). Browser check of the PWA on 127.0.0.1: pair, confirm, remote view, SQ and the "TV offline" message all work.
- **Not verified:** QR scanning on a real phone (the encoder passes the RS and format reference vectors; no decoder was available); service-worker install (the embedded test browser refused registration); Web Speech on the user's phone; the TV app's request `Origin` for CORS; anything on the TV.
- **Limits:** Send to TV lands on the title through the search screen (playback still needs OK). A direct "open details" hook belongs in `app/screens.ts`, which another session owns. Relay state is memory-only and single-process.
- **Next:** approve DEC-24 §6 and a relay host (TLS), then a dev-identity TV run with the acceptance list in §6.

## Handoff — dynamic catalog API and TV client (local only), 2026-12-05

**Branch:** `claude/lori-catalog-api-b93569`, local commits only, **not pushed, not deployed, not installed**. Network stays closed.

- **`services/catalog-api/`** (node:http, no dependencies). It binds 127.0.0.1 and refuses a public bind without `--allow-public-bind`.
  - It imports the publisher's TMDB client and mappers. The only publisher change exports `str`, `year`, `rating` and `img`.
  - Routes:
    - `/v1/rows` and `/v1/rows/<id>`: trending, popular and top-rated rows plus TMDB genre rows, with cursor pagination up to 20 pages.
    - `/v1/search`, `/v1/title/<key>` and `/v1/title/<key>/season/<n>`.
    - `/v1/image/<w185|w300|w342|w780>/<file>`: image proxy with a fixed upstream, no redirects, a size limit of 1 MiB or less, and a magic-byte check.
    - `/v1/manifest`: signed control plus `catalog.json`. It carries `contentVersion`, sequence, `validUntil` and revocations.
  - Upstream results go into a bounded on-disk LRU (`%USERPROFILE%\.lori\cache\catalog-api`). It is stale-while-error, coalesces identical requests, and refreshes in the background.
  - Input is strictly validated. Responses are size-capped, and each client is rate-limited.
  - The signing key path comes from `--signing-key`/`--key-id` or `LORI_CATALOG_SIGNING_KEY` and must be outside the repo. There is no default; without it, `/v1/manifest` answers 503. Tests use ephemeral keys only.
- **`apps/tv/src/content/catalog-client.ts`:** transport interface with the methods `rows`, `row`, `search`, `title`, `season`, `imageUrl`, `prefetchList`, `checkForUpdate` and `startPolling`.
  - Network metadata is used only under a verified, unexpired control (`catalog-trust.ts`). After expiry, cached copies are used without network requests. Before any verified control, only the bundled TMDB part is used.
  - Bounded LRU in the KeyValueStore. A new `contentVersion` purges cached rows and search results.
  - Sticky revocations hide titles everywhere. Every entry stays `unavailable`.
  - `tmdb-part.ts` now exports `parseWork` and `parseEpisodes`; its behaviour is unchanged.
  - **Not wired** into `main*.ts`, and it contains no fetch. The manifest delta (one origin for `connect-src` and `img-src`) is in [DEC-24 §1a](DEC-24-NETWORK-GATE-PROPOSAL.md).
- **Tests:**
  - `services/catalog-api/tests` (12), with fake TMDB through the real publisher client. They include a cross-check with the TV's `verifyPublication`.
  - `apps/tv/tests/catalog-client.test.mjs` (10), end-to-end against the real API handler.
  - Full results are in the commit message.
- **Fetch transport (`apps/tv/src/content/catalog-transport.ts`), not wired:**
  - Requests: pinned origin, GET only, fixed path shapes, no credentials, no redirects, no referrer, a timeout, JSON only and a bounded body.
  - While `gateOpen()` is false, no request is made.
  - Tests: `apps/tv/tests/catalog-transport.test.mjs` (6), including client → transport → `node:http` catalog API over loopback.
- **Next (needs approval):** DEC-19 host, DEC-24 acceptance, the DEC-10 anchor in the dev build, and wiring plus UI (owner of `main-dev.ts`/`screens.ts`).

## Previous handoff — TMDB publisher, DEC-10 key, live watchdog, Cast scope, standalone LORI Home, 2026-12-04

**Branch:** `checkpoint/b0-2026-11-21`, local commits only, **not pushed**. Commits: 97d1127, e86e8c6, a04ed5e, 91cbb8b, 321c1ee.

- **Test runner:** `npm test` (`scripts/test.mjs`) builds the production, dev and LORI Home stages once; tests only read stages, which removes the stage-build race. 336 + 8 service tests pass, including uri-security; tsc clean.
- **DEC-09 TMDB:** `services/catalog-publisher`, server-side only. Token file `%USERPROFILE%\.lori\tmdb.env`, outside the repo, user-only ACL. **Authentication not yet verified:** the token value has not been filled in. Check with `node services/catalog-publisher/bin/tmdb-check.mjs`. An isolation test keeps TMDB out of TV source and stages.
- **DEC-10:** ECDSA P-256 key generated at `%USERPROFILE%\.lori\keys\lori-catalog-2026-12.pem`, outside the repo. The public JWK is in `apps/tv/trust/catalog-anchor-candidate.json` as a **candidate**, referenced by no build. The offline backup is the user's step. Production trust is not active.
- **DEC-24:** the live playlist watchdog (detect-and-stop) is wired into live playback. The exact dev manifest proposal is in [DEC-24-NETWORK-GATE-PROPOSAL.md](DEC-24-NETWORK-GATE-PROPOSAL.md). Network stays closed.
- **Cast:** the mirroring scope update is applied to the specs. Samsung Screen Mirroring and AirPlay are present on the TV. The mirroring-launch outcome still needs a user observation.
- **LORI Home (E6, standalone):** `src/main-home.ts`, identity `LoriHm0001.LORIHome`, unsigned stage `Build/home` built by `scripts/build-home-stage.mjs`.
  - Privileges: application.info, application.launch, tv.inputdevice; `connect-src 'none'`.
  - Shares `src/home/apps-view.ts` with LORI TV.
  - **Signing and install await approval.** Samsung Home is untouched.
- **Next:** Remote relay prototype (local only), DEC-30 authorized live sources, Sports Center, Trailers handoff, Manager, PiP feasibility, M9/R1; debloat last.

## Previous handoff — security, M8 trust, DEC-24 prerequisites, E6 Apps, Remote probe, 2026-12-03

**Branch:** `checkpoint/b0-2026-11-21`, local commits only, **not pushed**. Decisions waiting for the user: [APPROVALS-2026-12-03.md](APPROVALS-2026-12-03.md).

- **Secure randomness:** PIN salts, profile ids and credential handles use Web Crypto only and fail closed. A guard test forbids `Math.random` in `src/`. The TV has `crypto.getRandomValues`.
- **DEC-24 prerequisites:** `src/net/media-preflight.ts` checks, before AVPlay opens anything:
  - the entry URL and the final URL after redirects;
  - the HLS master, variants, renditions, segments, keys and init maps;
  - revocation, with size, count and time bounds.

  Playback opens the checked final URL. Remote URLs are refused while the gate is closed, and no request is made.
- **M8 catalog trust:** `src/content/catalog-trust.ts`.
  - ECDSA P-256 verifier (TV probe: ECDSA works, Ed25519 NotSupported).
  - Expiry required for production signatures; anti-rollback and replay checks.
  - Sticky revocation that drops sources, and a last-known-good cache.
  - `publish-addon.mjs --sign-key` signs with an external key. Production has no anchor until DEC-10.
- **E6 Apps screen (LORI TV Dev):**
  - lists installed apps, with favourites, ordering, hiding, undo and reset per profile;
  - OK launches; kids profiles are blocked;
  - the system filter is tuned to the real app list on this TV (fixture test).
  - **TV (build `9e3812b1`):** 14 user-facing apps; favourite and undo work; OK opened Samsung "Apps", then LORI returned.
- **Remote feasibility:** `experiments/remote-probe/`. A separate diagnostic package hosts the Multiscreen channel on localhost (PASS); LAN clients are not admitted (two attempts, stopped). The next step needs a user check of the TV, or the relay.
- **Not started:** Sports Center, Trailers, Manager, Cast, PiP, debloat. Mirroring conflicts with the approved Cast scope (see APPROVALS §7).

**Tests:** 329/329 including `uri-security`; `tsc` clean; production and dev stages PASS.

## Previous handoff — M4–M7 integrated into LORI TV Dev, 2026-12-03

**Branch:** `checkpoint/b0-2026-11-21`, local commits only, **not pushed**. P2 is complete; physical checks A–E passed.

**Signing:** the official Tizen Studio 6.1 CLI with the existing LORI_TV_Development profile, via `node apps/tv/scripts/package-dev.mjs` then `tizen install -n LORITVDev.wgt`. The package is verified first (hashes, both signatures, identity, privileges, CSP).

**Integrated in the app (dev identity; production keeps these disabled):**
- **M4 Live TV (synthetic until DEC-30):**
  - Live list (number, name, Now/Next) and Guide grid (airing programme first; a future one says when it starts).
  - Three synthetic test channels: two loop the packaged clips, and one points at a blocked origin. The XMLTV is generated and run through the real parser, and the UI labels these as test channels.
  - Player live mode: Ch −/Ch + buttons and PageUp/PageDown, with zapping that coalesces presses and opens one channel at a time. Unavailable channels are skipped and the list wraps. Stream-health status, and the channel reopens when its clip ends.
  - **TV (M4 build; evidence `m4-live-tv/`):** channel 1 opened in 1.5 s; Ch + went to channel 2; the next Ch + skipped the blocked channel and wrapped; 5 rapid presses opened only the final channel; close reached NONE, with focus back on the channel row.
- **M5 Source Manager:**
  - Settings → Manage sources: add, disable and two-step remove M3U playlists and Xtream accounts.
  - Descriptors hold only redacted display forms; URLs and passwords go to the credential store, which is the Tizen KeyManager in the dev identity (persistent; session-only fallback if KeyManager is missing).
  - Nothing is fetched or played: every source says "Waiting for network approval".
- **M6 handoff:** Details "Available in <app>" goes through a guarded `tizen.application` adapter, with clear messages when the app is not installed, the app list can't be read or there is no platform. No title carries a Lane C offer yet.
- **M7:**
  - the quality cap (earlier);
  - profiles: picker in the header and sidebar, add (with a kids flag) and remove, with every store following the active profile;
  - kids profiles fail closed (no certification data yet, so no titles and no Live TV);
  - **parental PIN (ADR-006, accepted 2026-12-03):** a local convenience lock. 4 digits, salted iterated hash in IndexedDB, persisted lockout. It gates leaving a kids profile, removing a profile, and changing or clearing the PIN. A forgotten PIN is reset by clearing the app's data.

**Dev-identity privileges (approved 2026-12-03):** `tv.inputdevice`, `application.launch`, `application.info` and `keymanager`, on top of `filesystem.read`. Production still has none.

**TV check, build `586fc95a` (evidence `privileges-build-586fc95a/`):**
- The CLI install accepted the new privileges.
- ChannelUp=427 and ChannelDown=428 are supported keys.
- `getAppsInfo` returns 440 apps, so handoff can now detect installed apps.
- KeyManager save/read/remove works. An M3U source survived a kill and relaunch and still showed "Waiting for network approval", with the URL redacted.
- PIN: set, then switch to a kids profile. Going back showed the gate; a wrong PIN gave "4 tries left"; the right PIN switched back.
- Probe data was removed afterwards: the profile, the PIN and the source.

**Regression on the TV, build `b54f89d5`:** PASS. Boot, remote, all screens (now including Live, Guide and Profiles), Details/Watchlist, Search plus IME, Settings (Manage sources first), playback, eng→sqi audio, pause and seek, Sleep, Back release 256 ms; after a restart: Continue, Back during prepare 5/5, round trips 40/40, **30/30 cycles** (start p95 880 ms, close p95 205 ms, memory 10 MB). In the main run the subtitle caption was missed because playback resumed at 11 s and the 15 s cue fired before subtitles were turned on; a targeted re-check from 9.5 s showed the caption at 15.0 s. The Sources and Profiles screens render on the TV. Evidence: `regression-build-b54f89d5/`.

**Regression on the TV, build `586fc95a`:** PASS. It covered:
- boot, remote, all screens, Details/Watchlist, Search and Settings;
- playback: start 456 ms, eng→sqi audio, the subtitle caption at 15.08 s, pause and seek ±10 s, Sleep, and Back release in 226 ms;
- after a restart: Continue, Back during prepare 5/5 and round trips 40/40;
- **30/30 cycles** (start p95 888 ms, close p95 212 ms, memory 10 MB).

Evidence: `regression-build-586fc95a/`.

**Physical checks (user, 2026-12-03):** PASS. The real CH+/CH− keys zap during a live channel, and the remote's play/pause works. Still waiting: handoff to a real installed app, which needs a title with a Lane C offer in the catalog.

**Needs a user decision (genuine):**
- **DEC-30:** a legal live source. **DEC-09/DEC-24:** the network gate for Lane B.
- **E1–E8:** not started.
  - Remote/Cast need TV local-socket or relay feasibility (a relay would be the approved minimal online service, with no host yet).
  - The Manager needs DEC-10/DEC-19.

**Tests:** 307/307 including `uri-security`; `tsc` clean; production and dev stages PASS.

## Previous handoff — P2 LORI TV Dev on the Samsung TV, 2026-12-03

**Branch:** `checkpoint/b0-2026-11-21`, local commit only, **not pushed**. User-authorized P2 (sign, install, launch, test LORI TV Dev).

**Done:** the five S1 apps were uninstalled over SDB (`vd_appuninstall` by app_id); production and the 09B/10A/10B apps are preserved. The S1 firewall rule is confirmed absent. LORI TV Dev (`LoriDv0001.LORITVDev`) was signed with the test-only profile through `apps/tv/scripts/package-dev.mjs` (every WGT is checked against the audited stage) and installed. It runs on the native AVPlay `<object>`.

**TV results (inspector-driven, synthesized remote keys):**
- Screens, Details, Watchlist, Search (IME Done 65376), Settings EN/SQ and remote navigation: PASS.
- Playback of the packaged media: start ≈1.3 s; pause; ±10 s seek; audio eng→sqi; external SRT subtitles shown; Back release to NONE in ≈0.2 s.
- Resume survives an app restart. Back during prepare (5 timings): PASS. 30/30 play/Back cycles (start p95 857 ms, close p95 170 ms). 40/40 Details round trips.
- **1 h soak PASS** on build `7c37fb7a…`: 58/58 complete plays, 0 failures, heap flat at 10 MB.
- Evidence: `experiments/p2/evidence/2026-12-03/`.

**Defects found on the TV and fixed:**
- In-stream mov_text produced no cues. The player now uses a packaged external SRT (plain path, after open and before prepare).
- Subtitle text was never rendered. There is now a plain-text caption.
- The navigation stack overflowed after about 30 menu round trips. Added `resetTo`.
- The PC keyboard hint showed on the TV.

**Security:** a final URL gate (`allowUrl`) now runs immediately before every native `open()` and reopen, and the external subtitle passes through the same gate. Allowed are packaged paths, exact listed URLs, and https origins that are listed. userinfo is refused. Redirects are trusted per approved origin (AVPlay follows them). URLs are never logged or persisted.

**S1 findings applied:**
- `S1_POLICY` (H6/H7);
- track selection only while playing or paused;
- `extra_info` labels;
- the IME Done/Cancel keys;
- release when the page is hidden.

**M4–M7 (host-tested modules, not yet in the UI unless noted):**
- `live/xmltv.ts`, `live/zapping.ts`, `live/stream-health.ts`, `live/user-m3u.ts`;
- `live/sleep-timer.ts`, which **is** integrated in the player;
- `profiles/pin.ts`, `profiles/profiles.ts`, `providers/xtream.ts`.

**Blocked or open:**
- **RESOLVED (2026-12-03): the official standalone Tizen Studio 6.1 CLI replaces the blocked `tz.exe`.** No Windows protection was changed, and Smart App Control stays on.
  - **Diagnosis (2026-12-03):**
    - **Cause:** Smart App Control blocks the file (CodeIntegrity events 3033/3077/3118, policy `{0283ac0f-fff1-49ae-ada1-8a933130cad6}`, VerifiedAndReputablePolicyState=1). `tz.exe` is unsigned (sha256 `45A31452…6ED08`, unchanged since 2026-10-26). It ran earlier on a cached Defender reputation verdict, which expired (TTLValid=false). Defender is now classing it as unknown reputation and makes no cloud call.
    - **Not affected:** `sdb.exe` still runs, and the SDK's own `package-manager-cli.exe` is Samsung-signed.
    - **No narrow fix:** Smart App Control has no per-file exception. The only Windows-side change is turning it off system-wide, which was not done.
    - **Not usable:** the bundled Java `tizen-cli.jar` signer is incomplete in this SDK (commons-lang3 is missing, and it prompts for the certificate password), and the extension carries no other `tz.exe`.
    - **Resolution:**
      - The user approved and downloaded `web-cli_Tizen_Studio_6.1_windows-64.exe` from download.tizen.org (Samsung Authenticode signature valid, sha256 `4055F0E4…0D0043`) and installed it as administrator to `C:/tizen-studio`, with data in `C:/tizen-studio-data`. CLI 2.5.25, sdb 4.2.25.
      - The existing `LORI_TV_Development` profile was registered by copying the old SDK's `profiles.xml` into `C:/tizen-studio-data/profile/` (the empty original is kept as `profiles.xml.empty-backup-2026-12-03`). The profile references the certificates and the SDK-encrypted `.pwd` files; nothing was regenerated and no password was read.
      - Certificates, profile and SDB keys are backed up to `Documents/LORI-signing-backup-2026-12-03` (14 files, hashes match). No extra Samsung certificate extension was needed for signing: the TV accepted the author and distributor chain.
      - `apps/tv/scripts/package-dev.mjs --signer cli` (the default; `--signer tz` is kept) copies only the audited files and runs `tizen package -t wgt -s LORI_TV_Development`.
      - `checkDevWgt` now also checks that both signatures cover every file with matching SHA-512 digests, that the roles are author/distributor, and that the author certificate is LORI_TV_Development.
- **Final regression on the TV PASS**, build `1b7fcc52` (CLI-signed, `tizen install`; the install kept the app's IndexedDB data):
  - boot, remote navigation, all screens, Details/Watchlist, Search plus IME Done, Settings EN/SQ;
  - playback: start 1.7 s, audio eng→sqi, SRT caption at 15.0 s, pause, ±10 s seek;
  - Sleep button Off→30→60→90→Off; Back release 220 ms to NONE; Continue rail;
  - after a restart: resume "Continue 00:11", Back during prepare 5/5, round trips 40/40;
  - **30/30 cycles** (start p95 912 ms, close p95 193 ms, memory flat at 10 MB).
  - Evidence: `regression-build-1b7fcc52/`, `final-wgt-check-cli-1b7fcc52.txt`.
- **M7 smart quality integrated:** a Settings "Video quality" choice (Automatic / Up to 1080p / Up to 720p, EN/SQ), stored per profile in `stores.ranking.qualityCap`. The resolver's ranking demotes sources above the cap but keeps them as fallback. Build `03d79851` on the TV: smoke PASS (boot, settings, play, Back release); 720 selected and persisted across an app restart, then reset to Automatic. Evidence: `smoke-build-03d79851/`.
- **Physical-remote checks PASS** (user-reported 2026-12-03, build 03d79851): A. remote navigation, focus, Back and the exit dialog; B. the Samsung IME (Done, Back/Cancel); C. playback seen and heard (start, eng→sqi tone change, legible eng subtitle at about 15 s, pause, seek, Back with no residual audio or video); D. the Home key during playback stops audio and video, and the relaunch shows Continue; E. EN/SQ and the quality dialog. **P2 acceptance is complete.**
- No live source (DEC-30), so the Live/Guide/Zapping UI is not built.
- The Profiles/PIN UI waits on DEC-12/ADR-006.
- Lane B/C need the network gate and data (DEC-09).
- Physical-remote batch checks are still pending.

**Tests:** 294/294 including `uri-security`; `tsc` exit 0; production and dev stages verify PASS.

## Previous handoff — S1 Samsung hardware session executed, 2026-12-03

**Branch:** `checkpoint/b0-2026-11-21`, local commit only, **not pushed**.

**What happened (user-approved Steps A–D):**
- Five experiment apps were signed with the test-only `LORI_TV_Development` profile and installed on the UE50M70HAUXXH (Tizen 10.0, armv7).
- A temporary lab server ran on the PC, behind a temporary inbound firewall rule limited to the TV address.
- Rows were driven over the web inspector, plus the user's remote for K1 and a wall power-off for S1-3.
- **Results and decisions:** [experiments/samsung-h/README.md](../experiments/samsung-h/README.md). **Evidence** (LAN addresses redacted): [experiments/samsung-h/evidence/2026-12-03/](../experiments/samsung-h/evidence/2026-12-03/). The TV screen photos are the primary record.

**Key findings:**
- **Security finding: AVPlay is bound by neither the package CSP, nor `<access>`, nor runtime narrowing** (H1-B, H1-L, H1-R). On Tizen 10, `<access>` restricts nothing beyond CSP for fetch, XHR or `<video>` (H3). The in-app check is therefore the only media origin control.
  - Nothing was widened.
  - New hardening: `mediaOriginApproved()` in `app/playback.ts` re-checks every candidate URL right before the player opens it. It allows only packaged relative paths, exact listed URLs, and https origins on the list.
  - The dev build lists only the packaged clip URI.
- **Runtime narrowing:** a meta CSP narrows fetch, XHR and `<video>` correctly (H2 all PASS, H2-N2 PASS). D1 still needs a security review.
- **Release timing:** release always reached NONE, 60 of 60 times; the worst p95 for stop plus close was about 470 ms, so the 5 s bound stands.
- **Stuck prepare:** Close works during a stuck prepare (removes the A3 wedge). The native prepare gives up after about 30 s.
- **Storage:**
  - IndexedDB survives an app restart and a TV power cycle (DEC-08 → IndexedDB).
  - WidgetData is a single unnamed slot, `write(data, ok, err)` / `read(ok, err)`, private to each app, with a usable limit of 19 982 characters. KeyManager works as the fallback.
- **Formats:** MOV, MKV and raw TS play; the Internet Archive 302 is followed; NASA MP4 plays.
- **Network:** self-signed LAN HTTPS is rejected; plain LAN HTTP works.
- **Xtream:** the path, query and userinfo URL forms all play; userinfo sends Basic auth.
- **Tracks:** they can be selected only while PLAYING or PAUSED (InvalidStateError in READY). `session-controller.ts` now enforces this and reads labels from `extra_info`. An external SRT needs a plain path, not a `file://` URI.
- **IME:** the Done key arrives as keyCode 65376.
- **Handoff:** L1-1 listed 444 apps. Tubi, Plex and TV Plus are not installed (L1-2..4 SKIP). L1-5 is not run (disabled).
- **Harness defects:** H8-2, H8-4 and H8-6 assumed named WidgetData keys, and the H11 harness selected tracks in READY. All were re-run with the corrected API; the README records both.

**Host evidence after the changes:**
- `node --test tests/*.test.mjs`, including `uri-security`: 275/275 PASS.
- `tsc --noEmit`: exit 0.
- The production and dev stages verify PASS.
- In the browser preview, the dev clip still plays.

**Cleanup still owed (user):**
1. Uninstall the five "LORI Exp H …" apps on the TV.
2. Run `Remove-NetFirewallRule -DisplayName "LORI Exp Lab"` as administrator.

The agent stops the lab server; the sdb forward is already removed.

**Next:**
- Apply the S1 decisions in code (formats, credential store, track and subtitle paths); this is autonomous host work.
- P2: sign and install LORI TV Dev (needs approval).
- Per-item rights approval for remote titles.
- A YouTube or Netflix plain launch as the L1 substitute needs approval.

## Previous handoff — Integrated LORI TV app (M0–M3 host scope), 2026-12-03

**Branch:** `checkpoint/b0-2026-11-21`, local commit only, **not pushed**. The previous HEAD was `0fb5246`.

**What is new:** the first integrated application. The screens, the catalog, the resolver, the session controller and progress now run inside the real app frame (`main.ts`), not in separate previews.
- `apps/tv/src/frame.ts` hosts the screens and the player:
  - The Home, Movies, Series, Search, Watchlist and Settings navigation is enabled, including the header Search button.
  - Live TV, TV Guide, Sports, Favorites and Profiles stay disabled ("later milestone").
  - Settings is now a screen.
  - Back priority: dialog → player → Sources → menu → route → Home → exit confirmation.
- `apps/tv/src/app/screens.ts` holds the B5 screens, promoted from the preview and fed by `CatalogService` and the stores. The fixtures, `preview-app.ts`, `preview.css`, `dev-core-preview.ts` and `build-core-preview.mjs` were removed.
- `apps/tv/src/app/catalog-service.ts`:
  - **bundled catalog trust:** every file is checked against the control's SHA-256 list (pure `util/sha256.ts`), and the whole catalog is rejected on any mismatch;
  - the **test-only signature is accepted only when the build sets `allowTestSignature`**. Production trust rejects it (`TEST_SIGNATURE_REJECTED`), and any other scheme gives `SIGNATURE_UNVERIFIED` until DEC-10. The test key therefore never becomes a production trust anchor;
  - packaged local clips;
  - Lane A play-time decision = "arrived through a verified catalog part".
- `apps/tv/src/app/playback.ts`:
  - resolver → session controller, with formats limited to MP4/HLS;
  - Lane A only (no user sources yet);
  - progress saved every 30 s, on end and on stop;
  - `stop()` is the release barrier.
- `apps/tv/src/app/player-view.ts`: the player overlay with Play/Pause, −10 s/+10 s, Audio, Subtitles and Close. Back closes it **only after the player reports released**; otherwise the overlay stays with a message. Failures show the resolver outcome.
- **Two identities from one source:**
  - **Production** (`main.ts`, `O12p0Tvvrb.LORITVProduction`) is unchanged in identity, CSP and privileges (none). It has no player, an empty catalog and session-only stores. Home says that reviewed content appears once approved.
  - **LORI TV Dev** (`main-dev.ts` with `scripts/build-dev-stage.mjs`):
    - id `LoriDv0001.LORITVDev`;
    - the only privilege is `filesystem.read`;
    - **no `<access>`, no internet privilege, `connect-src 'none'`, `media-src 'self'`**.
    - It contains the packaged 12 s test clip (the same fixture as 09B, SHA `c32fcd38…`, CC0/PD per its LICENSE) and the bundled LORI Archive catalog (test-signed).
    - Its stage is `apps/tv/Build/dev` (ignored), and `--serve` serves it on loopback 127.0.0.1:4176 only.
- **Content availability, stated plainly:**
  - The only playable title is the packaged test clip.
  - The two LORI Archive titles are **rights-pending**, so they appear as "Not available", with no Play and no Sources.
  - No media origin is approved, and commercial streaming content is not available.
  - Admitting any remote title needs the user's per-item rights approval (DEC-29), plus a CSP/`<access>` change for that origin in the dev identity only.
- **Pilots are legacy:**
  - `dev-avplay.ts`, `dev-hls*.ts`, `dev-live-hls*.ts`, `dev-movies.ts` and `dev-playback.ts`, with their stage scripts, are kept only for S1 hardware rows and as a fallback.
  - They are superseded by `player/` and `app/` and are deleted after the integrated player passes on hardware (P2).

**Tests (Windows host, Node 24.11.1):**
- `node --test tests/*.test.mjs`, **including `uri-security`**: 273/273 PASS. This adds `app-catalog` 5, `app-playback` 4 and `dev-stage` 3 tests; m2 and navigation-stack expectations were updated for the enabled navigation and the Settings screen.
- `tsc --noEmit` exits 0, and the production `build.mjs` stage verifies PASS.
- The DOM test double now evaluates bundles in one vm realm (with `URL`, `TextDecoder` and an in-realm `TextEncoder`).

**Browser check** (in-app browser, 1600×900, keyboard, LORI TV Dev with the HTML5 `<video>` stand-in):
- Home rail → Details → Play: the test clip plays, 00:04 / 00:12 after 4 s;
- Back released the player and returned to Details;
- add/remove Watchlist works;
- Sources opens and closes with Back;
- Movies lists 1 playable title and 2 "Not available";
- searching "night" gives Not available only;
- the Albanian and Standard View settings work.
- **This is not TV evidence.** AVPlay on the UE50M70HAUXXH is decided by S1 (H6, H7, H11) and P2.

**Not done or open:**
- No signing, install, LAN server, firewall change or push.
- Media keys are handled only if the platform delivers them; `tv.inputdevice` registration was not added.
- IndexedDB is used by the dev build when a probe succeeds, with a session-only fallback and a footer note. It is unverified on the TV (S1-1..4).

**Next physical action:**
1. The user approves S1 Steps A–D.
2. After that, P2: sign and install "LORI TV Dev" (needs approval), then browse, play the test clip, Back during prepare and play, and a 1 h soak.

## Previous handoff — B5 core UI preview, LORI Home scope preservation, SDB check, 2026-12-02

**Branch:** `checkpoint/b0-2026-11-21`, local commit only, **not pushed**. The previous HEAD was `6a0c2e2`.

**LORI Home and debloat (requirement preserved, not implemented):**
- [LORI_HOME_AND_DEBLOAT_SPEC](LORI_HOME_AND_DEBLOAT_SPEC.md) records all nine required items (H1–H9):
  - custom Home screen;
  - personalized launcher;
  - installed-app discovery;
  - launching and organization;
  - favorites and shortcuts;
  - hiding apps where supported;
  - reversible debloat;
  - restoration of original settings;
  - Manager integration.
- It separates launcher-level work (E6, LORI Home's own data only) from system-level debloating (E7: user-performed in Samsung's UI, one approved item at a time, with a baseline and a tested rollback).
- It evaluates MIT reuse from Couch TV `3b92489` and Haven TV `e51b548`, and rejects the PC bridge hook and the DIAL/REST launch path by default.
- **Tizen 10 and UE50M70HAUXXH compatibility is UNVERIFIED:** Couch TV documents only Tizen 6.0 and 9.0. An L2 read-only discovery check is proposed before E6.
- E6 and E7 remain the final milestones. ROADMAP planning 14 and 15 link to the addendum. The Final-Spec-03 baseline is unchanged.
- Architectural preparation: `apps/tv/src/home/launcher.ts` provides `AppCatalogPort`, filter and order rules, layout validation, the launch chain and a per-profile layout store with reset and rollback. It is tested on mocks only.

**B5 core UI (fixture data, preview entry only):**
- `apps/tv/src/ui/view-models.ts` covers:
  - Home rails;
  - one primary action per title (AC-DET-3, all six states);
  - metadata-only titles never playable (AC-DET-4);
  - the search grouping;
  - the nearest surviving card;
  - the Sources panel.
- `apps/tv/src/ui/preview-app.ts` provides Home, Movies, Series, Details (with Sources), Search, Watchlist and Settings on the existing FocusManager, NavigationStack and remote input.
- Build it with `node apps/tv/scripts/build-core-preview.mjs [--serve]`; the server listens on loopback 127.0.0.1:4175 only.
- **Play does not start media.** It reports the WorkKey and start position the resolver would receive.
- `main.ts` does not import it. The production stage was rebuilt and verified PASS, with 0 preview symbols in `app.js`.
- **Browser check (in-app browser, 1600×900, keyboard):**
  - first focus on the first rail card;
  - Back closes Sources, then restores the exact origin card;
  - "amelie" finds "Amélie Returns" as Not available, with no Play and no Sources;
  - removing the middle Watchlist card focuses the next card;
  - the English/Albanian toggle works;
  - a series shows `Play S1 E1`.
- This is not TV evidence.

**Tests (Windows host, Node 24.11.1):**
- `node --test` over `apps/tv/tests` except `uri-security`: **260/260 PASS** (251 before, plus 5 launcher and 4 view-model tests);
- `tsc --noEmit`: exit 0;
- H2 harness: 8/8.

**SDB check, read-only, 2026-12-02 (nothing changed on the TV or PC):**
- The address the user gave as the Developer Mode "Host PC IP" is **the TV's own address**, not the PC's: it answers ping (TTL 64) with ports 26101 and 8001 open, and the PC's Wi-Fi address is different.
- `sdb connect <TV address>:26101` fails.
- Likely cause: SDB accepts only the configured host PC, and the configured host is the TV itself. **The user must confirm or correct this; it was not changed.** (Addresses are not recorded here.)

**Next physical action:**
1. The user checks the Developer Mode Host PC IP on the TV.
2. Re-run the read-only `sdb connect`.
3. Request approval for S1 signing, the firewall rule, the lab server and installation.

## Previous handoff — S0 records sync and S1 preparation, 2026-11-29

**Branch:** `checkpoint/b0-2026-11-21`. This entry is part of the local S0 checkpoint commit, which **is not pushed**. The previous HEAD was `150fb69` ("preserve development state before Samsung experiments"). `main` remains `a9c80f7`. The 2026-11-06 entry below is historical; its heading is kept so existing links still work.

**What happened between 2026-11-06 and 2026-11-29 (not previously recorded here):**
- Commit `150fb69` preserved the 09B/10A/10B playback pilot sources, tests and stage scripts.
- **B0 preservation:** 774 files copied byte-for-byte and verified to `C:\Users\Krris\LORI-TV-Preservation\B0-2026-11-21`. This includes the signed 09B (`f55aee92…`) and 10A (`d0df6f4b…`) development WGTs, the 10A/10B evidence and Audit 02 (`cef0e61a…`). No 10B signed package exists. There is no physical TV evidence for 09B/10A/10B; the 10A TV result is user-reported only.
- **Samsung experiments H1–H11** (`experiments/samsung-h/`) were prepared, and the H2 harness defects D1–D3 were fixed. All hardware results are **NOT EXECUTED**.
- **Read-only investigations**, kept outside the repository at `C:\Users\Krris\LORI-TV-Investigations\` with SHA-256 inventories:
  - Audit 02;
  - Competitive-01;
  - Content-Ecosystem-01;
  - Competitive-Deep-01 with Addendum 01 (JADX/Apktool static analysis of Nura Player, Haven and Stremio Android TV);
  - Final-Spec-01, Final-Spec-02 and Final-Spec-03.
- **Final-Spec-03** is the approved architectural baseline. It is copied into [docs/final-spec-03/](final-spec-03/FINAL-ARCHITECTURE.md) and its `SHA256SUMS.txt` verifies 7/7.
- **Decisions** are recorded in the [2026-11-29 ADR refinement](ARCHITECTURE_DECISIONS.md#final-spec-03-baseline-and-recorded-user-decisions--2026-11-29):
  - DEC-01, 04, 09, 11, 21, 22, 26, 27, 28, 29 (in principle), 30, 31 and 32 are approved;
  - **DEC-24, the production network gate, remains BLOCKED**;
  - UI_UX_SPEC P01-D07 and P01-D10 are closed by dated notes.
- **Tooling outside the repository:**
  - `C:\Users\Krris\Tools\android-re\` holds Temurin JDK 21.0.13.1+2, JADX 1.5.7, Apktool 3.0.3 and jadx-headless-mcp 0.7.1, all SHA-256 verified.
  - REA's Android provider is **blocked on this host by Windows Smart App Control**, which refuses REA's unsigned native module. It was not disabled, by instruction.

**S0 results, 2026-11-29, Windows host, Node 24.11.1, temp files redirected to the session scratchpad:**

| Check | Result |
|---|---|
| `node --test` over `apps/tv/tests` except `uri-security` | 216/216 PASS |
| `tsc --noEmit --incremental false` | exit 0 |
| `node --test experiments/samsung-h/tests/h2-harness.test.mjs` | 8/8 PASS |
| `node --test tests/uri-security.test.mjs` | 22/22 Java security assertions PASS (M1 fixture with the R8 reference; no full PKI-chain or revocation validation) |

All player and provider results are mock or fixture evidence. No TV operation took place.

**H2 harness review (D1–D3):**
- A probe counts only violations whose blocked URI equals its own URL or origin.
- Probes run serially through one queue.
- `REJECTED` without a matching violation is `INCONCLUSIVE`; any inconclusive probe makes an H2 test `INCONCLUSIVE` instead of PASS.
- Result uploads wait for idle probes and are never counted as evidence.

The four unsigned stages in B0 predate the fix and **must not be signed**; rebuild them first.

**Authorization (user, 2026-11-29):** S0 and S1 preparation, and routine local coding, tests and documentation toward R1/R1-b. **Explicit approval is still required** before:
- signing or installing on the TV;
- TV security or system setting changes;
- LAN-accessible services or firewall changes;
- VPS changes;
- opening the production network gate;
- production deployment or Git push;
- destructive operations.

**Open findings carried forward:** A3, S1, N3, N4, N5, N6, N14, N15, T1, L1–L4, N8–N12 (see the 2026-11-06 table below). A1, A2, A4–A6 were addressed in the pilot code; their device verification is pending.

**S1 preparation (second local commit, same day):**
- The harness gained the Final-Spec-03 checks F1/F2 (MOV, MKV, Internet Archive 302, NASA), A1 (GitHub Pages JSON under CORS and narrowing), K1 (IME 65376), S1 (IndexedDB durability) and L1 (handoff).
- A fifth app, `LoriXpL001.LORIExpLaunch`, was added. L1-5 (`eden_resume`) is gated behind `--allow-eden-resume`.
- `tests/s1-additions.test.mjs` passes 7/7.
- The session plan, prerequisites, approvals and exact commands are in [SAMSUNG-HARDWARE-READINESS §6](../experiments/samsung-h/SAMSUNG-HARDWARE-READINESS.md).

**Next:**
1. The S1 Samsung hardware session, which needs the approvals listed in §6.3.
2. **Hardware-independent local work that may proceed now.** All of it is host-only and mock- or fixture-tested, with no network, production or TV change. Values that hardware decides stay configurable constants marked PROPOSED.
   - **S3, controller:** `apps/tv/src/player/`
     - a single-owner session controller over an `AvPlayPort`;
     - a strict mock that enforces AVPlay's state table (fixes T1);
     - generation tokens; the release barrier with `NONE` confirmation;
     - the 3 s playback verification and the recovery ladder R1–R5 on an injected clock;
     - one `errors.ts` parser (string, `{name}`, `{type}`);
     - a promise-aware Back guard (N5);
     - a hung-prepare test (A3).
   - **S4, engine:**
     - schema v2 types and validation with migration tests;
     - WorkKey derivation and alias table;
     - the eligible-projection cache (N4);
     - storage ports with an in-memory implementation; IndexedDB adapter code (TV durability waits for S1-1..3);
     - N14/N15 fixes;
     - CatalogControl v2 with `userAddonsAllowed` (DEC-32).
   - **S5, providers:**
     - capability-split contracts;
     - the Stremio-compatible add-on client with the bounded JSON validator, stream filter and `tv`/`date` EPG mapping, against local fixtures;
     - a publisher prototype that builds signed static add-on JSON from local seed lists (no publishing).
   - **S6, resolver:** ranking, attempts, budgets and failure classes against the mock controller.
   - **S7, UI:** screens against fixture data in the PC preview.
3. **Waiting on hardware:**
   - real AVPlay timing values (H6/H7);
   - network policy (H1–H3);
   - credential store (H8/H9);
   - Xtream forms (H10);
   - tracks (H11);
   - formats and redirect (F1/F2);
   - IndexedDB on the TV (S1);
   - handoff payloads (L1);
   - every production change (DEC-24).

## Current handoff — technical audit 01 checkpoint, 2026-11-06

**State:** work is on local branch `checkpoint/audit-01-working-tree`, commit `c33b3132492f8dc7c10ddda2fb4bea2a7bab1074`, not pushed. `main` remains at `a9c80f7`. This handoff update follows that commit. The checkpoint is not phase acceptance.

**Executed on that commit, 2026-11-06:** Windows host, Node 24.11.1. `node --test tests/*.test.mjs` passed 193/193 with 0 skipped, including the Java harness with 22/22 security assertions. `tsc --noEmit` exited 0. This ran directly on the host with temporary files redirected, not in the isolated sandbox earlier records require; whether it satisfies that gate is the user's decision. All player and provider results are mock or fixture evidence. No physical Samsung test has run on `dev-*`, Content Engine or probe code. Full PKI-chain trust and revocation were not validated.

**N1/N7/N13 remediation, committed on the checkpoint branch, verified 2026-11-07:** before that commit, on the working tree over `40e4f2f`, Node 24.11.1 on the Windows host passed 203/203 tests with `uri-security` excluded, and `tsc --noEmit --incremental false` exited 0. An independent in-memory revocation harness passed. Results use the test-only signer and no TV.

**Java security assertions, 2026-11-07:** `node --test tests/uri-security.test.mjs` passed with 22/22 assertions on the Windows host, using the Tizen SDK's OpenJDK 1.8.0_242 and the unchanged harness. This ran over the historical M1 fixture (SHA-256 `8382afd1…`) with the R8 signing reference, not a new package. It verifies the WGT verifier, not the N1, N7 or N13 code; those are covered by the Node results above. Full PKI-chain trust and revocation remain unvalidated.

**N13 location note:** `publisher.ts` matches `40e4f2f` because the fix removed a veto that existed only in uncommitted work. The behavior comes from the policy-first order at `publisher.ts:118-127` plus the BOM rejection at `validation.ts:19`, so losing the `validation.ts` change committed on the checkpoint branch would bring N7 back.

**Audit verdict:** NO-GO for Phase 10 AutoStream implementation; design work only. No confirmed CRITICAL defect. The full report exists only in the audit chat, so the open findings are recorded here.

| ID | Severity | Location | Finding |
|---|---|---|---|
| R2 | HIGH | Repository records | The audit request calls this state "Post-Phase 09C", but no document records Phases 09A–09C or the origin and authorization of `dev-avplay.ts`, `dev-playback.ts`, `dev-movies.ts` and `build-playback-preview.mjs`. This entry records their existence, not an approval |
| A1 | HIGH | `dev-movies.ts:108-110` | No `visibilitychange` cleanup, unlike `LORITVDiagnostic/video.js:323-326` |
| A2 | HIGH | `build-playback-preview.mjs:18-22`, `dev-movies.ts:17` | Preview page does not load `webapis.js`, and native mode is chosen from `tizen` alone |
| A3 | HIGH | `dev-avplay.ts:91` | If `prepareAsync` never settles, `close()` never runs; needs a device test |
| S1 | HIGH | `publisher.ts:55-58` | Sequence and revocations are in memory only, which blocks production |
| N1 | HIGH; FIX VERIFIED, committed on the checkpoint branch | `validation.ts:91-113` | Non-canonical URLs were accepted by validation and `sourceDecision`. They are now rejected, confirmed by Re-Audit 01C. Compatibility limits remain, and AVPlay parsing is unverified |
| A4, A5 | MEDIUM | `dev-avplay.ts:6,53,66-68` | Error detail is discarded; stream completion does not call `stop()` |
| A6 | MEDIUM | `dev-movies.ts:87`, `remote-input.ts:44` | Keys are lost if focus falls outside `host` |
| A7 | MEDIUM | `apps/tv/config.xml:6`, `apps/tv/index.html:6` | AVPlay under the strict production CSP is unverified |
| N3 | MEDIUM | `validation.ts:8,162`, `publisher.ts:125` | 1000 channels plus 500 items do not fit one 2 MiB shard; minimal records reach about 1,100–1,150 |
| N4 | MEDIUM | `publisher.ts:95`, `eligibility.ts:55-85` | Each read reprojects the catalog: 949 ms for 752 records in one PC run; not measured on TV |
| N5 | MEDIUM | `navigation-stack.ts:7,15-17` | Synchronous Back guard does not fit asynchronous player release |
| N6 | MEDIUM | `verify.mjs:12-14,19` | Environment variables can replace the signing reference and still record PASS |
| N13 | MEDIUM; RESOLVED and implemented, committed on the checkpoint branch | `publisher.ts` (now identical to `40e4f2f`), ADR-008 | The pre-policy BOM veto that blocked valid signed revocations was removed. Valid revocations now apply, only BOM content is rejected and LKG stays unchanged. See the [ADR-008 refinement](ARCHITECTURE_DECISIONS.md#adr-008-refinement-revocation-with-rejected-content--2026-11-07) |
| N14 | MEDIUM; OPEN | `publisher.ts:98` | `activate()` has no queue or timeout: a newer revocation gets `ACTIVATION_BUSY` until resent, and a verifier that never settles blocks later activations |
| N15 | LOW; OPEN | `publisher.ts:114` | A read that advances trusted time during signature verification rejects the activation, delaying its revocation until a retry with current time |
| T1 | MEDIUM | `dev-avplay.test.mjs:11-22`, `dev-playback.test.mjs:82-84` | AVPlay mock accepts any state; the native `dev-movies.ts` branch is never run |
| L1 | LOW | `dev-avplay.ts:92-99` | Reports failure if `stop()` throws even when `close()` succeeds |
| L2 | LOW | `provider-transport.ts:121-135` | Body iterator is not explicitly closed on early exit |
| L3 | LOW | `live-m3u.ts:41-42` | Parsing does not check provider revocation status; output is discovery data only |
| L4 | LOW | `dev-movies.ts:97-98` | Media keys are never registered, so these branches may not run on TV |
| U1 | Unverified | `dev-avplay.ts:41` | App timeout equals Samsung's reported 20s default, so errors may race the timer |
| N7 | LOW in Audit 01, called HIGH in the Re-Audit 01C request; FIX VERIFIED, committed on the checkpoint branch | `validation.ts:19` | A leading BOM passed the canonical JSON check. `parseBoundedJson` now rejects it for control, revision, shard and raw provider bytes |
| N8 | LOW | `trusted-state.js:35-47` | Probe does not check `subtle.digest`, which `publisher.ts:8` needs |
| N9 | LOW | `trusted-state.js:24,212` | Work continues after timeout, and Back can leave during a transaction |
| N10 | LOW | `model.ts:67-75`, `refresh.ts:40` | Only `discover` is called; other adapter methods are unused |
| N11 | LOW | `m1.test.mjs:12`, `dom-helper.mjs:35`, `lib.mjs:50` | Weak test title, no guard against dev code in the bundle, tests use built `app.js` without comparing it to source |
| N12 | LOW | `remote-input.ts:14`, `frame.ts:55`, `pc-navigation.ts` | PC shortcut, PC help and an unused file remain |

**Open decision:** Audit S2 is not a defect, because architecture section 15 lists items on profile evidence. The evidence AutoStream must require at Play is still undecided.

**Decisions approved by the user on 2026-11-06:** a minimal online freshness authority, its boundary, and the cold-start and LKG rules. See the [ADR-004/008 refinement](ARCHITECTURE_DECISIONS.md#adr-004008-refinement-online-freshness-authority--2026-11-06). None is implemented. Host, account, cost, algorithm, wire format and key custody remain unapproved.

**Known stale record:** `ROADMAP.md` section "Verified progress and next task" still cites 132/132 and was outside this update. The LAN address at the M3 deployment record below is already in Git history; review it before any publication.

**Next, each needing separate approval:** commit the N1/N7/N13 remediation; address N14 and N15; fix A1, A2, A4, A5, A6, L1 and N5 with stronger tests; then 07D and approved device tests, including A3. No fix, push, TV operation or phase start is authorized by this entry.

## Previous handoff — master roadmap update, 2026-11-05

Documentation only, **READY_FOR_REVIEW**. See the [master delivery sequence](ROADMAP.md#master-delivery-sequence--2026-11-05) for the planning labels and their crosswalk to existing phases. The earlier handoff entries below remain historical. Implementation 05 validated strict typecheck and 132 fixture tests. The trusted-state probe package `c3Wvtu8t9D` is pinned to SHA-256 `02b0ec061cc7efadebaeb0ed3d0a17cc6e3df32179c0257d50f540c2e9dd73a3`. Isolated 07C verification passed ZIP integrity, both RSA-SHA512 signatures and all 15 reference digests. **Next recommended task is 07D, subject to separate approval:** establish applicable Samsung trust anchors, chain and revocation policy, and target DUID authorization. Physical installation and the [device probe](TRUSTED_STATE_TV_PROBE.md) remain separately gated. New product workstreams remain planned.

**Project:** LORI TV (Samsung Tizen + Remote PWA + Manager)  
**Canonical remote:** https://github.com/LorencBzhetaj/tv.git  
**Package:** v3.5 baseline; Phase00 diagnostic and Phase01.5 browser preview checkpoints preserved
**Current agent:** Claude (technical audit 01 and documentation updates)
**Next agent:** Codex or Claude after user review; inspect current files first  
**Current phase:** Phase03A source READY_FOR_REVIEW, not accepted. Phase03 Live TV and Phase04 VOD NOT STARTED.
**Approved scope:** No implementation phase is currently authorized. Older records historical.

## Phase03A final targeted correction — 2026-11-01

This is the latest source record; earlier test counts/PASS/readiness statements are historical. Entry main/a9c80f7,24 paths/statuses/SHA-256 recorded; empty index. Only the explicitly approved revocation-evidence fix, exported-artwork policy, focused tests and necessary existing documentation/manifest were amended. No reset/clean/stash/discard.

- Registry contract remains: a narrow pinned grant can stay revoked while its nonempty revocationRef changes; no other pinned fields may widen/renew. CatalogState now permits such evidence updates only when projecting fully signature/digest/binding-validated activation candidate data. Learned denial is irreversible within this state lifetime. Approved/nonrevoked candidates still conflict with the sticky revoked projection and fail closed. Grant updates commit only after final eligibility/attribution/time checks.
- Reads and rollback retain the latest committed grant evidence. Rollback validates original snapshot schema/bindings BEFORE applying tombstones, so invalid rights cannot be hidden by overlay. A valid old approved or revoked-A snapshot is filtered through committed revoked-B evidence and cannot restore rights or downgrade that evidence. Invalid signature, incomplete transfer or malformed/widened grant cannot learn B. Exact pending-control resume remains strict and learns B only after complete verification.
- exportedPath remains accepted by the Artwork schema but is deliberately ineligible for publication. Only separately authorized URL artwork currently passes the existing mandatory origin/territory/grant gates. No local asset delivery/path permissions or fallback were added; such support requires separate approval.
-13 focused tests appended to tests/content-second-corrections.test.mjs: A->B; A->B with unrelated title update; attempted unrevocation; rollback from old approved/A; interrupted B/exact resume; unauthenticated/tampered B; invalid fields and rollback laundering; exported-path denial; observed expiry across all3 suspended digest stages; revocation during catalog digest; raw JSON empty/trailing/exact bytes; invalid UTF-8 wrapped in otherwise valid JSON plus escaped surrogate semantics; fingerprint maximum/+1. Built-in per-test digest mocks restore in finally/test cleanup; no production digest port introduced.
- Intended inventory145 Node cases /93 core cases; original22 Java assertions/verifier unchanged. Current typecheck, all tests, Java assertions and fingerprint/WebCrypto vectors are NOT EXECUTED. Approved OS sandbox remains unavailable and was not bypassed. Static reasoning and native source/hash/manifest/privacy/whitespace checks do not establish executable PASS.
- Remaining limits: state/tombstones are in-memory; latest evidence means latest verified policy commit, not chronological ordering inferred from reference text. Newly unseen per-use revocations require complete authenticated catalog delivery. Production signature/trust/bootstrap/time/persistence, raw-parser heap/reflection limitations and actual Tizen execution remain separate gates. No new architecture/provider/hosting/TV behavior.
- Production M1-M3/UI/input/focus/navigation/identity/signing, dependencies, diagnostic/preview and M1/M3/R8 packages remain protected. No WGT rebuild/sign, TV commands, staging/commit/push. Final source ready for independent review; executable acceptance BLOCKED. Phase03 Live TV and Phase04 VOD NOT STARTED.
## Historical Phase03A second correction pass — 2026-11-01

Current source evidence supersedes earlier readiness/PASS wording. No executable PASS is claimed for this pass. Entry main/a9c80f7,22 dirty paths/statuses/SHA-256 recorded; empty index. No reset/clean/stash/discard. Existing work amended only for the five authorized findings, test quality and necessary documentation.

- CE-CORR-09: artwork now intersects provider supportedTerritories with the independently pinned artwork grant, including missing/unknown country or restriction denial. Metadata/EPG/playback scopes remain separate.
- CE-CORR-10: SourceObservation now requires a lowercase64-hex representationFingerprint. It is SHA-256 over UTF-8 fixed-order version1 representation fields: exact URL, format, sorted codec set, container, profile, auth/DRM/headers policy. Every technical read recomputes it; observedAt must be at least resolvedAt. URL/media replacement or a newer resolution invalidates earlier observations. Physical evidence remains separate and cannot be renewed merely by technical revalidation. DeviceEvidence stores the digest rather than raw representation URLs. This is an unreleased draft-schema refinement, not production catalog migration or a signing decision.
- Synchronous dependency-free SHA-256 is isolated in src/content/fingerprint.ts because sourceDecision remains synchronous. It is a correlation digest, not authentication/authorization, a signature scheme or secret anonymization. Known vectors, padding boundaries, Unicode and independent WebCrypto comparison tests are authored, NOT EXECUTED; independent algorithm review and sandbox execution are required before acceptance.
- CE-CORR-11: shared validateRecord enforces canonicalId(provenance) for all ten domain record kinds, validateCatalog enforces one global ID set across them, so direct generation/activation cannot skip identity checks. No repair/rewrite. Existing namespace exceptions remain explicit: Provider uses its unique bare registry key; CatalogRevision uses a content digest; CatalogControl uses a policy sequence and has no generic id. Provider IDs/revision hashes/control sequences are distinct schema namespaces. Any provider reusing native IDs across kinds must supply an approved stable namespaced providerRecordId, not an inferred title/URL rule.
- CE-CORR-12: frozen CATALOG_LIMITS and one catalogBudget predicate enforce1000 channels,500 aggregate ContentItem records (movies plus episode content) and1500 combined playable records. Generation and activation both call shared catalog validation; generation also checks its output. Merged providers share the same cap. Season/Episode wrappers do not double-count their ContentItem, while existing byte/node/array bounds still apply. Reaching an individual count ceiling does not waive other caps.
- CE-CORR-13: future untrusted ingress must be bounded raw bytes from a trusted transport/adapter that limits received AND decompressed bytes. parseBoundedJson checks byte limits before UTF-8 decode/JSON.parse, then semantic bounds. Controlled refresh accepts canonical raw JSON bytes with duplicate/noncanonical rejection; existing object responses are a privileged test-only/trusted-adapter port for bounded plain data. Noncanonical real upstream feeds still require separately approved adapters. No provider integration added.
- Resource limitation retained honestly: JSON.parse may allocate before semantic validation; for-in/Reflect.ownKeys and prototype/descriptor operations may allocate or invoke Proxy traps before rejection. No JavaScript object validator provides a hard heap/work/VM ceiling for arbitrary hostile objects, symbols, hidden properties or Proxies. Such code is outside the raw-JSON data contract. Package boundary reflection is likewise a structural check, not a hard memory ceiling. OS isolation remains mandatory; no fragile enumeration workaround or new sandbox claim.
- All19 prior adversarial cases were reviewed. Tests12/18/19 strengthened: raw-response stringify spy with finally restoration; actual systemRefreshPorts.deadline with unresolved controlled adapter, real timeout and late completion; changed URL/new resolution invalidates technical and individual evidence, then requires fresh probe and separately renewed physical evidence. Existing assertion intent for other cases retained. Fixture helper adds fingerprints. Original22 Java assertions/verifier untouched.
-11 new cases in tests/content-second-corrections.test.mjs cover territory matrix, hash vectors/representation changes/time ordering, shared canonical/provenance/global-ID enforcement including freshly test-signed invalid publications, exact/max+1 and merged count budgets, and bounded canonical raw bytes. Intended source inventory132 Node cases /80 Content Engine cases, including the unchanged22 Java assertions inside the existing harness. All are NOT EXECUTED for current source; no compiler, tests, build, SDK verifier or signing code run outside sandbox.
- Protected UI/M1-M3/input/focus/navigation/identity/signing/lockfile/diagnostic/preview/historical WGTs remain unchanged; native read-only hashes/runtime/manifest/privacy/diff checks are reported separately. No TV, provider, infrastructure, workflow, hosting, staging/commit/push. Source READY_FOR_INDEPENDENT_REVIEW; executable acceptance BLOCKED. Phase03 Live TV and Phase04 VOD NOT STARTED.
## Historical Phase03A first correction pass — 2026-11-01

This record supersedes earlier READY_FOR_REVIEW/test PASS wording for the current edited implementation. Historical102/102 and22/22 results below apply to the pre-correction source only.

- User approved CE-CORR-01..08 only, plus focused adversarial tests. Entry main/a9c80f7,21 dirty paths/status/SHA-256 recorded before edits; no reset/clean/stash or unrelated replacement. Original three Content Engine test files and all existing accepted-shell/prerequisite/Java tests retained unchanged. Test fixture helper adds operator evidence representation binding; package script includes the new test file. No dependency/lockfile changes.
- CE-CORR-01: one eligibleProjection now applies separate metadata/EPG/artwork/playback grants on publication, activation and reads, with provider revocation/territory and hierarchical/reference pruning. CE-CORR-03: authorizationVerified includes pinned membership/provenance/provider/source authorization checks; technical states remain separate.
- CE-CORR-02: immutable evaluation snapshots, non-decreasing observed time, and checks immediately before policy/data commits prevent a delayed verification from reversing a later observation. CE-CORR-04: trusted local caller revocations union with authenticated control tombstones; deny wins and persists for this in-memory state lifetime, even when transfer/activation fails. Untrusted adapter data must never supply EvaluationContext. No durable/restart guarantee.
- CE-CORR-05/06: bounded JSON traversal counts escaped UTF-8 bytes before serialization, string4096 UTF-16 units, object2048 properties, array10000 entries, depth32 and100000 nodes; one-array-view byte caps precede package copies/hash operations. Strict own indexed arrays reject holes, extra/hidden/symbol fields, accessors and unexpected prototypes. Future transport must cap received/decompressed bytes before parsing. Arbitrary hostile JavaScript/Proxy execution is not sandboxed by a JSON validator; adapters remain trusted code returning bounded plain data.
- CE-CORR-07: accepted policy sequence/control bytes, pending revision, verified revision and active revision are separate. Only byte-identical accepted control can resume a pending transfer after fresh signature/time/digest/eligibility checks. Completed activation or same-sequence altered control remains replay; new tombstones survive partial failure. Latest accepted lease also bounds LKG reads. CE-CORR-08 rejects aliases colliding with canonical IDs in either input order.
- Individual-source evidence additionally binds the tested URL/format/codecs/container/profile representation. Changing a URL under a stable ID requires new operator individual evidence; profile assessment remains distinct. Controlled fixtures are not real provider or Samsung evidence.
- 19 new tests in apps/tv/tests/content-corrections.test.mjs cover independent metadata/EPG expiry and revocation, hierarchy pruning, suspended-verifier time/expiry/context mutation, authorization pins/membership, late caller revocation, all resource/array guards, exact resume/replay/tombstones, both alias orders, late adapter completion and changed source evidence. Existing102 cases remain present; intended total121 Node cases, including69 core cases and the unchanged22 Java assertions inside the existing harness. These counts are source inventory, not executed PASS.
- Per-use grant revocations remain explicit RightsRecord tombstones in the authenticated catalog, not a new control schema. Once a complete catalog is verified, in-memory grant tombstones overlay subsequent reads, activation and rollback, so metadata/EPG revocation cannot be undone by an older snapshot while unrelated playback stays eligible. Newly unseen grant revocations cannot be learned from a missing shard; provider/source control revocations and already-known grant tombstones still survive transfer failures. Durable restart policy remains unimplemented.
- Execution restriction explicitly preserved: no target-controlled test/build/compiler/signing/SDK code run without the required OS-enforced sandbox. Typecheck,121 tests and22 assertions: NOT EXECUTED for this pass. Final verification must run them in an approved no-network/read-only-source bounded scratch sandbox with privately provisioned trusted fixtures. Native read-only manifest/hash/diff/privacy/runtime checks are separate from execution evidence.
- Production UI/main/input/focus/navigation, identity/config/signing, diagnostic/preview, dependencies and original M1/M3/R8 WGTs remain protected. No build/sign, TV, provider, workflow, hosting, staging, commit or push. Phase03A correction source is ready for independent re-review, but acceptance remains BLOCKED until sandbox validation and review. Phase03 Live TV and Phase04 VOD NOT STARTED.
## Historical Phase 03A core implementation — 2026-10-31

- Entry main/HEAD a9c80f7ef5119330a78a06e8692d5957ffbf0db6, clean tree/index, canonical origin. No existing user changes discarded. Current implementation is not committed or pushed.
- Nine isolated TypeScript modules under apps/tv/src/content implement section15's 13 canonical records, strict bounded schemas/relationships, operator-approved provider/rights registry and compatibility evidence, adapter contracts, stable IDs/aliases/dedup, territory/use/expiry checks, independent playability observations, canonical revision hashing, test-only signer port, monotonic control/revocations, atomic activation/LKG/rollback and bounded refresh orchestration. No import from production main.ts; no runtime UI or playback integration.
- Controlled adapters/data are test-only, use reserved example domains and make no external requests. Rights are pinned independently of adapter output; self-widening grants and fabricated device evidence deny playability. Approved profile evidence is separate from individual-source physical PASS. Local reference publication uses one required catalog shard; production mode is explicitly rejected. This does not select a production signature algorithm, wire envelope, host or real provider.
- Commands: npm --prefix apps/tv run typecheck PASS; npm --prefix apps/tv test PASS 102/102 (45 unchanged public +6 unchanged prerequisite +50 Content Engine +1 strict Java harness). Harness runs positive M1 author/distributor RSA-SHA512 verification and6+7 digests before all22 unchanged Java security assertions. Verifier and assertion source unchanged; certificate continuity/validity dates checked, full PKI chain/revocation not validated. New test:content runs the50 core cases; test:public remains the existing45-test command.
- Static build performed in OS-temporary output, not the ordinary build command which would replace accepted staging. Fresh bundled app.js matches accepted runtime; SDK secure XML/schema, production identity, exact signed seven-file inventory, safe paths and source/package consistency PASS. No historical package rebuilt/resigned. Original M3, M1 and R8 artifacts preserved at their existing paths/hashes.
- M3 SHA-256 033d277b734293e483dc6d53b3b8f9faa7bf463503e7f083ebd6aa7576731e4d; M1 8382afd1b3266330ee6fbe45723fea574e71dc5600a521075abe78d18f63b2ee; R8 526030eeb6c890682af3f84538ab7f321f57ca47b01e68e5c4bca79c9e00ea11. Historical TV results remain historical; no new device or provider PASS claimed.
- Limits: in-memory state/quota/high-watermarks only; production trust/bootstrap/rotation/clock/reset and persistent cache are unimplemented gates. Country/trusted time and approved rights/device evidence are injected trusted inputs, not discovered proof. Exact HTTPS origins, no query/credentials/IP literals/non443; no DNS/redirect/segment network probing. EPG canonical UTC/mapping/expiry is tested; real XMLTV/provider parsing is future Phase03. Adapter operations are contracts; the controlled refresh path consumes complete discovery batches.
- Budgets are local guards/proposed operational targets, not measured hosting guarantees:1000 channels/500 VOD-episodes,2MiB shard/response,256KiB control,2 concurrent providers,2 retries and10-minute run limit. No hosting spend or backend. Deployment50MiB/cache20MiB totals, persistent retention, real bandwidth, TV memory,6h publication/15min polling/revocation latency remain unvalidated. Large catalog feasibility requires legitimate rights and measured provider/host budgets.
- Final checks PASS: manifest76/76,23 Markdown tables,21-file scope/privacy/whitespace,56 protected tracked files and all three historical package hashes. Index empty. Phase03A core READY_FOR_REVIEW, not end-to-end CE-01..16 completion. Next: review this core and resolve production trust/time/persistence/layout gates before separately approved publisher integration. Phase03 Live TV and Phase04 VOD NOT STARTED. No staging/commit/push.

## Historical test reproducibility improvement — 2026-10-31

- Entry main/HEAD5164e0bbffb4159205a06185e164c557b54ec75d, clean index/tree. Fresh GitHub verification previously reproduced runtime but had45 PASS/1 missing-fixture failure. User approved explicit public/security separation with unchanged Java coverage and fixed private fixture trust.
- Commands: test:public runs the45 existing public tests; test:prerequisites runs6 setup-negative/reporting cases; test:security runs the strict private fixture harness; npm test remains strict wildcard complete suite52 Node cases, not a permissive skip. Missing prerequisites report SECURITY ASSERTIONS: NOT EXECUTED with environment guidance and nonzero full-suite result.
- Preflight: original M1 hash8382afd1b3266330ee6fbe45723fea574e71dc5600a521075abe78d18f63b2ee and R8 hash526030eeb6c890682af3f84538ab7f321f57ca47b01e68e5c4bca79c9e00ea11 pinned in test helper; environment chooses absolute paths only, cannot replace trusted hashes. Java/Javac checked. Verified bytes copied into unique OS-temporary workspace; Java classes/negative ZIPs remain there, removed afterward; originals rehashed/read-only. No substitute downloads or new certificates.
- Positive VerifyWgt baseline validates M1 author/distributor signatures,6+7 reference digests, certificate continuity to hash-pinned R8 and validity dates before unchanged VerifyWgtSecurity22 assertions. R8 is a certificate reference, not a claim of complete R8-package cryptographic verification. Full PKI chain trust/revocation not validated. Existing scripts/VerifyWgt.java and tests/VerifyWgtSecurity.java preserved byte-for-byte.
- Isolated clone at approved SHA with reviewed test-only overlays: typecheck PASS; public45/45 PASS; prerequisite6/6 PASS. Missing-fixture npm test:51 PASS/1 expected prerequisite failure, exit1, NOT EXECUTED. Real mismatched M3-as-M1 fixture: exit1 before Java. Trusted original external paths: complete52/52 PASS, zero skips,22/22 Java assertions and positive baseline PASS. Source-controlled runtime untouched; no historical WGT rebuild/sign, TV commands or dependency installation/upgrades in this task.
- README documents private backup/absolute environment paths LORI_TEST_WGT,LORI_SIGNING_REFERENCE,LORI_TIZEN_SDK, fixed pins and result interpretation. No WGT/key/password/signing-profile publication; .gitignore remains unchanged. Setup-negative test bytes are deliberately invalid rejection cases, never alternate signing fixtures.
- Current task files: apps/tv/package.json,README.md,tests/uri-security.test.mjs,tests/security-fixtures.mjs,tests/security-fixtures.test.mjs; docs/HANDOFF.md,PHASE_TRACKER.md,ACCEPTANCE_TESTS.md; PACKAGE_MANIFEST.json. Lockfile/runtime/config/signing untouched. Final76-entry manifest/privacy/scope/hash/whitespace results returned in task report. No staging/commit/push; READY_FOR_REVIEW. Private fixtures/SDK remain required for complete verification; public clone-only results are explicitly partial until provisioned. Phase03A NOT STARTED.

## Historical M4 architecture specification handoff — 2026-10-31

- Preflight main/HEAD7009b81ab23874fc8c7bba0517e1d3c8ddb84af8, empty index;23 known local paths (8 tracked modified,15 untracked) match prior-review hashes and remain byte-preserved. Published M3 checkpoint is documentation only; source checkpoint separately approved before future development.
- Approved GLOBAL, FREE-FIRST/PAID-IF-JUSTIFIED and BROAD policies are specified in ARCHITECTURE section15, the canonical detailed refinement of section13.13 record schemas, stable IDs/aliases, provider contracts, Live/VOD/EPG, eight evidence dimensions, single AVPlay controller/UX, publication/cache/revocation, cost estimates, threats, permissions and phase ownership are covered. No blanket worldwide rights, fake playable entries or guaranteed counts.
- ADR-004/005/008 dated refinements preserve numbering; ADR-007/M3 engine unchanged. No host, named provider or cryptographic scheme selected. Phase02 fixtures/interfaces;03A publisher/Content Engine;03 Live/EPG;04 VOD;06 sports/reliability;08 Manager. M4 is architecture-review workstream only.
- Open gates: per-provider integration/publication rights/territory/evidence thresholds; territory proof; host/account budget/cache behavior; signature algorithm/exact bytes/bootstrap/rotation/clock/reset replay; mandatory/lazy shards and total disk/peak memory. Paid recommendation requires measured material benefit and separate spend/deployment approval. Metadata availability never grants media rights.
- Task files: ARCHITECTURE,ARCHITECTURE_DECISIONS,ROADMAP,PHASE_TRACKER,HANDOFF,ACCEPTANCE_TESTS,PACKAGE_MANIFEST. Existing76 manifest entries retained/refreshed; historical records preserved. Documentation checks: manifest76/76,21 Markdown tables,3 local file references,privacy/scope/whitespace PASS;23 preserved-source hashes PASS. No runtime or provider/device tests performed; those remain PENDING.
- Next: user specification review and unresolved-decision approval, then separate M2/M3 source checkpoint and exact implementation scope. No source/package/workflow/account/provider/hosting/TV/build/sign/stage/commit/push actions. M4 ARCHITECTURE REVIEW READY_FOR_REVIEW; M4 IMPLEMENTATION NOT STARTED.

## Historical M3 final acceptance and checkpoint handoff — 2026-10-31

- User explicitly accepts M3. Production package O12p0Tvvrb, application O12p0Tvvrb.LORITVProduction, version 0.1.0, target Samsung UE50M70HAUXXH / Tizen TV 10.0. M3 COMPLETED for the confirmed navigation/localization/lifecycle-return scope; untested capabilities below are not implied PASS. This record supersedes older M3 review/physical-pending status and dated ADR-007 evidence, without changing its architectural decision.
- User-observed physical PASS: D-pad directions; OK/Enter activation; Back/Return with focus restoration; Menu overlay navigation; Full/Standard views; English/Albanian switching; language persistence after reopening; modal focus trapping; focus/scroll restoration; Samsung Home -> return to LORI TV. Separate repeated/held-key timing, Cancel-first root exit and deliberate Exit/relaunch were not explicitly confirmed in the final acceptance list and remain PENDING.
- One controlled signed M3 build used npm --prefix apps/tv run package (established tz pack-chain), exit 0. Typecheck, all46 Node tests including22 security assertions, static build and verify:stage PASS. There is no generic npm verify script: verify:stage and verify:package are the actual existing commands. verify:package exit0: identity/config/SDK schema/source-content/privacy/path/CRC and exact7-file signed inventory PASS. Author and distributor RSA-SHA512 cryptographic signatures PASS; author6/6 and distributor7/7 reference digests PASS; certificate identity continuity to the hash-pinned R8 reference and validity dates PASS. Full PKI chain trust and revocation were not validated. Five runtime files: app.js,assets/icon.png,boot.css,config.xml,index.html; signature files: author-signature.xml,signature1.xml.
- M3 signed WGT: apps/tv/Build/package/Debug/package.wgt; SHA-256 033d277b734293e483dc6d53b3b8f9faa7bf463503e7f083ebd6aa7576731e4d. M1 rollback: apps/tv/Build/m1-reference/package.wgt; SHA-256 8382afd1b3266330ee6fbe45723fea574e71dc5600a521075abe78d18f63b2ee. Both hashes rechecked unchanged for this documentation closure. Build/package artifacts remain ignored and must not be committed. M1 restores the original boot baseline, not M2/M3 functionality.
- Actual deployment: one tz install --serial=192.168.0.4:26101 --package-path=C:/Users/Public/tv/apps/tv/Build/package/Debug/package.wgt succeeded, exit0. Installer printed O12p0Tvvrb.package; read-only TV applist subsequently confirmed the expected full production application ID, so that installer label is not an authoritative installed identity. Initial tz run --package-id=O12p0Tvvrb.LORITVProduction failed exit1. After read-only investigation and separate approval, tz run --serial=192.168.0.4:26101 --package-id=O12p0Tvvrb succeeded exit0, PID357, debug0. User subsequently confirmed successful physical operation. No rebuild/reinstall was needed to correct launch.
- Identifier handling is operation-specific: this installed tz run succeeded with bare production package ID O12p0Tvvrb. Samsung TV uninstall instead required full application ID despite generic --package-id help: diagnostic uninstall with k5qDkEn7ez failed exit1, was get app info failed; separately approved corrected uninstall with k5qDkEn7ez.LORITVDiagnostic succeeded exit0. Do not generalize run/uninstall identifier semantics or retry automatically. Samsung TV CLI reference: https://developer.samsung.com/smarttv/develop/getting-started/using-sdk/command-line-interface.html .
- Cleanup verified with read-only applist exit0: LORITVDiagnostic / k5qDkEn7ez.LORITVDiagnostic absent; LORI TV / O12p0Tvvrb.LORITVProduction present. Only diagnostic was removed from TV; local diagnostic source, media, signing reference and rollback files remain preserved. No other Samsung application removed.
- Git main remains b0b0e16bf114d7012210e29344fe7d6db872a36b; all30 known dirty paths include preserved M2 app work plus M3 implementation/documentation, not just this documentation update. Nothing staged. Proposed combined M2/M3 source/checkpoint commit: feat(tv): complete phase 02 m3 remote navigation and acceptance; requires separate exact-inventory approval before staging/commit/push.
- Remaining limits: optional media/color/Menu hardware keys not registered or certified; no tv.inputdevice privilege; physical repeat/rapid-input calibration, long-run memory/soak, quantified overscan/readability, Cancel-first exit and deliberate Exit/relaunch PENDING. Real nested routes and Player release integration remain future work; generic contracts have unit evidence only. No AVPlay or real Content Engine in production. Closed Phase00 playback evidence is not production playback acceptance.
- M4 is ready only for a separately authorized architecture and requirements review against existing plans. M4–M6 NOT STARTED. No production routing/catalog implementation, providers, workflows, hosting or new infrastructure is authorized. Current task updates only existing documentation and manifest; no TV commands or app changes.

## Historical M3 implementation handoff — 2026-10-30

### Entry and preservation

- Verified main, local HEAD/tracking origin/main/live remote b0b0e16bf114d7012210e29344fe7d6db872a36b; no staged files. Existing eight modified +eight untracked app files all matched previously saved SHA-256 snapshot at Build/m2-checkpoint-source-snapshot.json. No unexplained changes. All16 originals additionally copied under ignored Build/m3-entry-* before editing. M2 source is not silently reset or treated as committed.
- New M3 files only: src/input/{remote-input,tizen-keys}.ts, src/focus/focus-manager.ts, src/navigation/navigation-stack.ts; tests/{remote-input,focus-manager,navigation-stack}.test.mjs. Existing M2 files extended: src/frame.ts,src/locales.ts,src/boot.css,tests/dom-helper.mjs,README.md. Remaining11 of16 M2 entry files untouched. Documentation changes: ARCHITECTURE,ARCHITECTURE_DECISIONS,HANDOFF,PHASE_TRACKER,ACCEPTANCE_TESTS,ROADMAP,PACKAGE_MANIFEST. No config, identity, branding, package-lock, signing or protected diagnostic/preview changes.

### Implemented responsibilities

- remote-input: one guarded/disposable keydown/keyup owner per root, semantic action normalization, keyup release, same-event/held/reentrant activation suppression,100ms direction-repeat throttle, blur/visibility reset. Ownership predicate runs before suppression so unowned editing/media repeat retains browser behavior. PC Escape/Backspace normalize Back outside editing; mandatory TV Left37/Up38/Right39/Down40/Enter13/Back10009 covered by unit tests only. Menu/ContextMenu and named media/colors normalize; frame deliberately leaves unconsumed media/colors unhandled. No default interception of OS Home/volume/power.
- tizen-keys: minimal local structural API shape; no new external typings. Installed TV10 platform WIDL did not contain TVInputDevice declarations; installed simulator ripple.js has input methods but stub codes differ (e.g. Back0) and were not adopted as physical evidence. Official Samsung remote/API references establish mandatory codes and optional privilege requirements. Startup makes no optional query/registration calls and adds no tv.inputdevice privilege. Mock-tested explicit opt-in discovery/registration is bounded, supported-name allowlisted and rejects mandatory/code collisions, handles missing API/security errors and unregisters only successes. Explicit Exit confirmation calls isolated getCurrentApplication().exit(); absent/failed PC platform leaves localized cancelable error. No actual TV API invoked by development tools.
- focus-manager: explicit stable-ID region graph, dynamic remembered content anchors (no geometry), one logical/DOM target, eligibility filtering, deterministic fallback and bounded scopes. Missing/disabled/hidden/inert/disconnected targets skipped. Initial Home target first enabled hero action (Display settings), Menu fallback. Header Down and sidebar Home Right restore content anchor; boundaries clamp. Mutation/visibility reconcile removes stale focus. Snapshots retain named scroller offsets; restore exact visible position, native nearest-scroll only clamps changed/hidden content with focus-ring space.8 nested scopes,32 registered scopes,256 nodes/scope; clear/dispose available.
- frame integration: retains M2 semantic construction/textContent, tokens, layout, EN/SQ and storage. Remote OK on existing View/Language select presentation opens app-owned localized option dialogs, current value marked separately from focus. Pointer and change-event persistence remain; old PC adapter kept unmodified but not imported/executed. Modal backgrounds inert; nested scope manager tested; return closes top scope only. Native text editing and composition retain their defaults. No new content screens or UI redesign.
- navigation-stack: immutable-cloned screen/focus/scroll/state entries, maximum32; rejects overflow, keeps Home root and exact origins. Back priority modal -> Menu -> history -> Cancel-first root exit confirmation. Key repeat +450ms Back burst guard and synchronous transaction guard prevent cascades; failed restoration rolls history back. Reentrant pop/push rejected during a transition. Current production frame still Home-only; nested screen restoration is exercised with unit fixtures, not a new catalog/router. Future Player cannot leave via push/pop/replace/Back until injected release guard acknowledges Stop/Close. No player/controller/AVPlay implementation, mini-player or background playback.

### Actual validation

- npm --prefix apps/tv run typecheck, run build, test, run verify:stage: PASS. Node total46 =18 existing +28 M3 (11 input/adapter,8 focus,9 navigation/integration). All existing M1/M2 assertions retained;22 Java XMLDSig URI/archive/tamper assertions PASS against preserved M1 fixture. No permissive verification change.
- Stress:1000 input actions with duplicate/repeat attempts yield exactly1000 released activations;1000 seeded graph/modal/disappearance actions keep one eligible focus;1000 seeded history actions keep bounded intact root/origin.50 input-owner install/dispose cycles remove all listeners and reject a second owner. Pure-unit/fake-clock/DOM-double evidence is distinct from native hardware.
- Browser:12 cases =Full/Standard ×EN/SQ ×1280x720,1920x1080,425x612. Startup persistence/hero focus, explicit graph movement, Menu trap/close, option-dialog selection marker/Tab trap/Escape restoration with exact main scroll, footer clearance and no horizontal overflow PASS. Minimum ring/footer clearance28.17px. Additional keyboard-only EN->SQ selection, Standard sidebar transitions, remembered content anchor, ContextMenu action, root Cancel default, rapid Back coalescing and safe unavailable PC exit PASS. No console warnings/errors observed. Nested graph/history is unit-tested; real content routes have not been implemented or browser-tested.
- One initial new-test failure was Node strip-only incompatibility with TypeScript parameter properties; replaced with ordinary private fields, rerun PASS. No added loader/dependency or weakened assertion. Original M2 tests also continue to check native change compatibility and F exclusion.
- Current staging contains same five runtime files +SDK YAML; source hashes/path/inventory and installed SDK XML schema PASS. No privileges or external origins added. Bundle-size/performance measurements are not physical-TV benchmarks. No new signed WGT or signing cycle. M1 ignored rollback Build/m1-reference/package.wgt remains SHA-2568382afd1b3266330ee6fbe45723fea574e71dc5600a521075abe78d18f63b2ee; never rebuilt/resigned. Historical M1 signature PASS is not M3 signing evidence; no full PKI chain/revocation claim.
- Local PC preview remains http://127.0.0.1:4174 via existing explicit loopback server. Ignored evidence: Build/m3-browser-evidence.json (12 cases),Build/m3-language-dialog.png. Viewport reset, Full View/EN left for review. Privacy/manifest checks run against final files, planning inventory remains76 entries. No credentials/certificates/private SDK/generated output staged; index remains empty.

### Remaining limits and physical Samsung plan (NOT AUTHORIZED NOW)

- M3 local automation PASS / READY_FOR_REVIEW, not user acceptance or physical remote PASS. M4–M6 NOT STARTED; Content Engine NOT IMPLEMENTED. Optional key support not tested on hardware and not registered; Menu has on-screen path, media/colors no playback consumer.100ms repeat/450ms Back guard require real-device calibration. Samsung long-Return forces platform termination and cannot be promised blockable; no long-Return registration. Blur/visibility restoration and explicit Exit API need physical evidence.
- After separate approval only: preserve rollback; one controlled signed M3 package, strict content/config/schema/privacy/author+distributor/digest/continuity verification; then separately approved correct-TV connect/install/launch. Do not reuse old signed M1 WGT as M3 evidence.
- User physically tests short D-pad/OK/Return from Home/each preference/Menu in both modes and EN/SQ; dialog current-value focus, arrow choice/OK commit, Cancel/Back invoker+scroll restoration; root Cancel-first confirmation and repeated/held keys without unintended cascading. Check all controls and focus rings above footer/within overscan. OS Home/volume remain OS-owned; return restores valid focus; test explicit Exit once only after safe confirmation. Optional Menu/media/colors only if a future demonstrated requirement adds approved privilege/registration and device advertises them. No playback tests or source integrations in M3.
- Record per-subtest physical PASS/PENDING/FAIL from user/device evidence; no automatic retries/deploy loops. Keep closed R6/R8 playback tests closed. Next gate is user review of this implementation, not an automatic commit or M4 start.

Samsung API references: https://developer.samsung.com/smarttv/develop/guides/user-interaction/remote-control.html ; https://developer.samsung.com/smarttv/develop/api-references/tizen-web-device-api-references/tvinputdevice-api.html ; https://developer.samsung.com/smarttv/develop/guides/fundamentals/terminating-applications.html . API documentation is not physical remote proof.

## M2 closure and M3 review handoff — 2026-10-29

### M2 accepted result

- User explicitly approved the visual direction in the finalization request. All final mandatory local gates PASS; M2 COMPLETED for its PC frame/design/localization scope. Physical Samsung safe area, readability and M3 remote handling remain PENDING. M1 remains accepted/published at e22400d926d015061ea1805bed293925930e4691. M2 Git checkpoint is not authorized by this task.
- Footer investigation found NO overlap bug. Main scroll region bottom equals footer top; footer occupies its own CSS Grid row. The initial partially visible preferences panel is below the scroll fold, not hidden by an overlapping footer. No UI/CSS/runtime correction was needed, preserving approved tokens and functionality.
- Browser matrix: 12 cases (Full/Standard × EN/SQ ×1280x720,1920x1080,425x612) PASS. Arrow from Menu reaches Display settings; Enter focuses View mode, Tab reaches Language; native select arrows retain option selection behavior. Both selects remain fully reachable and focused Language outline stays above main/footer boundary. Minimum measured outline clearance28.17px; no horizontal document/main overflow. Six Full-mode Menu/Escape cases restored the Menu invoker and exact content scroll. Standard Mode retains persistent navigation. EN/SQ + view preferences survive reload; safe fallback/storage negatives covered by Node tests. This is PC evidence, not physical remote validation or an arrow-only TV select guarantee.
- One justified final static build (not WGT packaging/resigning) reproduced unchanged five-file runtime inventory. Commands typecheck, build, test, verify:stage all exit0. Exact counts:18 Node tests PASS, including the unchanged22 Java URI/archive/tamper assertions; no assertions removed/weakened. XML/SDK schema, relative paths, exact staging bytes/inventory and original identity/branding/CSP PASS. No new signed M2 WGT exists; no chain/revocation trust claim.
- M1 rollback apps/tv/Build/m1-reference/package.wgt remains unchanged SHA-2568382afd1b3266330ee6fbe45723fea574e71dc5600a521075abe78d18f63b2ee. No diagnostic/Phase01.5 preview, SDK, certificates, privileges, dependencies or app source changed during finalization. Current task changes only HANDOFF, PHASE_TRACKER, ACCEPTANCE_TESTS, ROADMAP and PACKAGE_MANIFEST; prior M2 implementation remains uncommitted.
- Console errors/warnings observed:0. Ignored local evidence: Build/m2-footer-evidence.json (12 measurements), Build/m2-final-footer-full-en.png and Build/m2-final-footer-standard-sq.png. Server remains loopback http://127.0.0.1:4174; Display settings or keyboard Tab exposes controls below the fold. User viewport override restored. Manifest retains76 planning entries, all final checksums refreshed/validated; source/privacy/scope checks exclude generated artifacts/private signing material.

### Proposed M3 architecture — NOT IMPLEMENTED / approval required

Goal: replace the temporary PC DOM-order adapter with one local vanilla-TypeScript input/focus/navigation system; no library/runtime dependency, provider, Content Engine, media source, AVPlay or actual playback. ADR-007 stays evidence-gated; this is a proposed implementation, not physical acceptance.

1. Input boundary: one installed/disposable keydown/keyup owner converts PC keys and Samsung mandatory codes (Left37,Up38,Right39,Down40,Enter13,Back10009) to typed actions. Preserve browser/OS-owned Home, volume and power. Deduplicate Enter/native click activation; do not handle the same event in component and global listeners. Recognized, owned Back is consumed before browser/default exit; editing Backspace remains editing. Clear held-key state on blur/visibility changes.
2. Capability adapter: mandatory keys need no registration. Feature-detect tizen.tvinputdevice; getSupportedKeys and register only the intersection of supported names with an explicit optional Menu/media/color allowlist, once, with bounded errors and cleanup of keys actually registered. Missing API/privilege/key must not disable arrows/OK/Back. Menu action always has an on-screen path; physical Menu is not assumed to exist or be app-owned. Play/Pause emits a typed capability-gated action only when a future consumer exists, otherwise harmlessly ignored; no fake player. Do not register OS Home/volume/power.
3. Proposed permission gate: optional key enumeration/registration requires ONLY http://tizen.org/privilege/tv.inputdevice. User must approve this with M3; no config change now. Verifier must then explicitly allow this single privilege and keep all other privilege/origin/schema/source checks strict; no generic bypass. Mandatory-key-only operation remains usable if optional registration fails. Configured API version, identity, signing profile and five-file package inventory remain unchanged.
4. Focus manager: local registry of stable screen/region/node IDs, explicit Up/Down/Left/Right neighbors and remembered region anchors. No geometry search or framework. Disabled/hidden/inert/disconnected targets are ineligible; find next explicit eligible neighbor, nearest surviving registered sibling, owning region fallback, then Menu. Atomic DOM update/registration before restoration; no polling/retry loops. One logical/DOM focus, selection styled separately. Home initial focus follows approved first enabled hero action (currently Display settings); missing content falls back to Menu. Header Down restores content anchor; content Up reaches header; Standard content Left enters active sidebar; Full content Left reaches Menu, OK opens overlay. Regions clamp by default; only modal Tab wraps.
5. Modal scopes: store invoker ID and each scroller offset; push active scope, inert background, focus current choice or Cancel/Deny. Back/Escape pops only top scope and restores valid invoker+scroll; no background activation. Preserve blue outline/halo, reserved ring space and reduced motion. Recommended M3 native-select strategy for review: replace only View/Language native popup interaction with app-owned accessible option dialogs using the same rows/tokens/resources, so arrows/OK/Back are deterministic on TV; no cosmetic redesign. No production focus test relies solely on a fake DOM.
6. Navigation/back stack: pure bounded screen+focus+scroll snapshots with explicit push/pop/replace. Home remains cold-start; no deep route restored on reboot. Back priority: editing/option popup -> top modal -> Menu overlay -> nested history -> root Exit confirmation (Cancel default). No automatic app exit. Only deliberate confirmation may invoke an injected platform-exit hook, mocked in PC tests. No player/session branch implemented now; preserve the later approved direct-immersive OK/Back and Stop/Close barrier contract without simulating it.
7. Repeat/reentrancy: keyup-bound activation token and event.repeat suppression for OK/Menu/Back, one in-flight transition; coalesce bursts. Preview450ms Back guard is an initial candidate, not validated TV timing. Directional repeats use an injected monotonic clock and bounded throttle, tuned later on TV; no repeated action queue growth. Failed/missing targets yield deterministic fallback and bounded non-sensitive diagnostics. Lifecycle restore is focus-only; no media lifecycle work.
8. Nested screens are tested through synthetic fixtures and generic stack contracts; M3 does not implement catalog/profile/Favorites content routes. Integrate only the existing Home/frame/preferences/Menu. No hidden full-shell or playback implementation.

Samsung reference evidence reviewed2026-10-29: Remote Control key-code guide https://developer.samsung.com/smarttv/develop/guides/user-interaction/remote-control.html and TVInputDevice API https://developer.samsung.com/smarttv/develop/api-references/tizen-web-device-api-references/tvinputdevice-api.html. The latter documents mandatory keys excluded from registration/getSupportedKeys and the public tv.inputdevice privilege. These establish API contracts, not verified support of optional keys on this physical remote.

### M3 implementation sequence and exact proposed file scope

After separate approval, proceed in this order; no files below have been created by this plan:

| Step | Proposed files | Responsibility |
|---|---|---|
| 1 | apps/tv/src/input/remote-input.ts; apps/tv/tests/remote-input.test.mjs | Typed mandatory/PC mapping, repeat/reentrancy/keyup policy with fake clock |
| 2 | apps/tv/src/input/tizen-keys.ts | Local minimal API types, supported optional-key discovery/registration/disposal; no external Tizen type package |
| 3 | apps/tv/src/focus/focus-manager.ts; apps/tv/tests/focus-manager.test.mjs | Explicit graph, scope stack, eligible targets, focus/scroll and removal fallback |
| 4 | apps/tv/src/navigation/navigation-stack.ts; apps/tv/tests/navigation-stack.test.mjs | Bounded generic history, nested fixture origins, root exit request, atomic Back |
| 5 | apps/tv/src/frame.ts; apps/tv/src/main.ts; apps/tv/src/pc-navigation.ts | Wire one input owner, stable control IDs/scopes, remove/replace temporary adapter; existing frame preserved |
| 6 | apps/tv/src/locales.ts; apps/tv/src/boot.css; apps/tv/tests/dom-helper.mjs; apps/tv/tests/m2.test.mjs | Localized option/exit dialogs if approved, scroll-padding/margin/ring safety, regression adapters |
| 7 | apps/tv/config.xml; apps/tv/scripts/verify-xml-package.ps1; apps/tv/tests/m1.test.mjs | Conditional tv.inputdevice privilege ONLY after approval; exact verifier/identity-security expectations retained |
| 8 | apps/tv/README.md; docs/ARCHITECTURE_DECISIONS.md; docs/ACCEPTANCE_TESTS.md; docs/PHASE_TRACKER.md; docs/HANDOFF.md; docs/ROADMAP.md; PACKAGE_MANIFEST.json | Commands, ADR-007 proposed/evidence status, test records and milestone gate |

Seven proposed new files (four runtime modules, three test files); modify only named existing paths. No new framework, shared packages, workflows, hosting, catalogs, media or production-route scaffolding. package.json/lock/build/signing scripts and assets need no changes by default. If a further file becomes necessary, report scope change first. New runtime modules bundle into existing app.js; no package inventory expansion.

### M3 test strategy, risks and approval gate

- Automated unit cases: all four mandatory directions; PC and Samsung OK/Back; unknown keys; optional API absent/throws/partial registration; duplicate keydown/click; held OK and Back; keyup loss; bounded directional repeat with fake clock. Assert no unowned OS key interception or action while inactive.
- Focus cases: every graph edge/region boundary, initial and return focus, Full/Standard + EN/SQ, modal trap and nested scopes, disabled/hidden/inert/removed targets, no eligible target fallback, locale/view mutation, exact scroll offsets, ring clearance after auto-scroll. Test native editing exclusion or approved option-dialog replacement explicitly.
- Navigation cases: synthetic3-level history, Back from leaf to exact origin, Menu dismissal before history, root Cancel restores invoker, explicit exit hook fires once, rapid/held repeated Back does not cascade. Run at least1000 seeded actions with invariants (one eligible focus, no background activation, bounded stack/log counts), repeated mount/dispose cycles show no duplicate listeners/registrations.
- Real browser (separate evidence): arrows/OK/Tab/Back without mouse in both modes/languages, stacked modal/option dismissal, disappearance fallback, nested fixture history, long navigation, footer/focus bounds at1280x720,1920x1080 and narrow PC window, zero console errors. Existing18 M2/M1 tests and22 signature-security assertions must remain PASS; add focused tests without changing earlier evidence into device PASS.
- Real Samsung TV (PENDING, later separately approved build/deployment): confirm actual input names/codes and supported optional list; one controlled signed package verified before install. User physically exercises D-pad/OK/Return, repeated Back, held arrows, Menu equivalent, focus reachability/overscan/readability and return from OS Home; optional media/colors only when advertised. No need to repeat closed R6/R8 playback tests; no playback integration in M3.
- Main risks: optional Menu/media differences; native select/IME focus ownership; lost keyup; duplicate native activation; changing DOM invalidating anchors; too-fast repeat; scroll clamping when content shrinks; schema/privacy regression when adding privilege. Mitigate with explicit capability/action ownership, scoped dialogs, deterministic fallback, fake-clock tests, narrow permission checks and later real-device evidence.
- Approval decisions: accept explicit custom graph/stack approach for ADR-007 implementation (device evidence still pending); approve minimum tv.inputdevice permission and exact verifier expectation; approve option-dialog replacement for predictable TV controls; approve M3 source scope only. M2 Git checkpoint and any Samsung deployment remain separate approvals. M3–M6 NOT STARTED; Content Engine NOT IMPLEMENTED. STOP for review.

## M2 production frame handoff — 2026-10-29

- Entry verified main, local HEAD/tracking origin/main and live remote all e22400d926d015061ea1805bed293925930e4691; clean tree. M1 source/tests/toolchain present. Diagnostic, approved Phase01.5 preview, allocated production identity O12p0Tvvrb.LORITVProduction, icon, privileges and signing config unchanged. FREE-FIRST architecture untouched. User explicitly authorized M2 only; earlier M1-only ROADMAP authorization is historical.
- Implemented src/{frame,locales,preferences,pc-navigation}.ts with minimal main bootstrap and semantic DOM construction/textContent, no innerHTML. CSS retains navy #07101e, primary #1672ed, focus #48a9ff, Arial/Helvetica, approved type/spacing/radii, local branding. Primary/selected text uses white (contrast 4.50:1); normal text remains #f1f6ff. Design detector's Arial warning deliberately overridden by approved font specification; raw source index links generated CSS, so linked-style scan is incomplete. Manual browser/contrast checks supplied actual evidence.
- Home-only startup frame; Full View defaults on. Menu opens modal navigation with inert background, visible focus, trapped Tab and close/Back invoker+scroll restoration. Standard View exposes persistent sidebar; navigation labels present, future destinations disabled with a reason. Settings action scrolls/focuses local Display & language controls, not a route. No catalog cards, real profiles/Favorites, history, geometric/production focus engine or player.
- EN default, SQ selectable; complete equal-key resources cover runtime UI/title/status/accessibility strings. Known missing translation falls back to English, unknown key visibly brackets key and is inserted as text. Region/timezone not inferred. Validated localStorage key lori-tv.preferences.v1; corrupt values safely default, blocked storage allows session-only settings with localized warning after failed save. View/language changes retain nodes/focus/scroll.
- Frame fills actual viewport; design units scale from actual width/height versus 1600x900 reference, no fixed-resolution canvas/transform. Safe area rounds outward (48 at1600x900,58 at1920x1080,39 at1280x720), minimum16 for narrow PC windows. Narrow reflow and bounded scroll regions preserve reachability; 0.65 type-scale floor is a PC readability accommodation, not Samsung validation. Full View is independent of future video fullscreen and browser F11; no Fullscreen API used.
- pc-navigation.ts is a clearly isolated temporary PC DOM-order adapter: arrows/Enter/browser Tab, Escape or non-editing Backspace dismisses overlay; F toggles outside inputs/selects/dialogs. Native select keyboard behavior remains native. M3 must replace this with approved deterministic region/remote focus; no Samsung media/Back key registration or exit/lifecycle logic implemented.
- Commands: npm --prefix apps/tv run typecheck, run build, test, run verify:stage — PASS. 18 Node tests: original 7 boot/path/identity/source checks adapted to the new DOM plus 10 M2 cases and existing Java security suite (22 assertions). DOM-double tests assert state, not physical layout. Fresh clone requires existing ignored M1 and R8 fixtures for Java regression; test accepts explicit LORI_TEST_WGT override. Java temporary attack ZIPs remain beside the ignored fixture.
- No new signed M2 WGT produced. Current five-runtime-file staging plus SDK YAML passes source hashes/inventory/path checks and secure installed SDK schema, same application identity/CSP with no privileges/origins. M1 WGT preserved at ignored apps/tv/Build/m1-reference/package.wgt; unchanged SHA-256 8382afd1b3266330ee6fbe45723fea574e71dc5600a521075abe78d18f63b2ee. Its historical signature PASS is not M2 signing evidence; no full PKI chain/revocation claim.
- Browser checks: Full/Standard EN/SQ, reload persistence, modal inert/arrow/Tab/Escape behavior, F select exclusion, invoker/scroll restoration; actual viewport1280x720,1600x900,1920x1080 and390x844 narrow Standard adaptation. No horizontal document/main overflow in checked layouts; no console warning/error observed. Native selectors may scroll themselves into view, as expected. No physical TV acceptance claimed; all controls remain scroll-reachable.
- Local server npm --prefix apps/tv run preview at http://127.0.0.1:4174 (loopback only, explicit runtime allowlist); four public runtime URLs 200; six config/private/traversal/WGT URLs rejected404. No remote media/API dependencies. Screenshots ignored locally: Build/m2-full-en.png and Build/m2-standard-sq.png at1280x720. apps/tv/README.md contains exact commands, artifact prerequisite, controls and differences from preview. Temporary reference-preview server stopped; production PC preview left running for review.
- Differences intentionally limited by M2: content rails/details/player and fake catalog/artwork omitted; honest empty-state copy and inline display/language controls replace later screens. No prototype monolith/global geometry/simulated player/unsafe HTML copied. Narrow layout reflows instead of scaling a fixed prototype canvas. Existing approved preview remains unchanged.
- Scope/privacy/manifest checks: planning manifest remains 76 existing documentation/branding entries; application source excluded by established convention and tracked through Git. No dependencies installed, package-lock unchanged, no new permissions/origins, SDK/certificates untouched. Generated Build/node_modules/WGT/screenshots ignored. No commit or push. M2 READY_FOR_REVIEW, not COMPLETED; user visual approval required. M3–M6 NOT STARTED; Content Engine NOT IMPLEMENTED. TV overscan/readability, real remote focus/lifecycle and later routing/player still pending.

## Approved M1 Git checkpoint — 2026-10-29

- User accepted M1 for checkpoint conditional on final verification; all mandatory checks now PASS. M1 COMPLETED within identity/toolchain scope only. Branch main and fetched origin/main both at approved base 2e98a3c450bddc0c1ae490f4c5c3fdc657debe4f before checkpoint. Intended commit: feat(tv): complete phase 02 m1 production toolchain. Final commit/remote SHA will be reported after push; no follow-up documentation commit needed.
- Final commands: npm --prefix apps/tv run typecheck; run build; test; run verify:stage; run verify:package — all exit 0. Original signed Debug artifacts copied to ignored Build/checkpoint-preservation-* before standard build cleared generated staging, then restored byte-for-byte. All five runtime inventory hashes reproduced identically. No signed package rebuild/resigning occurred.
- All 8 tests PASS, including 22 Java URI/archive/tamper assertions. Installed SDK secure XML/schema, package identity O12p0Tvvrb.LORITVProduction, inventory/path/content/CSP checks PASS. Java 8 XMLDSig author/distributor RSA-SHA512 cryptographic signatures PASS; all 6 author and 7 distributor Reference digests PASS; certificate identity continuity to hash-pinned R8 and current leaf validity dates PASS. No full PKI chain trust/revocation validation. WGT SHA-256 unchanged: 8382afd1b3266330ee6fbe45723fea574e71dc5600a521075abe78d18f63b2ee.
- Approved inventory: 18 source/config/asset/toolchain/test files in apps/tv; .gitignore; docs/HANDOFF.md, docs/PHASE_TRACKER.md, docs/ROADMAP.md; PACKAGE_MANIFEST.json (23 files). Planning manifest retains its 76-entry documentation/branding scope, excluding application source as established; Git tracks approved app sources separately. Generated output, WGTs/rollback copies, node_modules, private scaffold and signing material excluded. Diagnostic/preview and FREE-FIRST architecture untouched.
- Limitations: production TV boot/accessibility not physically validated. URI-security test and package checks require the existing local SDK, signed M1 WGT and hash-pinned R8 baseline (ignored artifacts); a fresh clone must provision approved local artifacts before these checks. Static boot build/typecheck do not require signing. No real media/network or production shell interaction implemented.
- M2–M6 NOT STARTED; Content Engine NOT IMPLEMENTED. No TV connection, install or launch; no hosting/workflows or certificate changes. Next action requires separate M2 authorization. Older READY_FOR_REVIEW/blocker records below retain historical evidence and are superseded by this accepted M1 checkpoint record.

## M1 final reference-URI verification — 2026-10-29

- Current result: M1 technical verification PASS, READY_FOR_REVIEW; not user acceptance or permission to commit/deploy/start M2. Main baseline remains 2e98a3c450bddc0c1ae490f4c5c3fdc657debe4f; production O12p0Tvvrb.LORITVProduction. Older blocker records below are historical and resolved.
- Exact author references in signed order: assets%2Ficon.png; app.js; boot.css; config.xml; index.html; #prop. Distributor: same five file references; author-signature.xml; #prop. All file references relative, no other percent encoding, duplicates or unexpected targets. Only nested asset separator is encoded consistently in both signatures. Fragment #prop declares http://www.w3.org/2006/12/xml-c14n11; file references have no transforms. SDK URI encoding was compared literally to ZIP names by the earlier verifier, causing the mismatch.
- Resolver uses java.net.URI without changing SignedInfo/XML: only relative ASCII allowlisted paths and single %2F/%2f separator decoding accepted. Absolute/authority/query/fragment file URIs, invalid escapes, backslashes, encoded traversal, double encoding, dot/empty segments, non-ASCII aliases and unexpected/missing ZIP targets rejected. Canonical targets tracked uniquely; exact ASCII inventory rejects case/Unicode aliases and duplicate ZIP names. Every required file exactly once plus exactly one #prop; only registered unique #prop delegates to standard dereferencer. Canonical XML 1.1 added only for #prop, matching signed SDK metadata; other strict transform/algorithm gates preserved.
- Existing WGT verification command npm --prefix apps/tv run verify:package exited 0. Java 8 XMLDSig provider XMLDSig cryptographically validated RSA-SHA512 SignedInfo/SignatureValue independently for author and distributor, all 6 author references (5 files + properties), all 7 distributor references (6 files + properties), then aggregate validation. Both leaf certificates match hash-pinned trusted R8 baseline byte-for-byte and pass validity-date checks. Package identity/config/schema/source inventory/privacy and archive CRC checks PASS. No general certificate-chain trust-anchor or revocation validation performed; those remain outside this verification scope.
- Regression: strict typecheck PASS, original seven tests PASS, new Java security suite PASS (22 assertions inside eighth Node test). Covers valid plain/encoded paths, canonical duplicate, encoded/plain traversal, double encoding, slash/backslash ambiguity, external/absolute/query/empty/malformed URI, case/Unicode alias, missing/unexpected ZIP target/inventory and tampered runtime digest. Temporary adversarial ZIP copies created/deleted only under ignored Build; original WGT read-only. Stage runtime/source hashes and XML schema PASS. Security tests compile using existing Java 8; no provider installed.
- WGT SHA-256 before/after unchanged: 8382afd1b3266330ee6fbe45723fea574e71dc5600a521075abe78d18f63b2ee. No rebuild/resign, TV contact, certificate/SDK changes, commit/push. Diagnostic/preview unchanged. Manifest 76-entry planning scope retained; all final hashes refreshed/validated. Full reproducibility across independent builds, real-browser accessibility and production TV boot remain untested; no device acceptance inferred.
- Current task changes only VerifyWgt.java, tests/VerifyWgtSecurity.java, tests/uri-security.test.mjs and necessary handoff/tracker/roadmap/manifest. Full original M1 work remains uncommitted. M2–M6 NOT STARTED, Content Engine NOT IMPLEMENTED. Await user review and separate checkpoint approval.

## M1 approved algorithm/staging resolution — 2026-10-29

- Preflight main/HEAD unchanged at approved baseline; original WGT SHA-256 before/after remains 8382afd1b3266330ee6fbe45723fea574e71dc5600a521075abe78d18f63b2ee. No rebuild, resign, TV contact, SDK/certificate changes, commit or push.
- Both SDK signatures use http://www.w3.org/2001/04/xmldsig-more#rsa-sha512; all Reference digests use http://www.w3.org/2001/04/xmlenc#sha512. W3C XML Signature 1.1 sections 6.2/6.4.2 document these URIs (https://www.w3.org/TR/xmldsig-core1/). Original SHA256-only algorithm gate caused rejection, not evidence of invalid cryptography.
- VerifyWgt now explicitly allows only RSA-SHA256/RSA-SHA512 signature URIs and SHA256/SHA512 digest URIs. Java 8 compiles and its DOM XMLDSig provider unmarshals RSA-SHA512; full cryptographic compatibility is NOT yet established because reference checking stops first. Secure XML parsing, secureValidation, strict transforms/reference coverage, byte-identical baseline certificate comparison and validity dates remain enforced. SignatureValue and each Reference now have explicit independent validation calls, followed by aggregate validation, but these were not reached.
- One verification run: package/config/schema/path/inventory checks PASS, then STOP at Unexpected/duplicate file digest. Read-only inspection identifies author/distributor Reference URI assets%2Ficon.png; exact archive entry is assets/icon.png. Current strict URI lookup treats them as different. No URI normalization/fallback was added; no verification retry. Author certificate continuity and dates passed before this gate; distributor continuity/dates and both signatures/all reference digests remain UNVERIFIED. Archive CRC pass precedes this gate. No certificate-chain trust or revocation audit performed.
- Debug directory created 2026-10-28 00:43:58 in local filesystem timestamps, matching the recorded single SDK pack-chain run. Exact files: Debug/package.wgt and Debug/projects/package/{app.js,boot.css,config.xml,index.html,assets/icon.png}. Copies are byte-identical to runtime staging, with no private keys, certificates, logs or source maps among loose artifacts. WGT contains only five runtime files plus public author/distributor signature XML; no Debug entries, private material or SDK metadata.
- Staging verifier now distinguishes the original six staging inputs from this exact optional six-file SDK output set. Any additional/missing file, symlink or changed intermediate runtime byte still fails; WGT inventory verification remains unchanged. No arbitrary Debug contents allowed. Package signature verification remains separately mandatory.
- Regression: strict typecheck PASS; all seven tests PASS; runtime hash/source consistency PASS; secure XML/installed SDK schema PASS; seven-file WGT inventory/path/config/source/privacy checks PASS. Generated Build and node_modules stay ignored. Manifest refreshed and validated; diagnostic/preview unchanged.
- M1 remains BLOCKED solely at reference URI handling. Recommended next reviewed change: narrowly resolve the observed URI encoding to the exact allowlisted archive path, reject traversal, double encoding, external URIs and duplicate normalized references, and retain complete digest/cryptographic checks. No full signature validity, PKI trust or M1 acceptance claimed. M2–M6 NOT STARTED, Content Engine NOT IMPLEMENTED. Prior blocker records below are historical.

## Phase02 M1 evidence and blocker — 2026-10-28

### Surgical verifier follow-up — 2026-10-29 (supersedes compilation blocker below)

- Preflight confirmed main at approved baseline, existing uncommitted M1 scope, diagnostic/preview untouched and expected WGT hash. Only verifier implementation change: named `RSA_SHA256_URI` equals `http://www.w3.org/2001/04/xmldsig-more#rsa-sha256`, replacing unavailable Java constant. No algorithm/certificate/digest/security gates relaxed.
- `npm --prefix apps/tv run verify:package`: Java 8 compilation now PASS. Secure SDK XML/schema, expected production identity, seven-file package inventory/path checks and exact assets/narrow config equivalence PASS. Runtime exited 1 at author algorithm gate: `Unsupported signature algorithm`. Read-only signature metadata shows BOTH author and distributor use `http://www.w3.org/2001/04/xmldsig-more#rsa-sha512`, whereas the approved verifier enforces RSA-SHA256. No retry, resigning or rebuild.
- Cryptographic author/distributor signature validity and reference digests remain UNVERIFIED (algorithm rejection occurs before validation). Author leaf certificate byte continuity against hash-pinned R8 baseline and current validity dates passed before the algorithm gate; distributor continuity/date validation was not reached and is UNVERIFIED. Archive CRC check completed before this gate. Full PKI chain, trust-anchor and revocation checks were not performed; continuity is not PKI trust or cryptographic validity.
- Regression: strict typecheck PASS; seven tests rerun, 6 PASS / 1 FAIL. Inventory test rejects SDK-generated Debug/ now present in the staging tree after packaging (`Unexpected/missing staging files.`). Original pre-package seven-test PASS remains historical. All five runtime staging hashes still match original build inventory, and package content/schema checks pass. No build command run or staged output rewritten to hide this regression. Requires separate narrow staging-verification design review; no broad inventory exclusions approved.
- WGT SHA-256 before AND after: `8382afd1b3266330ee6fbe45723fea574e71dc5600a521075abe78d18f63b2ee`. No TV contact, SDK/certificate changes, commit or push. M1 remains BLOCKED. Next approval must address exact SDK RSA-SHA512 signature/digest policy and post-package staging validation; do not accept arbitrary algorithms or remove security gates. Existing compilation-failure account below is historical.

- Preflight: main, canonical origin, exact approved baseline above, clean working tree. Diagnostic and preview remain unchanged; no TV commands executed.
- SDK allocation: `tz new --type=web --template=Basic_Empty --profile=tv-samsung-10.0 --project-name=LORITVProduction --ws-dir=C:/Users/Public/tv/private/phase02-m1-sdk` succeeded once. Original scaffold retained ignored locally. SDK allocated package `O12p0Tvvrb`, application `O12p0Tvvrb.LORITVProduction`, distinct from diagnostic package `k5qDkEn7ez`. Production widget URI `urn:lori-tv:production`, version 0.1.0, required Tizen 10.0. No diagnostic privileges copied; no privileges or external access origins; background disabled.
- Toolchain: Node 24.11.1, npm 11.6.2; exact dev dependencies TypeScript 7.0.2 and esbuild 0.28.2 with package-lock.json. `npm --prefix apps/tv install --no-fund --no-audit` exited 0. No runtime dependencies. SDK and reference package locations derive from home/repository paths, with optional local environment overrides; no keys/passwords copied.
- New `apps/tv/` contains only boot/config/toolchain/tests and the byte-preserved approved diagnostic icon. No preview migration, router/focus framework, player/media/session, provider or network implementation. Boot labels the starting screen Home; this is not M2 navigation. CSP blocks network/media and external code.
- Commands: `npm --prefix apps/tv run typecheck`, `run build`, `test`, `run verify:stage` all exited 0; seven node tests passed (boot DOM, absent-element failure, relative paths/accessibility, inventory, unsafe paths, distinct identity and unchanged branding). SDK secure XML/schema check passed. Tests use a minimal DOM double, not browser or TV evidence. Staging is an explicit five-runtime-file inventory plus SDK YAML; byte reproducibility across independent builds has not been measured.
- One signed build: `npm --prefix apps/tv run package` invoked existing `tz pack-chain --proj-dir=C:\Users\Public\tv\apps\tv\Build\package`, exit 0. Existing `LORI_TV_Development` profile selected; no certificate regeneration. SDK named output `apps/tv/Build/package/Debug/package.wgt`; verifier path corrected to this observed output without rebuilding.
- WGT SHA-256: `8382afd1b3266330ee6fbe45723fea574e71dc5600a521075abe78d18f63b2ee`. `run verify:package` passed seven-file inventory (five runtime assets plus two signatures), unsafe/duplicate path checks, exact non-XML content comparison, narrow SDK CSP-order/trailing-whitespace config comparison and installed SDK schema validation. No private files/unintended metadata accepted by the allowlist.
- **BLOCKER:** `verify:package` exited 1 because SDK `javac 1.8.0_242` reports `cannot find symbol: variable RSA_SHA256, location: interface SignatureMethod` at `scripts/VerifyWgt.java:41`. Signature verification did not execute. Author/distributor signature validity, referenced digests, certificate continuity/date checks and archive CRC verification remain UNVERIFIED, despite SDK signing success. No verification success record was emitted. Stopped without fixing/retrying or rebuilding.
- Proposed correction for separate review: use the standard RSA-SHA256 algorithm URI literal in the helper instead of the newer Java constant, preserving the same exact algorithm gate and secure validation. Then verify the existing WGT; no rebuild required. No general PKI trust-chain/revocation validation is claimed by this helper.
- Generated Build/, node_modules/, original private scaffold and any signing material are ignored, never staged. Existing R6/R7 and other rollback packages were not changed or deleted. No staging, commit, push or deployment performed.
- M1 is not accepted/complete. Resume only the blocked verifier after review; M2–M6 remain NOT STARTED and Content Engine NOT IMPLEMENTED. Historical documentation gate statuses below do not supersede this current record.

## Current free-first architecture handoff — 2026-10-28

- User approved playable-only main catalog, automatic ingestion/updates without mandatory playlist/URL entry, global categories constrained by rights/territory, zero LORI-injected ads and acceptance/preservation of provider ads. No public URL/HTTP200 as rights/native playback proof.
- Production Samsung AVPlay and Phase01.5 direct immersive Play/Watch -> OK controls -> Back hide visible transport -> hidden-controls Stop/Close + route/focus/scroll restoration remain authoritative. No automatic mini-player/background session. Existing diagnostics/preview are unchanged.
- ADR-004/005/008 record approved policy versus still-unapproved host/named providers/runtime implementation. ARCHITECTURE.md section 13 is the canonical publisher/registry/eligibility/versioning/cache/revocation/resource/hosting contract. Recommend Actions + Pages conditionally; Cloudflare Pages is evaluated for header control; no hosting setup selected or performed.
- Phase02: shell/controller/catalog interfaces using fixtures; Phase03A within 03: automatic approved Live/EPG and free-first publisher; Phase04 authorized playable VOD/metadata; Phase06 sports/advanced reliability; Phase08 full Manager only when needed. No phase auto-start.
- Risks: actual user territory/provider shortlist/publication permissions unresolved; no guaranteed rich free catalog count; static public hosting excludes private/token/entitlement feeds; schedules may delay/drop/disable; online revocation target requires cache tests and offline revocation is delayed until lease expiry. No permanent backend/paid upgrade without approval. Source native evidence and catalog signing design remain implementation gates.
- Entry verified main/HEAD 170540900012a0bf67a1aa5e1a7d1c4dad125d46, canonical origin, clean working tree. Current changes: eight existing docs (ARCHITECTURE, ARCHITECTURE_DECISIONS, ROADMAP, PHASE_TRACKER, HANDOFF, UI_UX_SPEC, ACCEPTANCE_TESTS, TV_ENHANCEMENTS_SPEC) + PACKAGE_MANIFEST.json; no new runtime files.
- Validation scope: Markdown tables/links/ADR and phase consistency, source-byte manifest integrity, complete diff/scope/privacy review. CE-01..16 are new measurable PENDING tests, not run playback or provider tests. No Phase00 retest. Final validation results are returned with the report; no commit created.
- Next: user reviews this documentation checkpoint and unresolved host/provider/territory decisions; explicit commit/push approval required. Phase02 remains separately unauthorized. Older dated session records below are historical, not current commands.

## Latest Phase 01.5 revision — Full View and direct immersive Player

- User's FINAL UX UPDATE supersedes earlier uniform Player Back/normal-entry wording. Full View defaults on; Standard View is a separate persistent preference. Menu opens trapped overlay navigation; Settings/F toggles view outside inputs/dialogs while preserving route/focus/scroll.
- Channel Watch/movie Play/episode Play enters immersive simulated playback directly. OK reveals temporary controls; Back dismisses topmost dialog, then visible immersive controls, then Stop/Close + origin when controls are hidden. Normal Player Back stops/closes. Explicit Fullscreen/Exit Fullscreen preserves play/pause/progress; playing controls auto-hide after four seconds, paused controls remain accessible. Rapid Back is guarded for 450 ms.
- Immersive surface fills application viewport; picture uses contain/16:9 fixture letterboxing, no real media, browser Fullscreen API or AVPlay. Interface view, video presentation and browser F11 are distinct. Production native display/release validation remains pending.
- Revision paths: preview/tv-ui/{app.js,styles.css,index.html,README.md}, docs/{UI_UX_SPEC.md,ACCEPTANCE_TESTS.md,PHASE_TRACKER.md,HANDOFF.md}, PACKAGE_MANIFEST.json (changed tracked-document checksums only). Earlier uncommitted preview fixture/server work preserved.
- Browser checks: all 11 primary routes in Full and Standard views, no horizontal content overflow in tested layout; keyboard/Tab overlay navigation, input/dialog F exclusion; direct immersive Live/movie/episode entry; OK reveal, four-second auto-hide, rapid Back dismissal, settings/transport/stop Back layers; seek/pause/play retained through Normal/immersive changes; episode-3 focus and scroll 156 restored, including view toggles. Surface measured 425×612 viewport with contained ~16:9 picture. No console errors/warnings observed; user visual approval received; native TV behavior remains pending. Node syntax, diff whitespace and manifest checks passed. No physical-TV evidence claimed.
- Status: Phase01.5 user accepted and checkpoint successfully committed/pushed as 170540900012a0bf67a1aa5e1a7d1c4dad125d46. Phase02 not started; that Git authorization is fulfilled, not permission for a new commit. Earlier preview/session records below are historical where superseded here.

## Phase 01.5 preview — 2026-10-27

- Entry: main, origin/main, clean working tree at f174f9ec1c406aea834f18352bf23b160c782d92. Earlier Phase 01 session notes below are historical.
- New files: preview/tv-ui/{index.html,styles.css,fixtures.js,app.js,server.cjs,README.md}. This handoff updated; its existing manifest checksum refreshed. Approved specifications, original mockups and LORITVDiagnostic unchanged.
- Launch from repo: `node preview/tv-ui/server.cjs`; open `http://127.0.0.1:4173`; Ctrl+C stops. Existing Node only, loopback static server, no dependencies. See preview README for controls and limitations.
- Screens: Home/sidebar, Live TV, Guide, Movies, Series/episodes, Search, Favorites, Watchlist, Details, simulated Player, Profiles, Settings; lightweight Sports/connection placeholders. Fixture-only explicit playback, no AVPlay/media/backend. Navy/blue tokens and proportional reference canvas preserved.
- Checks: JavaScript syntax and static asset HTTP checks; browser keyboard Enter/Back, Player return, card focus restoration, Favorites sync, fixture search, English/Albanian sample resources, modal focus wrap, loading/empty/error states. Browser console errors/warnings: none observed in smoke test. Browser evidence is not physical-TV acceptance.
- Visual review: user APPROVED the interactive preview, including Full View default and direct immersive playback/OK/Back restoration. Sample explanatory text remains partly English. No production focus architecture is selected by this prototype.
- Checkpoint outcome: approved eleven-file Phase01.5 commit/push completed at 170540900012a0bf67a1aa5e1a7d1c4dad125d46; no follow-up commit was created. Phase02 production shell/dependencies/device work still require separate approval.

## Repository state (fill in when working in local repo)
- Local path: C:/Users/Public/tv
- Branch: main (tracks origin/main)
- HEAD commit: 170540900012a0bf67a1aa5e1a7d1c4dad125d46 (approved Phase01.5 checkpoint)
- Remote status: canonical origin; this checkpoint's push/SHA verified in preceding Git session; no remote writes in current task
- Working tree clean?: Clean at current entry; current documentation/manifest edits uncommitted and unstaged

## Completed with evidence
- Phase00 accepted diagnostics, Phase01 specification checkpoint and Phase01.5 approved browser prototype; no production TV shell/Content Engine implementation.

## Pending and known risks
- Closed accepted scope: Samsung UE50M70HAUXXH/Tizen10 diagnostics, signing/install, remote navigation, R6 MP4/R8 HTTPS HLS playback. Do not repeat without a directly relevant regression.
- Open scope: new provider/format native evidence, DRM if later approved, PiP feasibility and pairing transport. Local HLS non-blocking FAIL; intentional-error recovery remains deferred.
- Verify legal sources, APIs, licensing and actual supported stream formats.
- External gallery/file/URL casting, security and privacy require design and real-device testing.
- Outstanding dedicated mockups for external media and TV enhancements may require review.

## Most recent agent session
- Date:
- Agent:
- Phase:
- User authorization (exact scope):
- Branch / commit:
- Changed files:
- Commands run + actual results:
- TV/phone observations and evidence:
- Decisions / ADRs:
- Blockers / limitations:
- Next action proposed:
- User approval to proceed?: NO

**Never overwrite earlier session evidence. Append new dated session entries below.**

## Session — 2026-10-26 (Europe/Budapest)
- Agent: Codex. Phase: preparation only, READY_FOR_REVIEW; Phase 00 runtime PENDING.
- User authorization: documentation-only corrections and Git preparation; explicitly no software install, TV modification or application implementation without separate approval.
- User observations: Samsung UE50M70HAUXXH; 50-inch Mini LED; T-X22UDHDEUC-0100-1; displayed version 213.2; TV and PC on same LAN. No independent SDK/platform/codec evidence.
- Commands/results: read archive; collision-safe extraction of 71 entries; git ls-remote (success, no refs); git init -b main (success); git remote add origin canonical URL (success); git fetch origin (success, no refs); git status -sb (unborn main, planning files untracked); Get-Command tizen,sdb (not on PATH); normal SDK locations absent. No device commands run.
- Changes: normalized ADR IDs, casting requirements/trust boundary, 37-PNG inventory, phase transitions and current version headings; clarified dependencies/provider-auth unknowns; added PHASE_00_COMPATIBILITY_PLAN.md and DOCUMENTATION_REVIEW_2026-10-26.md; updated tracker/handoff; regenerated manifest. No PNG or original ZIP changes.
- Validation: all 37 PNGs compared byte-for-byte against the original ZIP: PASS. Final manifest coverage/byte/hash verification is recorded in the tool results; manifest excludes itself and Git metadata. No app tests exist.
- Branch/commit: main; no HEAD, staging, commit or push. Preserve any newly appearing remote history before future baseline publication.
- Decisions: editorial corrections only. Runtime stack, SDK profile, transport, signing/installability, provider/PIN choices and PiP remain pending.
- Blockers: separate approval for setup and diagnostic implementation, actual TV/PC IPv4, compatible SDK discovery, developer account/certificates/DUID, real-device tests. Keep addresses, DUID and certificates private.
- Rollback: original Downloads ZIP remains unchanged; no remote or device rollback needed.
- Next proposed action: approved setup preflight and Developer Mode/SDK connection, then separately scoped diagnostic build/install. Approval to execute: NO.

## Session — 2026-10-26 — Phase 00 Step A, first interaction
- Scope: user approved Windows inspection and one-step-at-a-time Developer Mode guidance. Stop for user input; no installation without approval, no certificates or diagnostic app.
- Base: main / f817880965423b17039fd75a59b5423b53a0d6c6. Git status clean at start. Previous baseline commit/push was successful. No new commit/push in this session.
- Commands: Get-CimInstance Win32_OperatingSystem; Get-Command tizen,sdb,java; Get-NetIPConfiguration; Get-NetRoute for IPv4 default route; selected default paths and top-level installation folder checks; uninstall registry and Tizen/SDB/JAVA_HOME environment variable inspection; Get-Volume C. No device/network probes run.
- Results: Windows 11 Home 64-bit 10.0.26200; ~377.9 GiB free; no Samsung/Tizen/JDK installation identified in checked locations/records and no relevant commands on PATH. This is a bounded inspection, not proof no portable tools exist anywhere.
- Networking: physical Wi-Fi has LAN IPv4 and default gateway; virtual/WARP adapters also present. Actual addresses shown only in chat. No network, VPN or firewall changes. TV IP pending.
- TV evidence remains user-reported About values: UE50M70HAUXXH; T-X22UDHDEUC-0100-1; displayed 213.2. Actual platform/API capabilities unknown. Do not infer Tizen from 213.2.
- Updated files: PHASE_TRACKER.md, HANDOFF.md, PHASE_00_COMPATIBILITY_PLAN.md, PACKAGE_MANIFEST.json. No application/architecture changes. Manifest regenerated and checked after edits.
- Next user action: open Home > Apps, report whether App Settings/gear is visible. No developer code entry or setting change requested yet.
- Later installation proposal: Windows Tizen Studio Web/CLI tools and Device Manager/SDB; Samsung TV Extension; Samsung Certificate Extension (supported version, >=2.0.73) installed only with approval, no certificate creation. Exact available releases/prerequisites to inspect before download/install; no emulator/native/mobile SDK needed for first physical-TV connection.
- Actual capability verification: first inspect device metadata after approved SDK setup/connection. If API version is unavailable without an app context, leave UNVERIFIED; a later separately approved diagnostic app can query platform.version and test individual APIs.
- Stop: waiting for user TV UI observation; Step A incomplete, Phase 00 not accepted.

## Session — 2026-10-26 — Remote diagnostic, stopped at artifact gate
- Read the four pre-existing changed files and preserved earlier setup notes. Base main/f817880965423b17039fd75a59b5423b53a0d6c6; nothing staged/committed/pushed.
- Existing working project: LORITVDiagnostic; app k5qDkEn7ez.LORITVDiagnostic, package k5qDkEn7ez, version 0.2.1; tv-samsung API 10.0; active profile LORI_TV_Development. Source config/YAML preserved byte-for-byte against ignored backup. No certificates altered or secrets exposed.
- SDB discovery verified platform 10.0/armv7/tv and connected device; original display success user-reported. No updated app launched.
- Changes: .gitignore; diagnostic index.html/main.js/css/style.css; existing tracker/compatibility plan/handoff and their manifest entries. No new documentation file, framework, dependency or production UI.
- Backup: original diagnostic sources, config, build YAML and signed WGT in ignored private/phase00-remote-before. Generated Debug, deployment caches and workspace configuration ignored.
- Validation: one Node VM/DOM simulation pass, all assertions passed for direction focus, six-key observations, activation/repeat, safe exit/cancel, focus restoration, log bound and preserved baseline/config. No browser screenshot or physical key PASS claimed.
- One build command: tz build -w PROJECT. Returned code 0 with empty stdout/stderr; no new package. Existing WGT SHA-256 edf1355e4281e17777329aa084f06dd3e0b34c833227b2fd069e85ad48f3bc5d unchanged; three packaged edited files mismatch source. Build artifact validation FAIL; installation and launch skipped. No retry.
- Diagnosis: likely standalone-build versus extension pipeline mismatch. Static installed server code at ProjectBuilder.build calls pack-chain --proj-dir=PROJECT; proposed correction is one approved extension-equivalent pipeline invocation, then validate package and install/run only if valid. No fix/build loop.
- Await approval for correction. Physical TV manual steps are in the existing compatibility plan and remain PENDING. Commit/push must wait for user real-TV results and subsequent approval.

## Session — 2026-10-26 — R2 custom launcher icon
- Previous R1 corrected build/install/launch succeeded; user now confirms five physical categories PASS (arrows, OK, Back/Cancel, Exit/relaunch, focus). Event log was requested but not visually reviewed; attached images are icon references.
- User approved custom Variant A icon and R3 planning, with explicit no-uninstall-without-approval constraint.
- Asset verification: existing icon and installed tv-samsung-10.0 Basic_Empty template are 117x117 PNG RGBA. Samsung official Q&A distinguishes this development icon from Seller Office artwork. Reference mockup size labels are not platform requirements.
- Used built-in imagegen once, then deterministic size exports; final assets assets/branding/lori-tv-icon-1024.png, lori-tv-icon-512.png, and LORITVDiagnostic/icon.png (117). config icon src remains icon.png with explicit width/height. Original R1 sources/icon/config/YAML/WGT backed up under ignored private/phase00-r2-before.
- No edits to R1 HTML/JS/CSS or build YAML; verified hashes unchanged. App ID k5qDkEn7ez.LORITVDiagnostic, package k5qDkEn7ez, version 0.2.1 and signing profile LORI_TV_Development retained.
- One pack-chain build exit 0, signed WGT 9b6111ed07c915c0b5f0364441b48933890a1fc83b4a8a146eac4504a1f0f737. Build record private/phase00-r2-build-attempt.json. Old R1 hash e2d4152734a4cdba6e3746161c9e9b915df78361bb6427a4599912c74f656c00.
- Validation: icon and R1 files byte-match packaged entries; config differs only line endings/trailing whitespace after SDK serialization. Author/distributor signatures, all referenced digests and original certificate continuity verify. No general PKI chain audit claimed.
- Deployment stopped BEFORE install: prior tz install output explicitly runs uninstall then install; installed help offers no documented no-uninstall option. Need user approval for that concrete replacement cycle, or an approved supported non-uninstall workflow. Do not experimentally run alternative device mutations. No icon cache workaround, device setting or relaunch attempted. TV still runs R1.
- Existing pre-session documentation changes preserved. Updates only existing tracker/handoff/compatibility evidence and manifest, plus icon/config/branding assets. No new R3 implementation or planning file; R3 plan provided in final report only. No staging/commit/push.

## Session — 2026-10-26 — R3 audio prepared, not deployed
- User acceptance: R2 icon, Samsung Apps launch and R1 remote regression all PASS from physical TV; no independent claim of audio output.
- Pre-edit Git: main at baseline f817880965423b17039fd75a59b5423b53a0d6c6; five pre-existing tracked changes plus untracked diagnostic/branding assets preserved. No staging/reset/commit/push.
- Rollback: R2 source/config/YAML/icon and signed package backed up under ignored private/phase00-r3-before; WGT hash 9b6111ed07c915c0b5f0364441b48933890a1fc83b4a8a146eac4504a1f0f737.
- Files: index.html changes Tile 9 label/adds audio-entry.js only; main.js, R1 CSS, icon and config unchanged. Added audio.html/audio.js/css/audio.css; local MP3, deliberate invalid fixture and media/LICENSE.txt; YAML lists new assets only. Existing phase tracker/acceptance/compatibility/handoff/manifest updated, no duplicate planning documents.
- Source/license: https://commons.wikimedia.org/wiki/File:Media-440Hz.ogg (PD-self/public-domain), original SHA-1 0e9d650281fbd29f64b081d4a3b221f5cbed2559 verified. Existing FFmpeg generated 12-second-target MP3, probe duration 11.994195 s, mono 44100 Hz 96000 bps, 144867 bytes. Full provenance packaged. No live streaming URLs, media network permissions or dependencies added.
- One local validation PASS with simulated media events/DOM (private/validate-r3.cjs): no autoplay, explicit actions, error/recovery, manual audibility, remote navigation/Back, lifecycle pause/no auto-resume, log/timeout bounds and unchanged protected assets. Real browser rendering/audio device behavior remain untested.
- One build: tz pack-chain --proj-dir=PROJECT, exit 0. Artifact LORITVDiagnostic/Debug/LORITVDiagnostic.wgt; SHA-256 38c298b3a6c57dc946323e17918c1e9601dbd8d9526b73c642e842923d018434. Signed with unchanged active LORI_TV_Development.
- Package checks PASS: all 11 runtime/fixture/license entries equal source, config whitespace-normalized match, same app/package identity and custom icon. Author/distributor signatures and 17/18 digests valid; certs identical to R2. No certificates regenerated/exported.
- Deployment NOT ATTEMPTED. Installed TV remains R2/R1. Next proposed step, only after explicit user approval: verify hash/model/signing, one known tz install replacement targeted solely at k5qDkEn7ez.LORITVDiagnostic, then one tz run. Stop on any failure, no loops.
- Manual test sequence is in PHASE_00_COMPATIBILITY_PLAN.md. Audibility/physical R3 results remain PENDING; do not infer sound from time or events. Do not commit/push until user approval.

## Session — 2026-10-26 — R4 video/AVPlay prepared
- User evidence: R3 physically tested and works, no detailed subtest breakdown supplied. Do not infer every R3 test or TV-speaker-specific confirmation; A01..A06 remain PENDING. Prior R3 deployment succeeded (install/run exit 0; PID 8112).
- Entry Git main baseline f817880965423b17039fd75a59b5423b53a0d6c6; six pre-existing tracked modifications, diagnostic and branding folders untracked. Preserved all unrelated changes; nothing staged/reset/committed/pushed.
- R3 rollback: private/phase00-r4-before/Debug/LORITVDiagnostic.wgt, SHA-256 38c298b3a6c57dc946323e17918c1e9601dbd8d9526b73c642e842923d018434, verified before editing. Source/config/icon/audio backups retained privately.
- New source: video-entry.js/video.html/video.js/css/video.css. Entry index labels Tile 8 Video R4 and includes its entry listener; existing Audio R3/Tile 9 preserved. YAML lists assets; no signing/profile changes. Existing license file extended for generated fixtures and video-fixture.json.
- Video fixture: generated FFmpeg moving test pattern, CC0 dedication, with existing PD audio encoded AAC-LC. H264 Constrained Baseline L3.0 640x360 24fps yuv420p + AAC-LC 44100Hz mono, 12s. MP4 hash c32fcd38d73e657a11c7192b3964633e8fe6ce1e1fc09aa00e176550544eaa75. Local HLS VOD has four relative MPEG-TS 3s segments, version 6/ENDLIST/no encryption. All files codec/hash/access-documented; local decode validates both. No external stream, server, auth or dependency installation.
- AVPlay: built-in $WEBAPIS library, absolute local pathname resolution only, one active engine, state-guarded async preparation/seeking with queued Stop/Back and stale-callback token guards. No synchronous prepare, invalid-order calls or hidden automatic play/retry. Missing API, failed local path, timeout and codec errors stay visible. No AVPlay privilege or network permission added.
- Local simulated DOM/media/AV validation PASS including concurrency/state/cleanup, controls, separate HLS, fullscreen/Back, intentional error/recovery, manual-only AV evidence and all R1/R2/R3 protected hashes. Actual native decoders/display plane remain untested. Private test helper validate-r4.cjs; not staged.
- One pack-chain build exit 0; new WGT SHA-256 f981155f45f203476c5cba5ecb90911cce77c79e63f64de575e71eee2e21e0a8, 1782994 bytes. All 23 app/media/license entries byte-match, protected entries including config match R3. Author/distributor signatures and 29/30 reference digests valid, existing certificates/time validity match; active LORI_TV_Development unchanged.
- Existing docs updated and manifest refreshed; no duplicate plan document. TV remains on verified R3; no R4 install/uninstall/run.
- Pending: explicit deployment approval; then physical MP4, native HTML5 HLS, AVPlay MP4/HLS, remote seek/fullscreen/Back, error/recovery, visible picture and audible TV-speaker results. Local HLS rejection is not proof network HLS is unsupported. No HTTP fixture/server work without separate approval.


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

### Proposed Phase 00 checkpoint allowlist (not staged)
Branch main; existing HEAD f817880965423b17039fd75a59b5423b53a0d6c6. Include exactly these 35 files (6 modified tracked + 29 untracked):
- .gitignore
- PACKAGE_MANIFEST.json
- docs/ACCEPTANCE_TESTS.md
- docs/HANDOFF.md
- docs/PHASE_00_COMPATIBILITY_PLAN.md
- docs/PHASE_TRACKER.md
- LORITVDiagnostic/.project
- LORITVDiagnostic/.tproject
- LORITVDiagnostic/audio-entry.js
- LORITVDiagnostic/audio.html
- LORITVDiagnostic/audio.js
- LORITVDiagnostic/config.xml
- LORITVDiagnostic/css/audio.css
- LORITVDiagnostic/css/style.css
- LORITVDiagnostic/css/video.css
- LORITVDiagnostic/icon.png
- LORITVDiagnostic/index.html
- LORITVDiagnostic/main.js
- LORITVDiagnostic/media/LICENSE.txt
- LORITVDiagnostic/media/audio-test.mp3
- LORITVDiagnostic/media/hls/playlist.m3u8
- LORITVDiagnostic/media/hls/segment-00.ts
- LORITVDiagnostic/media/hls/segment-01.ts
- LORITVDiagnostic/media/hls/segment-02.ts
- LORITVDiagnostic/media/hls/segment-03.ts
- LORITVDiagnostic/media/invalid-audio.mp3
- LORITVDiagnostic/media/invalid-video.mp4
- LORITVDiagnostic/media/video-fixture.json
- LORITVDiagnostic/media/video-test.mp4
- LORITVDiagnostic/tizen_web_project.yaml
- LORITVDiagnostic/video-entry.js
- LORITVDiagnostic/video.html
- LORITVDiagnostic/video.js
- assets/branding/lori-tv-icon-1024.png
- assets/branding/lori-tv-icon-512.png

The .project and .tproject descriptors were inspected: portable project name/builders and tv-samsung-10.0 target, no machine paths or credentials. Keep them as project configuration. Invalid media fixtures are intentional negative-test inputs, not accidental broken assets. Brand masters are the approved R2 source assets. No unrelated nonignored changes identified in this bounded review.

Exclude and preserve locally: private/ (all rollback WGTs, helper scripts/classes, build/deployment records and signing verification tools); LORITVDiagnostic/Debug/ and any Release/Build/Test output; .tizen-rds/, .sign/, .settings/, .buildResult/; *.wgt/*.wgt.sig; .vscode/, *.code-workspace (including workspace-20261026-013732.code-workspace); certificates/keys/profiles.xml/environment/secrets. Existing .gitignore covers these. No private/build/RDS paths are tracked. Signing material remains outside repository. A bounded candidate-text secret/path/token scan found no findings; this is not a forensic guarantee. Reviewed documentation has historical public app identity and private-network address mentions: do not export device addresses/DUIDs or raw private logs as new evidence.

Proposed commit: docs: record Phase 00 acceptance and diagnostic checkpoint
No automatic commit/push. At approval, stage the explicit allowlist only, inspect staged diff/secrets and validate manifest; do not use git add . indiscriminately. WGTs remain local; hashes and provenance provide traceability.

Phase 01 starting point: prompts/02_PHASE_01_UI_UX.md — UI/UX specification, not production shell implementation. Review 35 individual mockups and 2 boards; define flows/component inventory/D-pad focus maps; loading/empty/error/offline states; phone/manager flows; missing Cast/enhancement states and conditional PiP. Preserve diagnostic checkpoint as device evidence. Phase 02 owns the production Tizen shell. Obtain explicit Phase 01 approval first.


## Phase 01 handoff — 2026-10-27
- Base main / 1a2a71ff2982cd7b4a35f43e6efc13535d5e0de2; user authorized planning only. Phase00 physical MP4/HTTPS-HLS/navigation acceptance and R8 hash remain unchanged; local HLS nonblocking FAIL and error recovery deferred. No tests repeated.
- Read canonical planning/docs/prompt and visually reviewed all 35 individual PNGs + 2 boards. Temporary contact sheets under ignored private/ are review aids only, not new mockups or checkpoint candidates.
- Main deliverable: UI_UX_SPEC.md Phase01 review draft contains route graph and focus/OK/Back maps for all 18 TV references plus Favorites, editors, programme/event panels, timer/zapping/health/conditional mini-player, shared states, design-system proposals, Remote and Manager workflow inventory and P01-D01..D12 approval register.
- Mockup discrepancies surfaced, not silently resolved: Favorites placement; Live preview activation; Player sidebar/background/back behavior; Startup page must remain Home; result chips missing Sports; consent card vs pre-play approval; blank Manager content and missing Categories/login; undrawn external Cast/enhancement states.
- No ADR engine/backend/provider/security decision approved by this draft. ADR-007 remains pending library/custom evaluation in authorized Phase02; ADR-003/C03 transport/PiP gates remain open. P01-D12 must settle shell location/identity and framework candidate without overwriting diagnostic app.
- Next user review priorities: D01 Favorites filter/section versus dedicated route; D02 static preview versus explicit Preview; D03 stop-and-return player exit and controls timeout; D04 tokens/safe area/type/focus; D05 EN/SQ initial language; D12 shell/focus approach. Later PIN/next-episode/Cast/timer/retry/layout choices need approval before their implementations.
- Proposed Phase02 sequence: approve shell-blocking design -> approve isolated shell identity/location/stack -> tokens/AppFrame/Home/sidebar -> deterministic focus/history/modals -> fixture-based route skeletons -> settings/capability boundaries -> separately authorized validations/device cycle. No live providers, phone transport or complete player introduced by this planning approval.
- T01-01 is PARTIAL. Written proposal READY_FOR_REVIEW is not Phase01 COMPLETED; missing detailed visuals, user decisions and later device readability remain pending. No source PNG or application code changes, no install/build/deploy/dependencies, no commit/push.
- Files modified: docs/UI_UX_SPEC.md, docs/MOCKUP_INDEX.md, docs/ACCEPTANCE_TESTS.md, docs/PHASE_TRACKER.md, docs/HANDOFF.md, docs/ROADMAP.md, PACKAGE_MANIFEST.json. Manifest refreshed for document integrity only; scope unchanged.


## FINAL Phase01 closure handoff — 2026-10-27 (supersedes draft open primary decisions)
- User request read from attached Pasted text.txt; explicit documentation-only final UI/UX approval, not code/dependency/device/Git authorization. Base main / 1a2a71ff2982cd7b4a35f43e6efc13535d5e0de2; seven pre-existing planning edits preserved and finalized.
- Final decisions: English default, Albanian selectable, future resource-key localization; Favorites dedicated sidebar route + Home/Live collections; explicit OK selection only may preview supported Live source; premium navy/blue/rounded readable tokens; separate production shell from LORITVDiagnostic.
- FINAL Player Back: dismiss topmost keyboard/dialog/menu first; with no interactive overlay Stop/Close/release then origin/focus/scroll immediately, even fullscreen or hidden-controls. No automatic mini-player, no default background playback. Release failure stays in visible Player error with saved origin and explicit Retry/Exit, never silently navigates while audio may continue. VOD progress snapshot where supported, no Live VOD offset. Same barrier for in-app Home/sidebar route transitions.
- UI_UX_SPEC contains full screen/graph/initial/directional/OK/Back maps, removal/scroll restoration, Favorites shared state, player close transaction, concrete token table (1600x900 baseline,48 safe margin,body22/control24/title48,poster176x264,landscape320x180,3px focus ring/4px offset,140ms motion), accessibility targets and Phase02 acceptance. Token values are specification, not measured TV readability.
- Production proposal ONLY: apps/tv/, display LORI TV, widget URI urn:lori-tv:production; new distinct SDK package/app IDs to propose at Phase02 setup. React/TS/Vite candidate and centralized custom/minimal-library focus decision pending ADR-007 review. No production files, IDs, dependencies or certificates allocated now.
- Proposed sequence: production directory/identity/config -> tokens/components -> Home/sidebar -> central focus/history/modals -> fixture skeletons -> Stop/Close player interface -> settings/capability boundaries -> focused validations, separate physical-TV approval. Do not reuse diagnostic app identity or treat R8 network whitelist as a production provider policy.
- Deferred per user: optional mini-player/PiP/background playback; Manager detailed layouts/implementation Phase08; external casting Phase07B; PIN Phase05; Sleep Timer Phase06; advanced recovery/stability Phase03/06/09; unverified platform features. These do not block initial shell unless a direct dependency is demonstrated. Missing mockups remain missing, not fabricated or accepted as implemented.
- Phase01 specification work finalized; closure artifact READY_FOR_REVIEW. Final checkpoint approval needed before Git operations; Phase02 execution separately approved. T01-01 review covers37 existing PNGs; final written behavior is specified, later device/companion layout acceptance deferred honestly.
- Exact proposed checkpoint allowlist: docs/UI_UX_SPEC.md, docs/MOCKUP_INDEX.md, docs/ACCEPTANCE_TESTS.md, docs/PHASE_TRACKER.md, docs/HANDOFF.md, docs/ROADMAP.md, PACKAGE_MANIFEST.json. Proposed commit: docs: finalize Phase 01 UI UX specification and shell handoff. No staging/commit/push performed.
- No production/diagnostic/playback/UI/mockup edits or build/install/deploy/Phase00 tests. Original source-of-truth documents retained; this explicit user approval supersedes prior draft mini-player/default Back alternatives without changing future feasibility gates.
