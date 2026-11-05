# LORI TV production frame — Phase 02 M3 review

Vanilla strict TypeScript, pinned esbuild, no runtime dependencies. M2 frame/design/localization is preserved. M3 adds explicit local input/focus/history foundations, with accepted Samsung physical navigation evidence described below; it does not implement a catalog, content router or player.

From `C:\Users\Public\tv`:

```powershell
npm --prefix apps/tv run typecheck
npm --prefix apps/tv run build
npm --prefix apps/tv run test:public
npm --prefix apps/tv run test:prerequisites
npm --prefix apps/tv run verify:stage
npm --prefix apps/tv run preview
```

Open **http://127.0.0.1:4174**. The server binds only to loopback, serves exactly the five runtime files and refuses private/build/configuration files. Stop with Ctrl+C. The existing Phase01.5 preview uses port4173 and is unchanged. No media loads, API calls, TV connection or signing occurs in these commands.

## Visual review

- New preferences default to English, Full View, Home. Menu opens a modal navigation overlay; Escape/Backspace/Close restores its invoker and content scroll. Background controls are inert. Standard View keeps navigation visible.
- Display settings opens the local Display & language section; it is not a Settings route. View mode and Language controls persist validated values in `lori-tv.preferences.v1` localStorage. EN/SQ label changes retain nodes/focus/scroll. Corrupt preferences reset safely; unavailable storage gives session-only operation and a localized save warning.
- One input owner handles arrows/Enter, Escape or non-editing Backspace, Menu/ContextMenu and Tab in modals. The explicit graph replaces the temporary adapter (old file preserved but not imported). OK on View/Language opens a localized option dialog: arrows choose, OK commits, Back/Cancel restores the invoker. Tab wraps inside dialogs; native change-event compatibility remains. F toggles outside inputs/selects/dialogs. Root Back opens a Cancel-first exit dialog; repeat/rapid Back is guarded. Exit only calls the isolated platform hook after explicit confirmation; in a PC browser it reports unavailable and stays cancelable. F11 remains browser-owned; no media fullscreen exists.
- Home stays selected. Settings only focuses the local preferences section. Other navigation destinations and header Search/Profiles are disabled with an adjacent localized explanation. No catalog/Favorites/profile logic is implied.
- Test Full and Standard views, EN and SQ, reload persistence and a resized viewport. Reference tokens are 1600×900, not a fixed canvas. Typography scales with actual viewport; narrow PC windows reflow, scrollable regions retain safe focus space, system reduced-motion is respected. Physical overscan/readability is unvalidated.

## Packaging and M1 regression artifacts

M3 was signed, package-verified, installed and launched on Samsung UE50M70HAUXXH running Tizen TV 10.0. The accepted package is ignored `Build/package/Debug/package.wgt`, SHA-256 `033d277b734293e483dc6d53b3b8f9faa7bf463503e7f083ebd6aa7576731e4d`. Production application ID remains `O12p0Tvvrb.LORITVProduction`, package ID `O12p0Tvvrb`. Author and distributor RSA-SHA512 cryptographic signatures, all 6 author and 7 distributor reference digests, certificate continuity and validity dates passed verification. Full PKI-chain trust and revocation validation were not performed.

`verify:stage` validates current unsigned runtime bytes, relative paths, inventory, identity and installed SDK schema. `verify:package` must never be used to claim an old M1 WGT contains current M2/M3 source.

Before rebuilding the original M1 staging, the accepted WGT was preserved at ignored `Build/m1-reference/package.wgt`, SHA-256 `8382afd1b3266330ee6fbe45723fea574e71dc5600a521075abe78d18f63b2ee`. The security test uses that fixture and the hash-pinned local R8 certificate baseline via the existing SDK Java. After prerequisite validation it copies verified bytes into a unique OS-temporary workspace; compilation and disposable ZIPs stay there. Originals are read-only; no private certificates are read. A fresh clone needs these approved local artifacts provisioned, or an explicit `LORI_TEST_WGT` test-fixture path and existing signing-reference configuration. WGTs, SDK files and private material are not committed.

`build` clears only generated `Build/package/` staging; retain any separately approved signed rollback package outside it and preserve the accepted M3 WGT before running that command. No new signing/build/install cycle is implied by this README. Application identity, icon, privileges and signing configuration are unchanged from M1. M3 is accepted for the confirmed physical scope below; M4–M6 implementation and Content Engine remain unimplemented.


## M3 validation and device boundary

Public tests run45 existing cases, including3 separate1000-action input/focus/history tests. Six prerequisite-reporting cases are separate. The strict complete suite runs52 Node tests, including the security harness that requires all22 unchanged Java XMLDSig assertions. The SDK Java and trusted M1/R8 artifacts remain prerequisites; no WGT signing occurs.

Optional Tizen key registration is off: no requests or tv.inputdevice privilege. Mandatory arrows/OK/Return have numeric normalization; Menu always has an on-screen path. Delivered named media/color keys are normalized but have no consumer and retain defaults. Home/volume/power stay OS-owned.100ms directional-repeat throttle and450ms Back guard require physical calibration. Long-Return is a system-forced exit, not blockable by this app.

Graph/history tests cover nested scopes/screens using synthetic unit fixtures; no real content screens are added. Current frame starts at Home with Display settings focused. Header Down/Standard sidebar Right restore remembered content. Focus removal/hiding uses explicit fallback/reconciliation. Root history bounded32, modal depth8; dispose hooks remove ownership/listeners. No automatic media session, background player or mini-player.

User-confirmed physical PASS on Samsung UE50M70HAUXXH / Tizen TV 10.0: D-pad directional navigation; OK/Enter activation; Back/Return with focus restoration; Menu overlay navigation; Full View/Standard View; English/Albanian switching; language persistence after reopening; modal focus trapping; focus and scroll restoration; Samsung Home -> return to LORI TV. These accepted results do not certify all keys, timing or future screens.

Physical tests still PENDING: repeated/held-key calibration; Cancel-first root exit behavior; deliberate Exit/relaunch and the confirmed Exit API path; optional hardware keys; soak testing; quantified overscan/readability. Existing automated/browser results for these behaviors are not physical PASS. See the accepted M3 records in `../../docs/HANDOFF.md` and `../../docs/ACCEPTANCE_TESTS.md` for historical evidence and remaining limits.


## Fresh-clone test commands and private fixture provisioning

After dependency installation from the committed lockfile and a static build, use:

~~~powershell
npm --prefix apps/tv run typecheck
npm --prefix apps/tv run test:public
npm --prefix apps/tv run test:prerequisites
npm --prefix apps/tv run test:security
npm --prefix apps/tv test
~~~

Public45 tests require the built staging but no private WGT or SDK Java. Six prerequisite tests use only deliberately invalid negative inputs; they cannot replace trusted security fixtures. test:security requires private fixtures and SDK Java/Javac. npm test remains the strict complete command: missing prerequisites report SECURITY ASSERTIONS: NOT EXECUTED and exit nonzero, not a successful skip or full PASS. Record public PASS separately from incomplete security verification.

Provision only the original trusted packages using a private backup/transfer outside Git. No automatic downloads, synthetic signing packages, certificate/key regeneration or signing-profile export. Set session-only absolute paths, replacing these examples with your private locations:

~~~powershell
$env:LORI_TEST_WGT = 'D:\PrivateFixtures\m1-package.wgt'
$env:LORI_SIGNING_REFERENCE = 'D:\PrivateFixtures\r8-package.wgt'
$env:LORI_TIZEN_SDK = 'C:\path\to\existing\sdktools\data'
npm --prefix apps/tv run test:security
npm --prefix apps/tv test
~~~

Defaults remain Build/m1-reference/package.wgt and ../../LORITVDiagnostic/Debug/LORITVDiagnostic.wgt relative to apps/tv, plus the installed user SDK. Explicit empty/relative paths fail rather than silently selecting defaults. M1 is pinned to8382afd1b3266330ee6fbe45723fea574e71dc5600a521075abe78d18f63b2ee; R8 to526030eeb6c890682af3f84538ab7f321f57ca47b01e68e5c4bca79c9e00ea11. Test trust hashes are fixed; environment variables cannot override them. Updating trusted fixtures requires separate reviewed approval.

The preflight checks regular files, exact hashes and Java/Javac before any Java execution. Verified byte copies go into a unique OS temporary directory, then the unchanged VerifyWgt positively checks M1 author/distributor signatures, all references and continuity against R8 before the unchanged22 negative assertions execute. R8 is a hash-pinned certificate reference, not a claim that this five-file verifier validates R8's entire diagnostic package. Temp compilation/ZIPs are cleaned and original fixture hashes rechecked. A valid baseline/expiry failure stops before negative assertions, preventing unrelated exceptions from appearing as tamper-test PASS.

No p12/private key/password/signing profile is required for these verification tests. Historical WGTs contain public certificate metadata but remain private artifacts under project policy. Do not publish WGTs, private paths/configuration or credentials; global WGT/credential ignores remain active and temporary copies stay outside Git. Certificate expiry can legitimately block verification: do not change the clock or bypass checks. Full PKI-chain trust and revocation validation are not performed. Signing a new application remains separately authorized and needs private signing material; testing does not.

## Phase 03A isolated Content Engine core

Run npm run test:content for50 controlled core cases. npm run test:public remains45 accepted shell cases; npm test is strict complete suite102 Node cases including6 prerequisites and22 original Java security assertions in the security harness. Trusted private fixtures and existing Java/SDK remain required; missing fixtures are NOT EXECUTED/nonzero, never skipped.

src/content contains model/validation (13 records), registry (operator approvals/evidence), normalization/serialization (stable IDs and canonical bytes), eligibility (separate playability states), publisher (test-only revisions/atomic in-memory state) and refresh (bounded adapter discovery). Test adapters and data are in tests/content-fixtures.mjs. No production entry point import, external request, UI change or provider integration. No new dependency.

CatalogPublisher requires test-only mode and a test-only signing port. The fixture signer is not production authentication. No key algorithm/bootstrap/rotation/time authority/host was selected. Country/time/rights/device evidence are trusted injected inputs; real evidence must be approved independently. State and quota counters are in-memory, not restart-persistent. Production publication, persistence, actual EPG/provider parsing, host budgets and device integration remain unimplemented gates. Phase03 Live TV and Phase04 VOD NOT STARTED.

Historical package preservation: ordinary npm run build replaces Build/package, so it must not be used over the accepted M3 package without preserving that artifact. This task built into an OS-temporary directory and compared runtime bytes to the accepted WGT without rebuilding/resigning it. Production identity, configuration, signing and runtime remain unchanged.

## Phase 03A corrections — 2026-11-01

CE-CORR-01..08 source corrections are written, pending independent re-review and sandbox execution. Earlier102-case PASS evidence is historical. The original102 tests are retained;19 new correction tests give an intended121 complete Node cases /69 core cases. No corrected tests, typecheck or Java assertions have been executed in this pass. Do not treat authored tests as PASS.

The shared eligibility projection rechecks independent metadata/EPG rights on reads. Trusted local caller revocations are sticky for the state lifetime; deny wins over omissions in later control/context. Accepted policy/pending/verified/active revisions are separate, and only an identical accepted control can resume an incomplete transfer. Time snapshots and pre-commit monotonic checks fail closed. Individual playback evidence binds to source representation; source URL changes require renewed evidence.

Response guards enforce aggregate escaped JSON UTF-8 bytes before serialization (default2MiB or lower provider quota),4096 UTF-16 units/string,2048 object properties,10000 array entries,32 nesting depth and100000 nodes. Dense own indexed arrays only; no extra/symbol/hidden fields or alternate prototypes. Network adapters must additionally cap received/decompressed bytes before JSON parsing; a validator cannot prevent allocations that occurred before it received an object or sandbox arbitrary hostile Proxy/adapter code.

Once a compliant no-network, read-only-source/toolchain, scratch-only resource-bounded sandbox is available: run typecheck, test:content, test:public, test:prerequisites and strict npm test with trusted private fixtures; require all22 original Java assertions, manifest76/76 and historical hash/runtime checks. Do not use build/package commands against preserved historical staging. No production trust, persistent cache or real-provider/TV integration was added. Phase03 Live TV and Phase04 VOD NOT STARTED.

## Phase03A second correction pass — 2026-11-01

Source READY_FOR_INDEPENDENT_REVIEW; execution acceptance BLOCKED. Current source has132 intended Node cases /80 core cases, including11 new cases and strengthened prior tests12/18/19. No current typecheck/test/Java execution PASS. Original XMLDSig verifier and22 assertions remain protected.

SourceObservation requires representationFingerprint, a version1 SHA-256 digest of fixed-order UTF-8 JSON containing exact URL, format, sorted codecs, container, profile and auth/DRM/headers policies. Probe timestamps must be >= current resolvedAt; an old digest or earlier probe denies technical eligibility. Physical-source evidence is separately operator-provisioned. fingerprint.ts is synchronous/dependency-free, bounded to1MiB hash input; vector/WebCrypto cross-checks are authored but unexecuted. This is not a signature scheme or permission to retain secret-bearing URLs.

All ten domain record collections share global canonical ID uniqueness and canonicalId(provenance) checks. Provider's bare registry key, revision digest and control sequence retain their existing distinct namespaces. Invalid identities are rejected, never repaired. One shared budget enforces1000 channels and500 ContentItem records (movies plus episode content),1500 combined, across providers/generation/activation; byte/node bounds remain additional caps.

Trusted test adapters may return bounded plain objects or canonical JSON Uint8Array bytes. Future untrusted transport must cap received/decompressed bytes before calling parseBoundedJson. Byte limits apply before decoder/parser; semantic bounds follow parsing. Reflection, hidden/symbol key enumeration, Proxy traps and JSON.parse allocation are not hard heap-bounded by these helpers. Arbitrary hostile executable objects are outside this data contract; do not weaken OS sandbox requirements or report a hard memory ceiling. Real upstream feed adapters remain unimplemented and separately gated.

No dependency upgrades, production entry-point integration, TV operations, WGT rebuilding/signing, provider/hosting/workflow implementation or Git publication. Independently review then execute strict TypeScript, the full intended suite and22 Java assertions in a compliant sandbox with trusted fixtures. Phase03 Live TV and Phase04 VOD NOT STARTED.

## Phase03A final targeted correction — 2026-11-01

Source ready for independent review; execution acceptance BLOCKED. Latest intended inventory145 Node cases /93 core cases, with13 added cases in content-second-corrections.test.mjs. No current typecheck/test/Java/vector execution PASS. Original Java verifier and22 assertions unchanged.

Revocation remains irreversible in this in-memory trust model. A fully authenticated/digested/binding-valid candidate may update revocationRef while status stays revoked and all other pinned fields remain unchanged. Reads/rollback retain latest committed evidence; rollback validates original inputs before applying sticky denial. Incomplete, invalid or unauthenticated updates cannot learn new evidence. Policy ordering determines latest evidence, not the spelling of reference IDs.

exportedPath artwork is schema-valid but deliberately NOT publication-eligible. Current artwork eligibility requires an approved URL plus provider/grant/territory checks. No local asset delivery or fallback is implemented; separate approval is required.

Additional tests cover evidence A->B, unrelated updates, unrevocation/rollback, invalid and interrupted updates, real suspended revision/body/catalog digest operations, caller revocation during digest, raw JSON byte/Unicode boundaries and fingerprint1MiB/+1. Raw JSON permits trailing document whitespace, while canonical publication/controlled-ingestion gates remain stricter; extra trailing values reject. Escaped lone-surrogate JSON remains representable and hashes through JSON escaping; malformed UTF-8 bytes reject. All execution remains NOT EXECUTED pending approved sandbox. No production behavior, dependency, TV, WGT, provider or infrastructure changes.
