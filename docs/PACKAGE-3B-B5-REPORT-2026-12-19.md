# Package 3B, B5: local result and research review, 2026-12-19

**State:** local work is done and tested on the PC. **Nothing here has run on the TV.** The TV still has `26fe8ef`. No signing, installation, deployment or push took place.

Commits: `4510ea4` (catalog out of the script, provider registry) and `82cf18d` (improvements from the research review). `c28fd59` (retry) and `1ec167f` (navigation) are included.

## 1. Result

| Goal | State | Evidence |
|---|---|---|
| Catalog data out of `app.js` | Done | `app.js` 27.5 MB → 0.33 MB; index 256 KB for 453 titles; title and season files read when opened |
| Complete seasons and episodes | Done | Limits: 100 seasons per series in the publisher, 200 in the TV parser; 3,000 episodes per season |
| Navigation regression | Fixed, PC only | 45 Down presses crossed all 31 rows and the grid; 20 to 80 cards loaded in one row while moving right |
| Bounded rendering | Done | 5 rows first, then one at a time; grid in steps of 12; 50 episodes per page; up to 100 cards per service row |
| Bounded memory | Done | 2,000 titles in total. The least recently used are forgotten. Watchlist, progress and titles with a source stay |
| Universal search | Works with the local catalog service | "casa di carta" finds Money Heist; further pages; separate messages for "nothing found" and "service did not answer" |
| Provider registry on the TV | Done, test signature | It can only narrow what the build allows. Revocation is permanent; older files are refused |
| ProviderEngine | Wired since package 3; registry decisions added | No real provider yet |

Tests: **693 of 693** (TV 621, catalog-api 14, publisher 14, Manager 26, relay 18); `tsc` clean.

PC timings only show the trend: index read 24 ms; Movies opened in 16 ms; a search answer with 20 new titles at 2,000 titles now costs 1.7 ms instead of 11.8 ms.

## 2. TV targets, all still to be measured

| Target | Last TV value (B4) |
|---|---|
| Cold start ≤ 3.5 s | 15.8–18.2 s |
| Warm start ≤ 2 s | Measure |
| Median remote response ≤ 100 ms | 136 ms |
| Movies ≤ 700 ms | 1.5–3.3 s |
| Remote reaches everything with the full catalog | Failed in B4; fix not installed |
| 2,000 titles in memory | Not verified with the new design |

Still on the acceptance checklist: Back from YouTube, the long Wi-Fi outage, the unexplained 11 s playback hold.

## 3. Research review (COMPETITIVE-DEEP-04)

The research read LORI at `ee65faa`. Each claim was checked against the current code.

| # | Finding | Result |
|---|---|---|
| 1 | First season empty until pressed | Already fixed in `4510ea4`; loading error and Try again added |
| 2 | Every merge rebuilds the index | Details and seasons: already fixed. Search answers: now only new or changed titles are processed |
| 3 | Season and episode limits | Already raised; the leftover default in `enrich.mjs` raised too |
| 4 | New titles refused after 1,000 | Confirmed, fixed |
| 5 | On-demand titles missing from Continue Watching | Confirmed, fixed for titles in progress. The card says "Look for a source", never Play |
| 6 | No paging in rows and search | Confirmed, fixed |
| 7 | Details opens on the first season | Confirmed, fixed |
| 8 | Short-clip check ignores episodes | Confirmed, fixed when the episode length is known |
| 9 | Cache write on each read, no shared requests, unclear search failure | Confirmed, fixed. Cancelling a running request: not done; late answers are ignored and cached |
| – | Search hid titles the service found by a translated name | Found during this review, fixed |

**Not done in B5:** the next episode of an on-demand series on Home after finishing one (B6); no progress for very short files of unknown length (B6); "Up to S1E7" on cards (Package 6).

**Already in LORI, ahead of the seven platforms or equal:** parallel source lookup, ranking, source learning, fallback at the same minute, channel merge, guide matching, signed data.

**The seven platforms:** none is an authorized provider. Dulo's site refuses AI assistants, so no page was opened. SportZX could not be identified with certainty. The GeeSports streaming app is reported as malware by one anonymous author; this was not reproduced. No app was installed or run.

## 4. B6 candidates

| Candidate | What is missing |
|---|---|
| An add-on the owner chooses and may use (main route) | The owner's choice, its origins in a signed build, a TV test |
| The owner's own M3U, Xtream or Jellyfin | The owner's source |
| Blender, ESO | Open content: proves the path, not a film catalog |
| media.ccc.de | Talks only; licence per video |
| RTSH TANI | Written permission |
| Licensed distributor | A contract (D4: none now) |

B6 behaviour to add: start before the slowest provider answers; look for sources while Details is open, only with enabled providers; show the reason per provider; after a failure prefer the same height; keep the same release family for the next episode; next episode for on-demand series.

## 5. Live TV and Sports Center (B8)

1. Accept events without two teams: F1, MotoGP, UFC and tennis are dropped today. Confirmed in `sports/sports.ts`.
2. Group by day; show unknown times as such; never guess "live".
3. Team aliases for guide matching, still requiring both teams.
4. Tabs with counts; open the first tab with events.
5. TheSportsDB as fixture source through the catalog service. It covers Kategoria Superiore. Metadata only; needs the owner's approval as a new source.
6. Recent channels, hidden channels, a dated broadcaster table in Manager.

Items 1–4 need no approval.

## 6. UI/UX, recorded for Package 6 and 7

Season row directly below the main button; two-pane Live TV and Sports; weekly release list; "Up to S1E7"; skeleton cards without shimmer; hold-to-move and foldable rows in LORI Home. No redesign was started.

## 7. Open limits

- The full catalog needs the service. It runs only on the PC; hosting it is a separate decision. Without it, the TV searches the packaged 453 titles and says so.
- The upcoming list for Albania is thin: one upcoming film passed the region filter.
- Titles are metadata. Modern commercial films play only through a provider the owner may use. None is connected.

## 8. Next Dev build

Build it unsigned with:

```powershell
node scripts/build-dev-stage.mjs --net-profile net-profiles/package2.json --seed publisher/seeds/lori-open.seed.json --catalog
```

The stage from `82cf18d` passes its checks: 1,262 files, 67.3 MB, networked Dev profile with the three approved origins.

- `app.js` sha256 `b1bc0d61…eb3af0b`, 331,762 bytes
- `data/index.json` sha256 `ceb094d3…fcce1617`, 255,907 bytes
- The test command replaces `Build/dev` with the offline stage, so build this one last.

**Approval needed:** one signing and installation of LORI TV Dev. It uses the existing Dev certificate and the origins already approved. It adds no network origin, and the catalog service is not in it.

**After installation:** remove `bench/catalogLimit`, then run `tools/tv-regression/b4-measure.mjs` (starts, remote, Movies, 453 titles), a season with more than 60 episodes, playback, Back from YouTube and the long Wi-Fi outage. The last two need the owner at the TV. The TV tools were adapted to the new data files and only syntax-checked. Rollback: `26fe8ef`, then `10eefe1`.

## 9. Order after that

TV acceptance of B5 → B6 with one real provider → Sports Center items 1–4 → B8.
