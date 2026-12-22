# B4 integrated Samsung acceptance — BLOCKED before signing

Approved checkpoint ba5bf94649c2b9a57921c498dbf2ce21b4276ac7, checkpoint/b0-2026-11-21. [Acceptance procedure and candidate inventory](B4-INTEGRATED-ACCEPTANCE.md). Hardware criteria below are blocked, with no measured failure or pass inferred from Linux tests.

Local evidence: %LOCALAPPDATA%\LoriTV\B4-3b94879-3o1lwiv\acceptance-ba5bf94\preflight.txt, SHA-256 BE02F7AA806F8159933AFDE7B40D439C547C47C23F4BC2E01D8DE6E6DD1834BA.

|Gate|Result|Evidence|
|---|---|---|
|Unsigned stage, source, catalog and rollback integrity|PASS|1,262 files, 67,273,688 bytes, 321 source hashes, exact inventory and app.js pins. Both 26fe8ef and 10eefe1 rollback pins matched. Original publication and staged data matched previous checks.|
|Manifest and restrictions|PASS|LoriDv0001.LORITVDev 0.1.0, urn:lori-tv:dev, Tizen 10.0. Same six privileges, three approved origins only, subdomains false. No flagged credential pattern or synthetic catalog cards.|
|Catalog|PASS locally|453 titles. Prior verified 263,765 episodes, 492 seasons without records. No hardware count.|
|Active profile and public certificate continuity|PASS|LORI_TV_Development paths match. Both adjacent public certificates match corresponding leaves in pinned 26fe8ef. Both valid on local date 2026-12-22 through 2027-10-26. Private keys not accessed.|
|Author path|PASS offline|Three certificates to SDK Tizen Developers Root Class. No revocation inference.|
|Distributor path|BLOCKED|Offline custom root chain with historical intermediate returned PartialChain at VD DEVELOPER Public CA Class. Issuer VD DEVELOPER Public Root Class was not established as a trusted SDK root. No substitute anchor.|
|DUID, firmware trust and revocation|BLOCKED|No live verification or online status requests.|
|Signing, signed hash, new XML signatures and references|BLOCKED|No signing attempt or new WGT.|
|Target model and OS, registrations, supported update, backup and user data|BLOCKED|UE50M70HAUXXH Tizen 10.0 is the intended target only. No connection, installation, launch or device state read. Same-ID update remains conditional on recoverable data and no uninstall or version change.|
|Real and synthetic benchmarks|BLOCKED|No cold or warm runs, render, search, details, seasons, images, storage, focus, memory or eviction results. Apply remote median ≤100 ms alongside the original limits.|
|Catalog navigation, specials, missing data and long series|BLOCKED|No hardware interaction.|
|Profiles, watchlist, credential handles, Continue Watching and persistence|BLOCKED|No TV data read or changed.|
|AVPlay, local and online playback, cancellation, fallback, release, stability and clock hold|BLOCKED|No runtime evidence. Prior 11-second observation unresolved.|
|Wi-Fi interruption and YouTube return|BLOCKED|Require owner participation or separate approval immediately beforehand.|
|Cleanup|PASS for this attempt|Zero connections, installs, inspector sessions, benchmark overrides or synthetic records created on TV. No restoration needed. Live state unverified.|

Next obtain an independently authenticated Samsung distributor root or official chain-validation evidence tied to this leaf and intermediate. Confirm DUID privately per preflight, verify signing and signed package, then establish recoverable data and supported installation semantics before any update. Stop for owner decision on potential loss, uninstall or version change. B4 and B5 hardware gates remain open. B6 implementation has not advanced.
