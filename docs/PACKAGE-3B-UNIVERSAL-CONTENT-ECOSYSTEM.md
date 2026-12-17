# Package 3B: universal content ecosystem (implementation plan, 2026-12-17)

**Plan only.** Nothing here is approved or started. Package 3B comes after package 3 acceptance and before package 4.

## 1. What 3B can and cannot deliver

- **It can deliver the universal catalog.** Modern and classic films and series, with full seasons and episodes, visible whether or not they can be played. Most of the code exists but is not connected.
- **It cannot, by itself, make modern commercial films play inside LORI.** The completed research reviewed 57 candidates and found **no** authorized source that lets a third-party app play them directly.

How the reference apps play such films:

| App | How | Usable in LORI |
|---|---|---|
| SigmaPlay | Eight hard-coded third-party embed sites | No: no authorization found |
| Dulo | Unknown; no licence found | No |
| Stremio | Add-ons the user installs | Yes: built in package 3, for authorized add-ons |
| Haven | Torrent/debrid and remote-code extensions | No; its "tried first / next" ranking idea is already used |
| Nura Player | Our notes record Xtream-style user accounts; no other film source is recorded | Xtream is built; its recovery rules are already used |

Four routes remain for commercial titles: the official apps, authorized add-ons, the owner's own sources (optional), or a licence contract. Decision D1 is about this.

## 2. Requirement by requirement

| Requirement | Already there | Missing |
|---|---|---|
| Dynamic catalog | TMDB publisher; catalog service with signing, cache and revocation; TV client, transport and feed (host tested) | **Nothing is connected.** The TV shows a packaged copy from 2026-12-03 with 103 titles (46 films, 57 series) |
| Trending, popular, top rated | Six rows on the TV | Fresh data |
| Genres | Rows in the catalog service | The TV feed accepts only the six standard rows; no genre screen |
| Upcoming; collections | — | Publisher, service, TV data and screens |
| Streaming-service categories | Rows on the TV built from "where to watch" data; provider names only | The packaged copy has **no** such data, so they are empty. Coverage for Albania is unknown |
| Seasons and episodes | Screens; on-demand season loading in the service | Only 120 of 347 listed seasons include their episodes |
| Title identification | TMDB keys; exact-id and title-year matching (W2) | **The TV drops the IMDb ids that the data holds for all 46 films, and series have none.** Add-ons can therefore never be asked for a modern title |
| Visible without playback | Yes | Official-app titles still read "Not available"; no "Playable now" filter |
| Discovery, ranking, quality, fallback | Package 3, W1, W2 and W8 | Reaches only LORI's films until ids are fixed |
| Real providers | ProviderEngine, gate, add-ons, M3U, Xtream, Jellyfin | No real provider has been connected |
| No mandatory IPTV or Jellyfin | Yes (AC-LANE-4) | — |
| Official apps, secondary | "Where to watch" and "Watch on <app>" | Opening the exact title is unproven; only the app start is built |

## 3. Work items

| # | Work | Acceptance | Needs |
|---|---|---|---|
| **B1** | **Identity end to end.** Carry IMDb ids to the TV for films and series; build episode ids from them | A modern film and an episode are asked for by the right id (fixture add-on); a title without an id is never sent | Nothing |
| **B2** | **Publisher.** Add upcoming, genres, collections, streaming-service rows and all seasons. Measure coverage for Albania | Every row has a source query, limits and tests; a coverage report states how many titles have Albanian offers | TMDB calls from the PC, within the approved personal use |
| **B3** | **Screens.** Genre, collection and service browsing; "Upcoming" with dates; "Playable now" filter; clear states: LORI, My source, On <app>, Not available | Keyboard walkthrough in EN and SQ; focus never lost; no metadata row changes availability | Nothing |
| **B4** | **Larger packaged catalog** as the offline base | Start time, memory and scrolling on the TV stay within the package 2 values; the size limit is chosen from that measurement | One build and installation |
| **B5** | **Live catalog service.** Connect the existing client: search of the whole TMDB catalog, fresh rows, seasons on demand | New rows appear without reinstalling; service off means the packaged catalog still works; a tampered or expired feed is refused | D2, D3, one build |
| **B6** | **Real providers,** one adapter at a time, through the existing engine and gate | Per provider: written basis, exact origins, real playback on the TV, revocation, and a failure that leaves the others working | D1, D4 |
| **B7** | **Official apps.** Test opening the exact title per installed app; otherwise open the app's start page | Each tested app is recorded as title, start page or not working | D5, owner at the TV |
| **B8** | **Live TV providers.** Permission requests to RTSH, DW and France 24; the guide and zapping already exist | A channel is added only with written permission | D6 |

**Order:** B1, B2 and B3 first (PC only, no approval beyond this plan), then B4, then B5. B6 to B8 run as decisions arrive.

## 4. Content availability today

| Group | Reality |
|---|---|
| Open and public-domain films | Playable. 12 titles approved. These are playback seeds |
| Modern films and series | Metadata for all; playable only through the four routes in section 1 |
| Broadcasters (ARD, ZDF, ARTE, RaiPlay, ORF, NRK) | Official app only; their terms or the lack of permission exclude playback in LORI |
| Free ad-supported services (Pluto, Plex, Rakuten) | Official app only; availability in Albania is unconfirmed |
| Live TV | No broadcaster permission yet |

## 5. Two consequences to know

- **Privacy grows with B1.** Today an add-on can learn about four films. With ids for the whole catalog, every enabled add-on learns **every** title you press Play on. You chose to keep asking all sources at once (A4). Asking add-ons only when LORI has no source would hide just LORI's own films, so this plan keeps your choice. The text shown before switching add-ons on already says this.
- **Exact origins limit add-ons.** Each add-on server and each video server must be listed in the signed package. An add-on whose videos come from many changing servers will mostly be refused.

## 6. Decisions for the owner

| # | Decision | Recommendation |
|---|---|---|
| D1 | What counts as a suitable real provider | A provider with an official API, a contract or written permission; or an add-on or source you choose and are entitled to use. No embed sites, torrents or extraction |
| D2 | Where the catalog service runs | Finish B1–B4 first with the packaged catalog. Then decide: your VPS, or another small host. The VPS stays untouched until you approve |
| D3 | Catalog signing key (DEC-10) and network gate for metadata | Decide together with D2. Dev only |
| D4 | Ask a distributor for a licence price | Yes, if modern films must play inside LORI without another app. It costs real money |
| D5 | Which streaming apps and subscriptions you have | Tell me; it sets which apps B7 tests |
| D6 | Permission letters to RTSH, DW and France 24 | Yes; I draft, you send |
| D7 | TMDB use | Unchanged while LORI is personal and non-commercial. Distribution or a paid product needs a new agreement |

## 7. Research used

- Competitive-02 (SigmaPlay, StremioK, IMD TV), Competitive-03 and Content-Ecosystem-02. Haven and Nura come from the earlier Final-Spec-03 analysis.
- **Dulo.foo:** no investigation exists. Competitive-03 stopped at the old address; the site refuses our crawler. Nothing new to add.
- **ElixorApp:** no report or session was found on this PC. Nothing is assumed about it.
- If either report appears, it is checked against D1 and added here. No new broad research is planned.

## 8. Not in 3B

Package 4 (one-command provider update and reinstall), production networking, Sports data, Remote, Cast and interface polish.
