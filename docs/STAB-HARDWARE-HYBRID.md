# STAB hardware baseline and Model A Hybrid gap analysis

## Release evidence

Samsung UE50M70HAUXXH, Tizen 10.0, ARMv7 32-bit. STAB-5d6e59c, release evidence commit 9806ff0. Local hardware-tested baseline under %USERPROFILE%/lori-releases/hardware-tested/STAB-5d6e59c-9806ff0/LORITVDev.wgt. SHA-256 0f3cf6aa39b0e50317cd7b69f8d26f68f03541ab3a17eab664e98ccbf5288ec7, verified after copying the actual installed input. Original permanent release retained. Widget urn:lori-tv:dev, package LoriDv0001, app LoriDv0001.LORITVDev. Version 0.1.0 comes from the package. No independent live version readback.

P0-01 resolved. The official install-permit returned success but did not by itself resolve the failure. The full Dev application ID worked for removal. Even a clean install failed with spaces. The SDK constructs the remote path without quoting it. A byte-identical copy named LORITVDev.wgt installed successfully (exit 0, SDK 27.426 s). This strongly implicates filename handling. The installer gave no explicit root-cause code. No protected pilot registration disappeared. Local evidence in %USERPROFILE%/lori-evidence/STAB-permit-1798072441272, including cleanInstall.log, cleanNoSpaces.log, launch.log, before.txt and final.txt.

**Packaging convention for future WGT releases.** Use the application suffix as the filename stem, ASCII letters and digits without spaces, in a path without spaces. Example LORITVDev.wgt. If the SDK emits a display name with spaces, copy to a fresh directory and verify identical SHA-256 before transfer. Never rename IDs or change manifest fields, certificates or signed bytes to achieve this. apps/tv/scripts/package-dev.mjs already uses LORITVDev.wgt for CLI output.

## Manual acceptance

Owner statement in this session: “Pronari konfirmon se testet fizike funksionojnë në Samsung UE50M70HAUXXH me Tizen 10.0.” General manual confirmation recorded separately from individual results. No new device actions or timing measurements. SDK launch exit 0, PID 14805, 5.886 s wall time for the command only. Render, navigation, playback, memory and buffering metrics UNAVAILABLE. Historical non-browser regression 812/812. Browser integration BLOCKED (NO_BROWSER). No new regression or signing run.

| ID | Check | Status | Missing observation |
|---|---|---|---|
| HW-01 | Cold start and launch | UNAVAILABLE | SDK launch PASS. Cold-start visual readiness not isolated. |
| HW-02 | Home rendering | UNAVAILABLE | Individual manual result not specified. |
| HW-03 | Posters, typography, layout | UNAVAILABLE | Individual manual result not specified. |
| HW-04 | D-pad, OK, Back and focus | UNAVAILABLE | Individual manual result not specified. |
| HW-05 | Movies, series, seasons, episodes | UNAVAILABLE | Individual manual result not specified. |
| HW-06 | Search and focus restoration | UNAVAILABLE | Individual manual result not specified. |
| HW-07 | AVPlay picture, sound, pause, resume, replay | UNAVAILABLE | Individual manual result not specified. |
| HW-08 | Profile switching and isolation | UNAVAILABLE | Individual manual result not specified. |
| HW-09 | PIN and parental restrictions | UNAVAILABLE | Individual manual result not specified. |
| HW-10 | Watchlist add and remove | UNAVAILABLE | Individual manual result not specified. |
| HW-11 | Continue Watching and progress | UNAVAILABLE | Individual manual result not specified. |
| HW-12 | Persistence after reopening | UNAVAILABLE | Individual manual result not specified. |
| HW-13 | Samsung Home, exit and relaunch | UNAVAILABLE | Individual manual result not specified. |
| HW-14 | Continuous stability | UNAVAILABLE | Confirm at least 30 minutes without freeze or crash. |

UNAVAILABLE means the evidence does not establish the individual result. It makes no assertion about whether the owner attempted the scenario.

## Model A Hybrid

Scope follows ROADMAP and PACKAGE-3B-UNIVERSAL-CONTENT-ECOSYSTEM. COMPLETE means the named code-level capability is present in the inspected scope. PARTIAL means conditional, fixture-based or lacking an end-to-end production path. MISSING means no working implementation found in the inspected paths. UNVERIFIED requires external or device evidence. Paths below are relative to apps/tv/src unless prefixed with a repository directory. These are source observations, not new test results.

| Capability | Status | Evidence and boundary |
|---|---|---|
| Home, D-pad dispatch, focus and Back stack | COMPLETE | frame.ts, input/remote-input.ts, focus/focus-manager.ts, navigation/navigation-stack.ts implement the shell. |
| Production parity with Dev | PARTIAL | main.ts starts with createCatalogService([]), MemoryStore, persistent false and an empty approved media set. main-dev.ts composes the richer experience. |
| Canonical identity and catalog separate from stream availability | COMPLETE | identity/work-key.ts, catalog/unified.ts and catalog/title-match.ts provide independent work keys and title links. |
| Dynamic modern/classic catalog, TMDB metadata, IMDb links, discovery rows and collections | PARTIAL | content/tmdb-part.ts, services/catalog-publisher/src/{tmdb-map,discover,rows}.mjs and services/catalog-api/src/api.mjs. Packaged index and optional signed service differ. No verified complete live inventory. |
| Movies, series, season and episode browsing | PARTIAL | app/screens.ts, app/catalog-service.ts, app/next-episode.ts and app/catalog-feed.ts. Verify remote pagination, specials and restart across revisions. |
| Local title, alias and people search, recent queries | COMPLETE | search/index.ts folds terms, scores matches and stores recents. |
| Exhaustive cross-provider search and large catalog performance | PARTIAL | app/catalog-feed.ts evicts unprotected additions within a cap. A resident index alone cannot prove full remote coverage or Samsung latency. |
| Progressive provider discovery, deadlines and origin filtering | COMPLETE | providers/discovery.ts tracks responses and filters candidate formats and origins. main-dev.ts wires discovery. |
| AutoStream quality ranking, verification and fallback | PARTIAL | resolver/ranking.ts, net/media-preflight.ts, app/playback.ts and player/session-controller.ts. Real authorized independent sources and failover still need joint acceptance. |
| Rights, availability, signed catalog, freshness and revocation | PARTIAL | content/eligibility.ts, content/publisher.ts, content/catalog-trust.ts, providers/registry-recovery.ts. Conditional bootstrap and recovery checks exist. Production authority and end-to-end operational proof remain open. |
| Optional M3U, Xtream and Jellyfin | PARTIAL | sources/{connector,m3u-library,xtream-library,jellyfin-library}.ts. User sources are optional. Fixture transport cannot establish licensed live delivery. |
| Authorized add-ons | PARTIAL | addons/{user-addons,stremio-client,stream-filter}.ts. Requires signed enablement, opt-in and permitted origins, no unrestricted add-on access. |
| Optional TorBox and Real-Debrid | PARTIAL | providers/owned-media.ts uses injected broker/account ports. No verified real account path in STAB. |
| Dedicated Plex connector | MISSING | No corresponding connector in sources/ or providers/. Optional, not an MVP dependency. |
| Official-app handoff and LORI Home | PARTIAL | home/handoff.ts, home/launcher.ts, main-home.ts. Separate launcher and refresh hooks do not prove app-specific deep links. |
| Live TV, variants, channel merge, XMLTV and EPG | PARTIAL | live/{channel-merge,xmltv,epg-match,guide-store,variant-fallback}.ts. main-dev.ts loads synthetic fallback. Need authorized programming and guide freshness evidence. |
| Sports Center and live event availability | PARTIAL | sports/sports.ts, sports/sports-fixture.ts, app/screens.ts. Fixture events do not establish match rights or live schedules. |
| AVPlay, HTML5, tracks, subtitles, quality, zapping, sleep and health | PARTIAL | player/{avplay-port,sidecar-subtitles,quality-menu}.ts, app/player-view.ts, live/{zapping,sleep-timer,stream-health}.ts. Platform and track support vary by source. |
| Protected DASH/DRM playback | UNVERIFIED | player/shaka-session.ts is laboratory code outside LORI builds. The routing interfaces do not establish authorized license acquisition or TV codec support. |
| Mini-player and simultaneous PiP | PARTIAL | player/mini-player.ts has guarded resizing. No verified simultaneous second decoder. |
| Profiles, parental controls, PIN and child restrictions | PARTIAL | profiles/profile-service.ts and main-dev.ts guard restricted actions. Verify isolation after relaunch. |
| Watchlist, history, Continue Watching and rewatch | PARTIAL | storage/stores.ts, progress/policy.ts and app/next-episode.ts cover local state. Cross-session external episodes require evidence. |
| Device durability and confidential credential storage | UNVERIFIED | storage/kv.ts and storage/credentials.ts include fallback modes. Successful launch does not prove durable secure storage. |
| Full user-state export and restore | MISSING | No complete supported round trip found in storage/. Manager export is not a TV user-state backup. |
| Remote PWA and relay | PARTIAL | apps/remote/app.js, remote/relay-client.ts and services/remote-relay/src/state.mjs. main-dev.ts enables the bridge conditionally. |
| Voice search on target TV | UNVERIFIED | Phone speech input exists in apps/remote/app.js. Text search and input/tizen-keys.ts alone do not demonstrate speech recognition. |
| Cast catalog, URL and selected files | PARTIAL | remote/relay-client.ts, cast/cast-url.ts and cast/cast-file.ts validate messages and file budgets. Full phone-to-TV transfer remains unproven. |
| Consented whole-phone screen mirroring | PARTIAL | home/handoff.ts targets Samsung Screen Mirroring. No end-to-end supported screen capture and receiver path found in cast/ or apps/remote. |
| Manager controls, imports, roles and export | PARTIAL | services/manager/src/{server,auth,imports,providers,export,audit}.mjs. Service code exists. Signed operator-to-device propagation needs acceptance. |

## Priority after hardware closure

1. Preserve this baseline and collect missing individual observations, especially restart persistence and sustained use.
2. Prove one authorized end-to-end title and one episode with signed metadata, independent rights and device-compatible media. Exercise delayed discovery, selection, fallback, revocation and resume across restart. Do not require personal subscriptions or treat metadata as playback rights.
3. Validate one authorized live feed with XMLTV, channel switching and guide expiry. Measure on Samsung separately from PC.
4. Close production trust and data continuity before promoting any gated Dev capability. Keep Remote, Cast, Home and optional connectors independent. No production changes approved here.
