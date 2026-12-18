# Package 3B, B4: hardware benchmark and acceptance, 2026-12-18

**Verdict: NOT ACCEPTED as a daily build.** Data, filters, ids, playback and the retry fix work on the TV. Two defects stop the full catalog from being usable: the remote cannot enter Movies or Series, and a cold start takes about 18 s. The first is fixed locally (`1ec167f`, not on the TV). The second needs the B5 change in section 5.

No commercial title plays in LORI. Nothing here is evidence of commercial playback coverage.

## 1. What was installed

| Item | Value |
|---|---|
| Build on the TV | LORI TV Dev `26fe8ef` (B1–B4 work and `c28fd59`), sha256 `453478ce…f05b`, 66.5 MB |
| Rollback | `Build/rollback/LORITVDev-10eefe1-net.wgt`, sha256 `7fb96586…258f` |
| Tests before signing | 668 of 668. After the tooling change and the fix: 670 of 670 (TV 599, catalog-api 13, publisher 14, Manager 26, relay 18) |
| Identity, privileges, network origins, CSP | Same as the previous build: no new origin |
| Dev certificate | Author and distributor valid until 2027-10-26 |
| Stored data | 106 entries before and after; the only change is the rolling synthetic test guide |

**Disclosed change to a check:** the package check refused the new data because 18 TMDB wrestling synopses contain the name "Paul Bearer". The secret-scanning rule now skips exactly that name. Everything else it looks for is unchanged and tested.

The one approved signing and installation is used.

## 2. Benchmark

**Real and synthetic:** the published catalog has **453 real titles** (228 films, 225 series). The 500, 1000 and 2000 sizes are those 453 plus **synthetic** entries that existed only in page memory during the run. They were not packaged or stored.

"Full" keeps every episode in the package, as today. "Slim" is the proposed B5 shape without episodes.

| Configuration | JS heap after GC | Catalog text parse and check | Index build | Movies opens | Series opens | Search (3 queries) |
|---|---|---|---|---|---|---|
| Package 3 baseline, 103 real | about 4 MB | not separated | not separated | 449–534 ms | 449–646 ms | 300–366 / 200 / 200 ms |
| Full, 453 real | 24 MB | 1.5–1.9 s | 0.11–0.28 s | 1,538–1,794 ms | 1,315–1,468 ms | 412–454 / 250 / 225 ms |
| Full, 1000 (547 synthetic) | 50 MB | 3.7 s | 0.24 s | 2,930 ms | 1,941 ms | 505 / 298 / 249 ms |
| **Full, 2000 (1,547 synthetic)** | **Does not start, 2 of 2** | – | – | – | – | – |
| Slim, 453 real | 5 MB | 0.2 s | 0.15 s | 1,700 ms | 1,610 ms | 444 / 255 / 224 ms |
| Slim, 500 (47 synthetic) | 5 MB | 0.2 s | 0.17 s | 1,765 ms | 1,610 ms | 456 / 265 / 224 ms |
| Slim, 1000 (547 synthetic) | 8 MB | 0.5 s | 0.24 s | 2,407–2,960 ms | 2,100 ms | 480 / 298 / 249 ms |
| Slim, 2000 (1,547 synthetic) | 12 MB | 1.0 s | 0.46 s | 3,266 ms | 3,149 ms | 528 / 377 / 302 ms |

- **Home** renders in 27–69 ms at every size (baseline 35–290 ms). **Details** takes 333–512 ms (baseline 356–536 ms).
- **Memory:** the TV reports 1,066 MB in total, with 263–375 MB available with the full catalog (baseline 263–284 MB).
- The 2000-title full run lost the app process. Memory is the likely cause; no crash log was read.

### Cold start

| | Package 3 baseline | This build |
|---|---|---|
| Ready after a cold launch | 2.67–2.76 s | **15.8–18.2 s** |

Traced on the TV, with the inspector attached early and late, with the same result:

| Step | Time |
|---|---|
| Page shell visible | 0.4 s |
| Loading and compiling `app.js` (27.5 MB, because the catalog is inside it) | **about 12.7 s** |
| Parsing and checking the catalog | 1.7 s |
| Building the index and first screen | about 1 s |

A reload in the same process is sometimes fast (about 3 s) because the TV can reuse the compiled script, so warm times vary from 2.5 to 19 s. Reading the same 27.5 MB as a plain file took 0.3 s. **The delay comes from putting data inside the script, not from the number of titles.**

### Remote control

| Configuration | Steps that moved focus | Median | p95 |
|---|---|---|---|
| Baseline, 103 titles | 32 of 42 | 77–104 ms | 245–295 ms |
| This build limited to 100 real titles | 40 of 42 | 136 ms | 252–270 ms |
| **This build, all 453 titles** | **7 of 42** | not valid | not valid |

**Defect:** with the full catalog, Movies and Series cannot be entered with the remote; focus stays on Menu, Search and Profiles. The focus manager refused screens with more than 256 items, and Movies has about 680. On the TV, Series fails from 130 titles and Movies from 160.

**Fix, local only (`1ec167f`):** limit raised to 1,200; "All titles" shows 60 and grows to 360; posters load when needed. A test with the same shape as the published catalog fails without the fix and passes with it. It has not run on the TV.

### Posters, scrolling and long use

- **Posters:** no broken or late images in any run.
- **Scrolling:** a full scroll of Movies is 51 screens; the slowest frame pair took 96–109 ms.
- **10 minutes of navigation, 37 laps:** no errors. Movies opened in 1,465 ms on lap 2 and 1,450 ms on the last. Heap reading flat.

### Playback with the full catalog

Real Blender films from the two approved hosts, 25 minutes, after the navigation run in the same process:

| | Package 3 baseline (2 hours) | This build (25 minutes) |
|---|---|---|
| Plays started | 76 of 76 | 16 of 16 |
| Start, median / slowest | 2.7 / 15.3 s | 2.8 / 9.2 s (the first play) |
| Slowest close | 0.31 s | 0.45 s |
| Interruptions | none recorded as failures | **1**: Elephants Dream advanced 58.6 s in a 70 s window. It did not fail, but it held for about 11 s. Cause not established |

One source was opened per play, with no reopen loop. This is a short check; a two-hour run belongs to the next build.

The PC's debug link dropped twice during the day. The app kept running each time.

## 3. Where the 26 MB and 57 MB come from

| Part of `tmdb.json` (27.1 MB; 5.8 MB compressed) | Size |
|---|---|
| **Episodes** (91,819, of which overviews are 11.5 MB) | **25.4 MB, 94%** |
| Cast (5,698 entries, 4,436 different people) | 0.50 MB |
| Where to watch (6,067 offers, 148 providers; US 0.20, GB 0.14, AL 0.03) | 0.38 MB |
| Season list | 0.34 MB |
| Overviews of titles | 0.13 MB |
| Trailers | 0.10 MB |
| Image addresses, collections, rows | 0.08 MB |

- **Images:** 450 posters 22.1 MB and 449 backdrops 35.0 MB, about 49 and 78 KB each.
- **No title is duplicated.** The waste is data the viewer rarely opens: 50 series hold 59% of all episode data.
- **Episodes are still incomplete.** The publisher keeps at most 60 per season. 1,767 seasons have fewer episodes than TMDB declares. One Piece has a season of 197 and LORI shows 60. Bundling more is not the answer; loading a season when it is opened is.

## 4. Additional acceptance

Measured on the TV against the published file (`experiments/b4/evidence/2026-12-18/b3-features.json`, 21 of 21).

| Check | Result |
|---|---|
| IMDb id for a film | PASS. Interstellar asked for as `tt0816692` |
| IMDb id for an episode and a special | PASS. Dexter: Resurrection as `tt33043892:1:2` and `tt33043892:0:1`. The add-on is **simulated** |
| Title without an IMDb id | PASS. No request is sent |
| Specials | PASS. Shown last, 3 of 3 |
| Filters: playable, genre, decade, language, clear | PASS. Counts match the file. "Playable now" shows 17 titles, all open films, test clips or fixtures |
| Anime, 20 films and 20 series | PASS |
| Collections | PASS. Order matches TMDB |
| Availability and "Coming" badges; nothing unplayable offers Play | PASS |
| Subtitle priority | PASS on real playback: sq→en→it falls back to English, en first gives English, it first gives Italian, Off gives none. No film tested has Albanian subtitles |
| `c28fd59` retry | PASS. A dropped media check is repeated once after 302 ms and the film plays. The drop was **simulated** |
| Everything dropped | PASS. Four rounds at 2, 5, 10 and 18 s, 24 requests in all, then it stops with a message |
| Main file server unreachable (simulated) | PASS. The second host plays in 3.6–4.2 s |
| Provider registry: activate, deactivate, revoke, rollback protection | **Host tests only.** The Manager side works. The TV has the parser and its tests, but **no TV code calls it yet** |
| Long Wi-Fi outage | **Not run yet.** Needs the owner to switch Wi-Fi off for several minutes |
| Return from YouTube | **Open.** See below |

**Correction:** earlier notes said the provider registry works on "Manager + TV". That was too strong. Wiring it into the TV is open B5 work.

### Return from YouTube

- Samsung's Application API documents no "return to the calling app" and no way for an app to bring itself to the front.
- It does document a launch mode with two values: `SINGLE`, the default that LORI uses now, and `GROUP`, which starts the other app in the caller's group. `GROUP` is the only documented candidate. Samsung's page does not say what Back does with it.
- It can be tried on the installed build without signing (`tools/tv-regression/yt-return.mjs`). It needs someone to press Back on the remote and say what appears.
- If it does not help, this stays a documented limit of the TV.

### Albanian availability and fallbacks

| Region shown in "Where to watch" | Titles |
|---|---|
| Albania | 270 (3 of them rent or buy only) |
| **United Kingdom, fallback** | 68 |
| **United States, fallback** | 37 |
| None | 78 |

Details always names the region, for example "Where to watch (GB)". A British or American offer does **not** mean the title can be watched in Albania. All 12 streaming-service rows use Albanian data only.

### Why there is only one upcoming film

LORI's filter works. TMDB lists an upcoming film only where a release date is registered for that country. For 2026-12-23 to 2027-01-13 it has 1 for Albania, 18 for the United Kingdom and 52 for the United States. Recommended: add a separate row named "Coming soon in the UK and US", never mixed into the Albanian one.

## 5. Recommended architecture for B5

**The bundle is a starter, not the catalog.** Search must reach every title the catalog service knows.

| Layer | Holds | Size, measured on the real publication |
|---|---|---|
| Index | What cards, filters and search need | 436 bytes a title: 0.2 MB for 453, about 0.9 MB for 2,000 |
| Title details | Overview, cast, offers, trailers | median 3.7 KB, largest 52 KB |
| Season | One season's episodes, without the 60 cap | median 8.7 KB, largest today 63 KB |
| Images | Card poster; backdrop only in Details | about 49 and 78 KB today |

**Step 1, needs no server and no new origin:**
1. Take the catalog out of `app.js` and read it as a packaged file. Expected cold start: about 3–4 s (an estimate from the measurements above; to be confirmed on the TV).
2. Split it into index, details and season files, read only when opened.
3. Keep the bounded grid and lazy posters from `1ec167f`.
4. Bundle posters for the starter rows only; compare a smaller size on the screen first.

**Step 2, needs a catalog service (D2, separate approval):**
1. Page rows, and search beyond the bundle, through the existing `catalog-api` (cache, coalescing, stale copy on error, image proxy).
2. Refresh by changed titles, not by whole files, using the existing signed update feed, backoff and last good copy.
3. Wire the provider registry into the TV.

**Recommended limits on the TV:**

| Cache | Limit | Reason |
|---|---|---|
| Bundled starter | 500 titles, index only, up to 25 MB of images | Keeps the cold start and the package small |
| Index in memory | 2,000 titles, 2 MB | Measured at 12 MB of heap and 0.5 s to build |
| Stored details | 300 titles, 2 MB, least recently used out first | Covers a family's browsing |
| Stored seasons | 200, 4 MB, least recently used out first | Same |
| One screen | 60 cards, up to 360 | Opening time grows with the number of cards |
| Images | 40 MB; browser cache | Rebuildable at any time |

Profiles, progress, Watchlist and sources are never evicted.

**B5 accepts when:** cold start is at most 4 s; the remote works on every screen at 2,000 titles; Movies opens in at most 1 s; a season of more than 60 episodes is complete; search finds a title that is not bundled.

## 6. Still mandatory

- **Real provider integration.** No provider with a written basis is connected. Fixtures, the simulated add-on and open films do not meet final acceptance.
- Wire the provider registry into the TV.
- Step 1 of B5, then one approved signing and installation to confirm both fixes on the TV.

## 7. State of the TV

- The owner's stored data was restored from a copy taken before the playback tests.
- The benchmark key `bench/catalogLimit` is set to **100 titles** so Movies and Series work with the remote until the fix is installed. Removing the key brings back all 453.

Production and the VPS were not touched. Nothing was pushed or deployed.
