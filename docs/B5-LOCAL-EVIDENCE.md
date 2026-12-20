# B5 stabilization and B4 local evidence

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
