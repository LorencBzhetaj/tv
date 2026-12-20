# B5 stabilization and B4 local evidence

## Continuation from bb3dd0d — READY_FOR_REVIEW

The following results supersede the earlier scope notes below. No deployment or hardware action occurred.

### Validation

Local Docker Node 24.22.2, network disabled, UID 10001, one CPU, 1 GiB memory, 64 PIDs, read-only inputs and 128 MiB scratch. Node transform-types with a temporary resolver loaded the TS entries in scratch in place of esbuild in ts-load and content-fixtures. Test assertions were retained. The source isolation checks used the existing Dev bundle. No freshly built bundle was tested.

|Final run|Pass|Fail|Skipped|
|---|---:|---:|---:|
|Selected TV suites and catalog API, 38.516 s|372|0|0|
|Catalog API again in service run|15|0|0|
|Catalog publisher|14|0|0|
|Manager|24|2|0|
|Remote relay|18|0|0|
|Distinct executed checks|428|2|0|

Earlier runs caught outdated first-page interception and a test expecting registration order instead of ProviderEngine's sorted ID order. Updated fixtures retain the wrong-key and reversed-arrival assertions. Sandbox layout errors from missing shared fixtures were corrected before these counts.

The Manager lineup-series and rights-export tests reached child scripts sign-lineup.mjs and publish-addon.mjs and failed with ERR_MODULE_NOT_FOUND for esbuild. A clean scratch invocation of node scripts/build-dev-stage.mjs also exited 1 at that import. Services have no separate compile/build script. Their src and bin mjs syntax checks passed. The full scripts/test.mjs workflow requires production, Dev and Home builds first and remains unverified.

Local cache had only the JS packages for the pinned toolchain. The earlier Linux tool directories contained no files. No installation or fetch. An existing SHA-512 checked cached TypeScript 5.9.3 archive ran in scratch. The unmodified tsconfig yielded seven DOM iterator diagnostics in screens.ts, main-home.ts, xtream.ts, fixture-network.ts and credentials.ts. The same strict check with --noEmit --lib ES2022,DOM,DOM.Iterable passed. This is supplementary evidence. Restore TypeScript 7.0.2, @typescript/typescript-linux-x64 7.0.2, esbuild 0.28.2 and @esbuild/linux-x64 0.28.2 against package-lock before standard acceptance.

### Functional changes

- One bounded upstream season snapshot per series and season. API v3 cache keys, SHA-256 revision and total, first request with offset=0, continuation with revision, 409 on stale revision. Client refuses partial pages, duplicate episode numbers and revision changes. A simulated upstream season zero containing 3,500 episodes survived real API/client paging in order with one upstream read. Keep the API-first rollout order. Old clients can read the first page only. A consistently stale cached snapshot can still be used under existing TTL rules.
- Static enrichment reports omitted seasons and oversized episode sets. Packaging refuses oversized seasons and excess shards. Reader refuses missing parts or duplicate episodes. Discovery preview budgets remain bounded. Full static ingestion beyond those budgets remains unsupported.
- Serialized progress writes use the starting profile and preserve completion through Back. External special, rewatch, resume offset and rejection of a one-minute clip for a 45-minute episode were simulated. Details now requests focus on the last watched episode's page. Rebuilt DOM, focus, next-episode availability after restart and physical remote behavior remain unverified.
- Aborting a shared reader releases it promptly. Final consumer cancellation reaches fetch. Tests use simulated transport. Search documentation cache is incremental via WeakMap, but changes still invalidate the ordered list and search document array. Dynamic room is 2,000 minus packaged entries. With a full package there is no dynamic insertion capacity. Reserve a measured working set before increasing memory limits.
- Discovery exposes an early batch and a deterministic complete batch. Concurrent provider deadlines, cancellation and the existing eligibility gate, health, quality ranking and attempt budget remain in force. A delayed better source does not interrupt successful playback. Late alternatives are consulted on exhaustion, including midstream fallback. There is no assumption of live provider availability.

### B4 and security

The TV tool passed node --check only. It records Movies and Series render, Details and season-to-episode readiness, focus steps, search, IndexedDB open/read and heap change, and checks admission counts and missing measurements. An existing benchmark key stops the run. The 5,000 packaged case reports unsupported because bench-limit and TMDB_LIMITS cap packaged works at 2,000. The existing PC results below are historical synthetic data. No Samsung results this run.

ProviderEngine validates descriptor parity and origins. Manager disables changed trust details, refuses reactivation of revoked IDs and bounds health probes. The TV checks signatures, sequence conflicts and expiration on incoming registry publications. **Release risk** in apps/tv/src/providers/provider-control.ts lines 20–22 and 54–59: cached startup trusts parsed local registry state without re-verifying a signed envelope, and the KV write error is swallowed before reporting applied. A restart after a failed write can lose a new revocation. Require durable acknowledgments, authenticated restart state and rollback/failure tests before relying on this boundary. Storage credentials use handles and session fallback. URL redaction covers known patterns only. Avoid logging raw URLs. No provider origins, credentials, entitlement rules or signing settings changed.

Keep TMDB/IMDb metadata independent of M3U, Xtream, Jellyfin and approved add-on adapters. Debrid remains optional and gated. Official app handoff stays outside direct media discovery. No new provider or service was enabled.

## Historical checkpoint

Base 3910ae0 on checkpoint/b0-2026-11-21. Local work only. No release candidate.

## Scope and remaining defects

- A1. Existing Details retry/reset in apps/tv/src/app/screens.ts requires an offline-to-online UI regression on a rebuilt app.
- A2. Existing incremental catalog indexing is exercised below. No comparable pre-change measurement was collected.
- A3. Previously the API could return a fitted prefix without a continuation. The v2 season cache separates offsets. Deploy API before client if approved. The first page retains the old route. New clients follow contiguous offsets for up to 32 pages and 5,000 episodes and reject duplicate numbers across pages. Specials use season zero. Old cached first pages without nextOffset can look complete. Separate requests can span upstream changes. Require a consistent revision and invalidate old client entries before claiming completeness. Audit static limits in services/catalog-publisher/src/enrich.mjs, discover.mjs and TV tmdb-part.ts separately.
- A4. The existing main-dev.ts working set remains bounded. Exercising the catalog directly at 5,000 bypasses the entry-point budget. It does not prove eviction or persistent storage scalability.
- A5. Find a Source history, next episode on demand, completion and rewatch still require integration coverage.
- A6. Search page results now deduplicate across pages. Verify remote focus restoration and season restoration after navigation and reload.
- A7. Previously losing requests could continue after a timeout or replacement. Feed cancellation now propagates to fetch when the last consumer releases. An individual cancelled consumer may still await a shared response. Retain generation checks. Short-clip handling needs separate provider coverage.

## Local evidence

Network-disabled Node 24.22.2 Linux container, read-only inputs, one CPU, 1 GiB RAM, disposable scratch. Node transform-types and temporary resolver replaced the esbuild loader in scratch. Existing dev bundle only. Standard esbuild rebuild, strict typecheck and full regression gate outstanding.

63 passed, 0 failed, skipped or cancelled in 9282 ms across catalog-client, catalog-feed, catalog-transport, catalog-api, p3-w1-discovery and providers-resolver. Includes the earlier 45. Provider tests use doubles. No live source, app launch or hardware acceptance.

Run each size in a separate isolated Node process at repository root with node --experimental-transform-types --expose-gc --import ./tools/tv-regression/b5-resolve.mjs tools/tv-regression/b5-host.mjs SIZE.

|Synthetic movies|Build ms|Merge 20 plus lookup ms|50 searches p95 ms|Retained heap delta MiB|
|---:|---:|---:|---:|---:|
|453|8.125|5.291|1.255|0.543|
|500|6.692|4.997|0.971|0.602|
|1000|7.997|9.407|3.440|0.856|
|2000|7.955|12.372|1.821|1.478|
|5000|11.869|30.511|7.171|3.363|

Single samples with pre-parsed inputs. Heap after forced GC excludes initial fixture creation and misses peak RSS. The 453 case approximates starter size only. Compare multiple runs against the base before drawing speedup conclusions.

## Acceptance and rollback

Use tools/tv-regression/b4-bench.mjs on separately approved builds at starter, 500, 1000, 2000, feasible 5000 and full catalog. Verify actual admitted counts. Record cold/warm startup, Movies and Series first focus, remote key latency, title and season load, search, merge, IndexedDB transactions, peak memory and repeated navigation drift. Historical cold 15.8–18.2 s, Movies 1.5–3.3 s and remote median 136 ms motivate provisional goals of cold 3.5 s, warm 2 s, Movies 700 ms and median remote 100 ms. No new TV measurements.

Provider discovery still waits for Promise.all. Test partial results with one slow provider, preserve ordered fallbacks and cancel late work before changing selection. Keep metadata, playback permission and device compatibility independent. No provider onboarding or Manager trust change. Keep sports schedules separate from licensed media.

No migration or deployment occurred. For rollback restore the previous client before the previous API, isolate caches by version, and recheck previous Package 2/3 behavior. Never roll back signed revocation state. Block signing until normal build, full suites and package review pass.
