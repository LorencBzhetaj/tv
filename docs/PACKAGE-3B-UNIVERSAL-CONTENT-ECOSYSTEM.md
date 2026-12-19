# Package 3B: universal content ecosystem (implementation plan, revised 2026-12-18)

**APPROVED by the owner on 2026-12-18 with D1–D7 and amendments; B1–B3 implemented, B4 measured on the TV (see §0).** Package 3 was accepted by the owner on 2026-12-18 as complete with its documented limits and open findings (`docs/PACKAGE-3-ACCEPTANCE-2026-12-17.md`). 3B comes before package 4. The retry fix `c28fd59` goes into the next integrated Dev build; no separate build is signed for it.

**Direction (owner, 2026-12-12 and 2026-12-18):**
- LORI is a hybrid universal catalog of modern and classic films, series and Live TV.
- Commercial providers stay open on the roadmap.
- Discovery, ranking and fallback are automatic.
- Personal IPTV or Jellyfin is never required.
- Official apps are a secondary route.
- Blender and public-domain films are **validation seeds, not the catalog**.

## 0. Status, 2026-12-18 (one Dev build signed and installed for B4; nothing pushed or deployed)

**Owner decisions (2026-12-18):**
- **D1:** extensible multi-provider architecture, authorized provider integrations and opt-in authorized add-ons; no dependency on a single provider.
- **D2:** local development first; the VPS is not modified or deployed to.
- **D3:** reuse the Dev signing infrastructure after verification; production trust unchanged.
- **D4:** no paid licensing commitments now.
- **D5:** detect compatible installed official apps automatically; handoff stays secondary to LORI playback.
- **D6:** prepare broadcaster permission templates; send nothing.
- **D7:** personal, non-commercial TMDB use continues under its terms.

**Amendments kept as acceptance rules:** search coverage is separate from cache size (remote search through the catalog service, B5); discovery, parallel resolution, ranking, health learning, de-duplication and fallback stay automatic; a provider registry in LORI Manager; subtitle discovery with language priority (sq, en, it by default); anime, collections, franchises, specials and exact season/episode ids; automatic refresh of new episodes, upcoming releases and availability; metadata never makes a title playable; **real provider integration remains a deliverable: fixtures and public-domain seeds do not satisfy final acceptance.**

| Workstream | State | Evidence |
|---|---|---|
| B1 identity | Done (host) | IMDb ids for films and series reach add-ons as `tt…` and `tt…:s:e`; specials kept as season 0. Tests `p3b-identity-rows` |
| B2 publisher | Done (PC run) | 52 rows: 10 lists, anime, genres, 12 collections, 12 streaming-service rows (region AL→GB→US). Run 2026-12-18: 453 works (228 films, 225 series), IMDb 223/217, 3,747 seasons (2,734 with episodes, 152 specials), 74 anime, 0 failures, 0 rate limits. Output outside the repo (`~/.lori/catalog-out/tmdb-3b`, 26 MB JSON + 57 MB images). Only 1 upcoming film passed the region filter |
| B3 screens | Done (host + DOM tests) | Filters (playable now, genre, decade, language), What tonight, named rows, availability badges, coming dates, collections, new/next episode, Look for a source (plays only if a source is found), subtitle language priority; add-on subtitles only from approved https origins |
| B4 size | **Measured on the TV, build not accepted** | `docs/PACKAGE-3B-B4-ACCEPTANCE-2026-12-18.md`. Cold start about 18 s because the catalog is inside `app.js`; the remote could not enter Movies or Series with 453 titles (fixed in `1ec167f`, not installed); 2,000 titles with episodes do not start. B5 design and cache limits are in its §5 |
| B5 catalog | **Done on the PC, not on the TV** | `docs/PACKAGE-3B-B5-REPORT-2026-12-19.md`. Catalog in separate files, complete seasons, bounded memory, paging, universal search through the local service |
| B5 service hosting | Waiting | catalog-api serves the 3B rows (upcoming, now playing, on the air, airing today, anime) with fixed queries; deployment waits for D2/D3 |
| Provider registry (req. 3) | Manager done (host); wired into the TV app on 2026-12-19 (PC tested, test signature) | Manager: create with written basis and exact origins, activate, deactivate, revoke (final), trust change resets to disabled, health check through the SSRF-safe fetcher, signed-ready `provider-registry.json` with a growing sequence. TV: the signed registry narrows the approved origins, refuses older files and keeps revocations; shown in Sources |
| B7 / D5 apps | Done (host) | Installed official apps are detected from the TV app list and marked in Where to watch; handoff after LORI's own playback |
| D6 letters | Drafted | `docs/templates/BROADCASTER-PERMISSION-REQUEST.md` (EN, SQ, FR). Not sent |
| B6 / B8 real providers | Waiting | Needs a provider with a written basis (D1) and a signed build listing its origins |

**Acceptance checklist keeps:** finding 4, Back from YouTube lands on Samsung Apps instead of LORI; the long Wi-Fi outage regression not yet repeated on the current build; `c28fd59` goes into the next integrated Dev build.

**Next:** approval for one Dev signing and installation of B5, then TV acceptance (B5 report §8).

## 1. The honest frame

| Layer | What 3B delivers | Limit |
|---|---|---|
| **Catalog (what you can see)** | Every film and series TMDB knows, with seasons and episodes, rows and filters, whether or not it plays | Needs TMDB (D7); fresh rows need a catalog service (D2) |
| **Playback inside LORI** | Every authorized source the owner enables is found, ranked and used automatically | The research (57 candidates) found **no** authorized source that lets a third-party app play modern commercial films directly. Inside LORI they play only through: an authorized add-on the owner chooses, the owner's own source, or a licence (D4) |
| **Official apps** | "Watch on <app>" for titles the owner's apps carry | Opening the exact title is unproven; Back currently lands on Samsung Apps (finding 4) |

A modern film will therefore appear in LORI with one of four clear states: **Plays in LORI** · **Plays from your source** · **On <app>** · **Not available**. Metadata never makes a title playable.

## 2. Findings from the completed research (only actionable items not yet built)

Sources: Competitive-02 (2026-12-05: SigmaPlay, IMD TV, StremioK), Competitive-03 and Content-Ecosystem-02 (2026-12-10: IPTV Deck, Finally, Dulo, 57 providers), and the Final-Spec-03 analysis (Haven, Nura Player). The items already built are not repeated here: Blender hosts, the stronger media check, providers on Play, merging titles, stall rules, "Where to watch", Jellyfin, the recovery ladder, the Sources panel and format learning.

| App | Already used in LORI | Still actionable in 3B | Rejected |
|---|---|---|---|
| **SigmaPlay** | Stale-result tokens, resume guard, "Where to watch" chips | Streaming-service rows as browse filters (B2/B3); Back returns to the exact row and tile (B3) | Embed-aggregator playback; API key in the client |
| **Stremio / StremioK** | Add-on protocol, started-means-playing, reload once then next | **Stremio ids `tt…` and `tt…:season:episode`** are what add-ons expect: this is B1 | Torrent and debrid paths |
| **Haven** | "Tried first / next" ranking, data-only add-ons | — | Remote-code extensions, torrents, debrid |
| **Nura Player** | Recovery values, one decoder, encrypted store | — (a backend proxy for TMDB is not needed: the publisher builds static data) | — |
| **IPTV Deck** | Stall rules, merge by id then title + year, never by title alone | A **large-list test on the TV** before B4 sets its size; guide country pass and time offset (B8); sports by guide (later) | Android-only engines |
| **Finally** | "Every film once, the best version starts" | **Discovery filters: genre, decade, language, quality, "What tonight?"** (B3); a small channel reference list for Albania and Italy (B8) | — |
| **Dulo** | — | — | **Unsuitable.** The report `competitive-03/03-DULO.md` exists but stopped at the old address: the site refuses our crawler and moved to dulo.foo, which was not opened. No licence, API or Samsung app found; streams are treated as not authorized. No UX findings |
| **ElixorApp** | — | — | **No report exists.** Nothing is assumed |

## 3. Workstreams

Each workstream lists: exists, to build, real providers, coverage and playback, Samsung, network and infrastructure, and alternatives.

### B1. Identity end to end (films, series, episodes)

- **Exists:**
  - the publisher reads `imdb_id` for films (`tmdb-map.mjs`);
  - the TV matches by TMDB/IMDb id, else by title, year and length (`catalog/title-match.ts`, W2);
  - the add-on client and discovery.
- **To build:**
  - the TV keeps IMDb ids (`content/tmdb-part.ts` drops them today);
  - the publisher fetches `external_ids` for series;
  - episode ids `tt…:S:E`;
  - a title without an id is never sent to an add-on.
- **Real providers:** every Stremio-protocol add-on depends on this. Without B1 no add-on can be asked for a modern title.
- **Coverage and playback:** ids for all 46 films and all 57 series in the snapshot. Playback changes only if an enabled add-on answers.
- **Samsung:** data only; no risk.
- **Network:** none.
- **Alternative:** match by TMDB id for add-ons that accept it; else title, year and length (already built).
- **Acceptance:** a fixture add-on is asked for a modern film and for one episode by the correct id; a title without an id is not sent; privacy text unchanged (A4).

### B2. Publisher rows and data

- **Exists:**
  - the TMDB publisher with trending, popular and top rated for films and series;
  - genres, cast, certification, trailers and watch providers;
  - seasons loaded on demand in the service.
- **To build:**
  - Upcoming (with dates), By genre, Collections (film series), and By streaming service (watch providers for the owner's region);
  - all seasons with episodes (today 120 of 347);
  - a coverage report: how many titles have offers in Albania and on which services.
- **Real providers:** TMDB (metadata only). JustWatch data comes through TMDB's watch providers, with attribution.
- **Coverage:** the packaged catalog grows from 103 titles to a size set by B4. The live service (B5) reaches the full TMDB catalog. **Albanian offer coverage is unknown until the report runs.** If it is thin, use a neighbouring region only for display, labelled as such.
- **Playback:** none by itself.
- **Samsung:** none (PC side).
- **Network:** TMDB calls from the PC, within personal use (D7).
- **Alternative if TMDB ends:** Wikidata facts plus LORI text and free images (Contingency plan, Competitive-03 §09).
- **Acceptance:** each row has its query, limits and tests; the coverage report is in the repo; output is signed with the Dev key.

### B3. Screens and filters

- **Exists:** Home rows, Details, seasons and episodes, Search, Watchlist, the "Where to watch" chips, the Sources panel, EN/SQ.
- **To build:**
  - Genre, Collection and Service screens;
  - Upcoming with release dates;
  - filters: genre, decade, language, quality, **Playable now**;
  - "What tonight?";
  - the four availability states from §1 on tiles and Details;
  - Back returns to the exact tile.
- **Real providers:** none needed.
- **Coverage and playback:** shows the real state; never promotes a title to playable.
- **Samsung:** keep the existing focus model, and keep lists bounded and virtual (IPTV Deck lesson).
- **Network:** none.
- **Alternative:** none needed.
- **Acceptance:**
  - a keyboard walkthrough in EN and SQ at 1600×900;
  - focus is never lost;
  - no metadata row changes availability;
  - "Playable now" shows only titles with a passing source.

### B4. Larger packaged catalog (offline base) and the next integrated Dev build

- **Exists:** packaged snapshot (2026-12-03, 103 titles), projection cache, IndexedDB.
- **To build:**
  - a size ladder of 500, 1,000 and 2,000 titles, measured on the TV for start time, memory and scrolling;
  - choose the largest size that stays within the package 2 values.
- **Real providers:** none.
- **Coverage:** expected 1,000 to 2,000 titles offline. This is an estimate to be measured, not a promise.
- **Playback:** unchanged.
- **Samsung:** the main risk. IPTV Deck reports 2023 Samsung sets failing on large libraries. Hence the measurement first.
- **Network:** none; one signed Dev build that also carries `c28fd59`, B1 and B3. **It needs your signing and install approval at that time.**
- **Alternative:** keep a smaller packaged base and rely on B5 for the rest.
- **Acceptance:** start, memory and scroll within package 2 values; all package 3 regression rows still pass; data kept.

### B5. Live catalog service

- **Exists:**
  - `services/catalog-api` (signing, bounded cache);
  - the TV catalog client, trust, transport and refresh with last-known-good and revocation (host tested).
  - **None of it is connected.**
- **To build:**
  - connect the TV client;
  - search of the whole TMDB catalog through the service;
  - fresh rows;
  - seasons on demand.
- **Real providers:** TMDB through LORI's own service. The key stays on the server.
- **Coverage:** the full TMDB catalog for search and Details; rows refreshed daily.
- **Playback:** unchanged.
- **Samsung:** fetch over `connect-src` to one new exact origin, verified on the TV.
- **Network and infrastructure:**
  - a host (D2);
  - a signing key (D3 / DEC-10);
  - one new origin in the signed package, which means a new Dev build;
  - production remains under DEC-24.
- **Alternative:** a packaged catalog rebuilt from the PC and reinstalled (works today; no freshness).
- **Acceptance:**
  - new rows appear without reinstalling;
  - service off: the packaged catalog still works;
  - a tampered or expired feed is refused;
  - no TMDB key on the TV.

### B6. Real providers (one adapter at a time)

- **Exists:**
  - ProviderEngine, the gate, discovery and ranking;
  - add-ons (off by default, kill switch, disclosure);
  - M3U, Xtream and Jellyfin connectors (fixture-accepted, package 3).
- **To build:**
  - per provider: a written basis, its exact origins, an adapter only if the generic ones do not fit, and real playback on the TV;
  - package 4's one-command origin update makes each new origin cheap.
- **Real providers that are feasible:**

  | Provider type | Feasible | Gives |
  |---|---|---|
  | An add-on the owner chooses and is entitled to use | Yes, after B1 | Whatever that add-on is licensed for |
  | Open catalogs: Internet Archive, Wikimedia, ESO, ESA/Hubble | Yes | Classics and documentaries (up to 246 public-domain candidates to review; ESO docs) |
  | The owner's legal IPTV / Xtream subscription | Optional | Live TV and VOD of that subscription |
  | The owner's Jellyfin or Plex | Optional | The owner's library |
  | A licensed distributor | Only with D4 | Modern films inside LORI |
  | Pluto, Plex, Rakuten, broadcasters | **No direct route**; no public playback API found | Official app only |

- **Coverage and playback:** add-ons are the only route that can make modern titles play without the owner's servers. How much they cover depends entirely on which authorized add-on the owner chooses.
- **Samsung:**
  - AVPlay plays MP4 and HLS;
  - WebM is not verified;
  - every add-on and video host must be an exact origin in the signed package. **An add-on that serves video from many changing hosts will mostly be refused.**
- **Network:** each new origin means a new Dev build until package 4.
- **Alternatives:** official app, then "Not available"; never embed sites, torrents, debrid or extraction.
- **Acceptance per provider:**
  - written basis recorded;
  - real playback on the TV;
  - revocation works;
  - its failure leaves other sources working;
  - recorded as real, never simulated.

### B7. Official apps at title level

- **Exists:** launcher, `handoff.ts` (launch, then appControl), "Where to watch" chips; YouTube opened from LORI on the TV (step 11).
- **To build:**
  - per installed app, try the title-level payload; else open the start page;
  - fix or document finding 4 (Back lands on Samsung Apps): investigate whether a re-launch or hiding the app and returning brings LORI back.
- **Real providers:** the apps the owner has installed and subscribes to (D5).
- **Coverage:** all titles with offers in the owner's region (B2 report).
- **Playback:** happens in the other app.
- **Samsung:** title-level links are app-specific and undocumented for most apps; every result is recorded per app.
- **Network:** none; the privileges are already in the Dev package.
- **Alternative:** the app's start page plus the title name shown in LORI.
- **Acceptance:** each tested app recorded as title, start page or not working; the owner confirms on screen.

### B8. Live TV providers and guide

- **Exists:** M3U, XMLTV, guide store, EPG matching, channel merge, zapping, sleep timer, stream health.
- **To build:**
  - permission letters to RTSH, DW and France 24 (D6);
  - a small reference list for Albanian and Italian channels;
  - guide country pass and time offset.
- **Real providers:** a broadcaster with written permission, or the owner's subscription.
- **Coverage:** none until permission or a subscription.
- **Samsung:** Live HLS already proven on the TV.
- **Network:** each permitted origin needs a new build.
- **Alternative:** official broadcaster apps.
- **Acceptance:** a channel is added only with written permission; zapping between real channels is tested (it was not tested in package 3).

## 4. Order and dependencies

| Order | Work | Depends on | Needs you |
|---|---|---|---|
| 1 | **B1** identity | — | No |
| 2 | **B2** publisher rows + coverage report | D7 confirmed | No (TMDB from the PC) |
| 3 | **B3** screens and filters | B1, B2 | No |
| 4 | **B4** size measurement + next integrated Dev build (`c28fd59` + B1–B3) | B1–B3 | **Signing and install approval** |
| 5 | **B5** live catalog service | B4, D2, D3 | Host, key, new build |
| 6 | **B6** first real provider | B1, D1 | Your choice of provider |
| 7 | **B7** official apps | D5 | You at the TV |
| 8 | **B8** live permissions | D6 | You send the letters |

Steps 1–3 are PC work: code, host tests and local commits. B6–B8 start as decisions arrive. Package 4 follows.

## 5. Decisions D1–D7

| # | Decision | Recommendation |
|---|---|---|
| **D1** | What counts as a suitable real provider | Official API, contract or written permission; or an add-on/source you choose and are entitled to use. No embed sites, torrents, debrid or stream extraction |
| **D2** | Where the catalog service runs | Finish B1–B4 with the packaged catalog first. Then choose your VPS or a small separate host. The VPS stays untouched until you approve |
| **D3** | Catalog signing key (DEC-10) and the metadata network gate | Decide with D2. Dev key only; never a production anchor |
| **D4** | Ask a distributor for a licence price | Only if modern films must play inside LORI without another app. Costs real money; I can draft the request |
| **D5** | Which streaming apps and subscriptions you have | Tell me the list; it decides what B7 tests and which service rows matter |
| **D6** | Permission letters to RTSH, DW and France 24 | Yes; I draft, you send |
| **D7** | TMDB use | Unchanged while LORI is personal and non-commercial; distribution or a paid product needs a new agreement |

## 6. Expected result after 3B

| Measure | Today | After B1–B4 | After B5–B6 |
|---|---|---|---|
| Titles visible | 103 | About 1,000–2,000 offline (measured) | Full TMDB search |
| Rows | 6 | Plus upcoming, genres, collections, services | Fresh daily |
| Plays inside LORI | 12 approved open films | Same, plus anything an enabled source answers by id | Plus each accepted provider |
| Modern commercial films playable in LORI | 0 | Only via an authorized add-on or your source | Plus D4 if chosen |

## 7. Not in 3B

Package 4 (one-command provider update and reinstall), production networking (DEC-24), Sports data, Remote, Cast and interface polish.
