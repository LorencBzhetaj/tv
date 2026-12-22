# B4 integrated Dev acceptance — READY_FOR_REVIEW

Local only. Start 3b94879 on checkpoint/b0-2026-11-21. Code through 06043ed. No signing, installation, device connection, provider activation, user-data access or deployment. B5 accepted as a local checkpoint. [B6 matrix and security design](B6-INTEGRATION-GATES.md).

## Frozen inputs and result

Evidence root on the build PC: C:\Users\Krris\AppData\Local\LoriTV\B4-3b94879-3o1lwiv. Only outFinal\dev is the unsigned candidate. Do not include adjacent manifests, logs or Inspector fixtures in a widget.

|Evidence|SHA-256|
|---|---|
|outFinal/dev-inventory.json (all 1,262 paths)|4909d793f51832f7a3b2b769d33e2acfbcb5a009001850b30150dae60ce15759|
|stage.csv (paths, sizes, hashes)|5413d35dfd5ea97ae8a4161281c724fff3ec51b8cc10617904f7c00c8f273bed|
|app.js|3f143b24121fea6a11d0a13a29bcfd6a0f846aed0a4395ccb19fe1e17e211c2a|
|Original tmdb-b5/tmdb.json|c0ff220fef7f22085f23283746d82737fd634bb462937a9ab57ee65e777f9df8|
|SHA256SUMS.txt (reports and inspector fixture manifest)|16b806abe1d8f628ec1938c65b41f16b80a032f7b73e57ff9ecc7e3437846f34|

Clean scratch builds produced identical inventories. The package identity is LoriDv0001.LORITVDev, widget urn:lori-tv:dev, version 0.1.0, tv-samsung 10.0, index.html. Manifest and HTML CSP matched. Reused package2.json, no add-ons, relay, provider simulation or catalog service enabled. The network-enabled Dev profile permits only https://download.blender.org, https://images-assets.nasa.gov and https://video.blender.org for media and connections alongside self, no subdomains. Default none, scripts, objects, images and styles self only, base and forms none. Existing privileges filesystem.read, tv.inputdevice, application.launch, application.info, keymanager and internet. This profile supports local package fetch. The default offline build uses connect-src 'none' and cannot fetch the data. No media request was made.

|Component|Files|Bytes|
|---|---:|---:|
|app.js|1|336176|
|data/index.json|1|255907|
|data/titles|15|1492577|
|data/seasons|337|38359333|
|media/tmdb including logo|899|22905827|
|Local MP4s|2|3869534|
|Other runtime files|7|54334|
|Total|1262|67273688|

Initial TMDB parsing is the 255,907-byte index, 453 titles and 52 rows, excluding bundled app data. No detail reads at parser startup. 228 movies and 225 series, 440 IMDb IDs, publisher coverage 74 anime and 12 collections. Packaged content was compared byte for byte against repacking the approved original. The parser exercised every title and 3,255 populated seasons of 3,747 listed, 150 populated specials seasons of 152 listed, 263,765 supplied episode records, longest 2,868, 3,381 reads, 413 evictions and zero read errors. 492 summary-only seasons must show unavailable or retry, never invented episodes. This verifies supplied episode numbers and ordering, not completeness against an online source. All 898 WebP files matched their local copies. Credential-pattern scan of text assets passed. No claim of universal secret detection.

The previous stage could silently lose later seasons of Lecture Room (556), and another title used years through 2026. Packaged detail summaries alone now allow 600 unique summaries with identifiers 0–9999. Remote limits, 2,000-title cap, 3,000 episodes per season, 12 files per season and shard bounds remain. Test the cost of rendering the 556-button bar and long episodes on device.

## Reproduction and evidence

Use B5's offline Linux sandbox and fresh source copy, existing linked dependencies and read-only mounts of packed at /packed and tmdb-b5/tmdb.json at /publication.json. Do not run in a live rollback build directory. From apps/tv:

~~~sh
node scripts/build-dev-stage.mjs --net-profile net-profiles/package2.json --seed publisher/seeds/lori-open.seed.json --catalog /packed
node ../../tools/tv-regression/check-b4-stage.mjs /publication.json
~~~

Run standard checks as in B5-LOCAL-EVIDENCE.md in a different clean sandbox. The first run flagged the validator's import of publisher code from TV scripts. Moved the independent check to tools/tv-regression. Isolation assertion unchanged. Final strict tsc, service syntax, TV static, default offline Dev, Home, integrated Dev, stage verifier, benchmark syntax and tests exited 0. TV 643, API 15, publisher 14, Manager 26, relay 18 and Samsung H PC 15 = 731/731, no failures, cancellations or skips. Java 22/22 included. regression.log excludes four URL/pattern-bearing lines, retains summaries. sources.csv covers 321 files in apps/tv, services/catalog-publisher and tools/tv-regression. rollback.csv records six rollback WGTS plus the installed-build candidate. Hashes unchanged during preparation. Verify against full independently approved originals before rollback.

## One separately approved Samsung session

Record model UE50M70HAUXXH, Tizen version, candidate hash, expected app identity, recording time, run mode, counts and pass/fail/not tested per item. No personal search terms, account values, tokens, screenshots of personal data or device identifiers. Each gate below needs approval before execution.

1. **Before signing.** Rehash all stage files, reject extras and links. Confirm rollback availability, signing continuity, DUID and current validity. Sign only an isolated copy. Verify XML signatures, references, manifest, privileges and signed inventory. Record exact signed hash. Do not sign benchmark tools.
2. **Before installation.** Verify model and registrations, especially Production, 09B, 10A and Dev. Existing Dev shares ID and may have version 0.1.0. Require confirmed data-preserving update support, an approved recoverable backup and owner approval of the signed hash. Compare non-sensitive profile counts, watchlists, progress and preference checks before and after. No automatic uninstall, downgrade, data reset or retry. A version change requires review and new hashes. Abort if preservation cannot be established.
3. **Offline hardware.** Use an approved isolated network condition. Launch Dev to Home. Check remote entry into Movies and Series, row/grid transitions, focus, long scroll, Back return, search in both categories, aliases, anime and collections. Confirm the catalog count. Select a long season, cross 60, go to the end, check specials, summary-only entries and retained focus. Confirm metadata-only titles remain unavailable. Use the local series and track clip for playback cancellation, subtitles, audio selection, partial progress, restart, resume, completion and rewatch. Use disposable approved test profiles to compare watchlists, history and preferences. Preserve existing profiles. A short fixture below progress policy is inconclusive. Check quality switching only with actual alternatives.
4. **B4 instruments.** Verify Dev inspector binding, a free private forwarding port, no pre-existing benchmark key and separate output directory. Configure LORI_TV with the confirmed target, LORI_SDB with approved SDK executable, LORI_APP=LoriDv0001.LORITVDev and LORI_INSPECT_PORT=9301. Use Node 24 and approved bash on a copy of the tools outside the repository. Authorize Dev-only kill/debug/relaunch, inspector forwarding, synthetic inputs and temporary benchmark storage explicitly. The commands below are proposals only.

~~~sh
node tools/tv-regression/b4-measure.mjs 9301 results real-cold --cold --runs 3
node tools/tv-regression/b4-measure.mjs 9301 results real-warm --runs 3
node tools/tv-regression/b4-bench.mjs 9301 results/real-grid 500 1000 2000 full
node tools/tv-regression/b4-measure.mjs 9301 results synthetic-500 --works 500 --runs 3
node tools/tv-regression/b4-measure.mjs 9301 results synthetic-1000 --works 1000 --runs 3
node tools/tv-regression/b4-measure.mjs 9301 results synthetic-2000 --works 2000 --runs 3
~~~

Real grid skips sizes exceeding actual supply. Synthetic warm-only reloads contain respectively 47, 547 and 1,547 extra in-memory index cards. Never count generated cards as real details, seasons or production capacity. Close each synthetic session and verify a normal reload returns to 453. Record cold process start and warm page reload separately, raw and adjusted, reported vs actual title count, parse and build, Movies and Series, first visible artwork and failures, focus median/P95 and movement, search, details, episode readiness, IndexedDB open/read and heap after GC. Verify physical remote separately. Targets cold ≤3 s, warm ≤2 s, heap ≤25 MB, focus P95 ≤120 ms, Movies target ≤700 ms and absolute ceiling 1,500 ms. Report target misses even within the ceiling. Missing values do not pass. Compare first run and last after 30 minutes of navigation for growth, hangs or lost focus.

5. **Simulations.** In the verified Dev inspector only, separately evaluate the hash-checked Inspector/window.js and discovery.js expressions with promise resolution. These run against private in-memory objects. No app injection into the widget. Require 2,000 starter titles, 400 insertions, 256 retained, 144 evictions, protected entries and search invariants. Require one early response, two total, obsolete cancellation. PC single-run batch median/P95 0.198/0.297 ms. No Samsung result. Playback fallback after a failed first candidate is covered by PC mocks, not by this discovery fixture.
6. **Approved online.** Use only reviewed eligible open seed items. Verify playback quality choices, cancel during preparation, resume and fallback. Observe at least 30 minutes of playback. The old Elephants Dream metric discarded all jumps ≥3 s, so 58.6 s counted in 70 s does not prove an 11.4 s freeze. Run Inspector/b4-hold.mjs during uninterrupted playback, compare sample wall and media deltas against direct observation and buffering events. Delayed samples with matching media advance indicate measurement loss. A flat clock across timely samples needs investigation. Never log URLs. With separate consent interrupt only an isolated test Wi-Fi path for 120 s, verify bounded failure, usable Back and explicit retry after restoration. No shared router changes. Separately authorize YouTube GROUP launch, confirm return focus and released playback. Real external provider credentials, add-ons and commercial playback remain excluded.
7. **Cleanup.** Verify benchmark override absent, no synthetic cards, 453 titles and unchanged original profiles. End inspector and remove only the test forward. Compare application registrations and verify no unrelated changes. If any step fails, stop and preserve sanitized evidence. Keep existing Dev if usable. Never assume a reinstall restores user data. Approved recovery order is the preserved 26fe8ef candidate then 10eefe1 only after hash, backup, SDK compatibility and separate rollback approval.
