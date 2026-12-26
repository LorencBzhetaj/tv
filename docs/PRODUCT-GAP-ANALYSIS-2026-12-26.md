# LORI TV: product gap analysis and remaining roadmap, 2026-12-26

**State:** analysis only. No code was changed, no test was run again, nothing was built, signed or installed for it.
**Baseline:** HEAD `eca4a0e`, STAB-5d6e59c installed on the UE50M70HAUXXH (Tizen 10.0, ARMv7 32-bit), SDB recovered, frozen B4 protected.
**Method:** the approved documents were read for scope. Every row below was then checked in the source: does the code exist, does the Dev app import it, does it work on real data, which tests cover it.

This document does not replace [ROADMAP](ROADMAP.md) or [Package 3B](PACKAGE-3B-UNIVERSAL-CONTENT-ECOSYSTEM.md). It continues them.

## 1. Where development stopped

**Package 3B, between B5 (finished on the PC) and B6 (the first real provider).**

| Step | State |
|---|---|
| Phases 00, 01, 01.5, 02 (M1–M3) | Accepted within their recorded limits |
| Packages 1, 2, 3 (playback, network, connectors) | Accepted. Package 3 closed on 2026-12-18 with open findings |
| 3B: B1 identity, B2 publisher rows, B3 screens and filters | Done, host tests |
| 3B: B4 TV measurement | Measured on `26fe8ef`, **not accepted**: 18 s cold start, and the remote could not enter Movies or Series |
| 3B: B5 catalog out of `app.js`, paging, provider registry | Done on the PC on 2026-12-19. Fixes both B4 failures there |
| Interruption, 19–26 December | Signing trust, SDB blocked by Windows, deep audit, stabilization, installation |
| **3B: B6 first real provider** | **Next unfinished task.** Local protocol work exists ([B6-LOCAL-PROTOCOL](B6-LOCAL-PROTOCOL.md)). No real provider has ever been connected |
| 3B: B7 official apps at title level, B8 live permissions | Started, not finished (B7 handoff hardened locally; B8 letters drafted, not sent) |
| Package 4 (one-command, data-keeping provider update) | Not started |

The stabilization installed B5 and its fixes on the TV. The owner reports that it works. The B5 targets (cold start ≤ 3.5 s, Movies ≤ 700 ms, median key response ≤ 100 ms) have **no recorded measurement**.

## 2. Real state in one paragraph

The engine is real: catalog, resolver, AVPlay control, focus, profiles and storage are wired into the Dev app and tested. The content is not: 453 titles can be browsed, but Home offers only 14 films and 1 series that play, all open films and test clips. Live TV, Guide and Sports show **invented data**, labelled as such. M3U, Xtream, Jellyfin and add-ons are real clients that have only met simulated servers, and the installed build lists no provider server, so none can be used. The main gap is one real authorized source, not another screen.

## 3. Feature gap matrix

**Statuses**

- **COMPLETE:** wired into the Dev app, works on real data, tested. It does not mean individually passed on STAB: all rows HW-01 to HW-14 stay **UNVERIFIED**.
- **PARTIAL:** real code with a missing part, or proven only against simulated data.
- **MISSING:** no working code.
- **UNVERIFIED:** code exists but has never run in the app.

**Data:** R = real, S = simulated or test fixture, – = none.
**Priority:** P0 blocks the product, P1 needed for daily use, P2 needed for the full release, P3 later or optional.
Paths are under `apps/tv/src/` and tests under `apps/tv/tests/` unless stated.

### Core platform

| Feature | Status | Data | Evidence in code | Tests | Missing | Depends on | Done when | Pri |
|---|---|---|---|---|---|---|---|---|
| Universal catalog | PARTIAL | R | `catalog/unified.ts`, `app/catalog-service.ts`, `content/packaged-catalog.ts`: 453 packaged titles. The client for the full catalog exists (`app/catalog-feed.ts`, `services/catalog-api`) | `p3b-packaged-catalog`, `catalog-feed`, `catalog-client` | Hosted service. The packaged data is refused after 180 days (about 17 June 2027). Over 2,000 titles the whole file is refused (`content/tmdb-part.ts`) | Host and key (DEC-10, DEC-19) | New titles appear without reinstalling; service off keeps the packaged catalog | P1 |
| Unified search | PARTIAL | R | `search/index.ts`, original titles since STAB, on-screen keyboard | `search-typing`, `p3b-screens` | Covers packaged titles only; no tolerance for typing errors | Catalog service | A known title outside the 453 is found on the TV | P1 |
| TMDB metadata | COMPLETE | R | `services/catalog-publisher`, `content/tmdb-part.ts`, attribution shown | `tmdb-part`, publisher tests | Refresh is manual | TMDB terms (D7) | Already met; refresh belongs to the catalog service | P2 |
| Movies | COMPLETE | R | `app/screens.ts`, `app/browse.ts`: rows, filters, "What tonight?" | `p3b-browse-subtitles`, `p3b-screens` | Genre filter steps through one by one | – | Browsing is met. Playback depends on sources | P2 |
| Series | COMPLETE | R | Same screens, `extras` per series | `series-playback`, `p3b-identity-rows` | Only 1 series plays | Sources | Same as Movies | P2 |
| Seasons | COMPLETE | R | 3,747 packaged, loaded when opened | `p3b-packaged-catalog` | Empty seasons still open | – | Empty seasons say so | P3 |
| Episodes | COMPLETE | R | 263,765 packaged; next episode in `app/next-episode.ts` | `series-playback`, `stabilize-ui` | An unloaded next season is assumed to start at episode 1; no autoplay | – | Next episode verified with a real series | P2 |
| Trailers | PARTIAL | R | `home/handoff.ts` opens YouTube | `m6-handoff`, `p3-w7-handoff` | Back from YouTube lands on Samsung Apps; exact video not proven on this build | Physical test | The exact trailer opens and Back returns to LORI, or the limit is recorded | P2 |

### AutoStream Engine

| Feature | Status | Data | Evidence in code | Tests | Missing | Depends on | Done when | Pri |
|---|---|---|---|---|---|---|---|---|
| Authorized source discovery | PARTIAL | S | `providers/discovery.ts` asks all sources at once with a limit | `p3-w1-discovery` | Never answered by a real provider | First source | A title is found at a real source without the user choosing it | **P0** |
| Provider registry | PARTIAL | R | `providers/provider-control.ts`, `registry-recovery.ts`, Manager `providers.mjs`: signed, only narrows, revocable | `p3b-provider-registry`, `stabilize-registry` | Test signature; 2 entries (Blender, NASA) | DEC-10 | A real provider is added and revoked through it | P1 |
| Automatic server selection | PARTIAL | S | `resolver/resolver.ts`: 3 attempts, 45 s in total | `providers-resolver`, `stabilize-deadline` | Real servers | First source | Best server chosen on a real library | **P0** |
| Source ranking | PARTIAL | R/S | `resolver/ranking.ts`, `intelligence.ts` learns codecs and hosts | `source-intelligence` | Learned values from real providers | First source | Two real sources for one title are ordered correctly | P1 |
| Playback fallback | COMPLETE | R | Next file at the same position; passed on the TV between open-film files (package 3, on `10eefe1`) | `app-playback`, `p3-preflight-retry` | Between two real providers | Second source | Same, with two providers | P1 |
| Availability verification | PARTIAL | R/S | `net/media-preflight.ts`, `resolver/gate.ts` | `media-preflight`, `p3-hls-probe` | Provider answers are simulated | First source | A dead real link is refused before playback | P1 |
| Error recovery | COMPLETE | R | `player/session-controller.ts`, Retry, offline recovery | `offline-recovery`, `backoff`, `stabilize-playback` | Wi-Fi outage over 27 s not repeated on the TV | Physical test | Long outage row passes | P1 |
| M3U | PARTIAL | S | `sources/m3u-library.ts`, `live/user-m3u.ts` | `p3-w3-w4-sources`, `live-m3u` | No server in the build; limit 4 MB and 5,000 entries | Owner's authorized list | One real list loads and plays | P1 |
| Xtream | PARTIAL | S | `sources/xtream-library.ts` | `p3-w3-w4-sources` | One failed list drops the rest | Owner's authorized account | Partial answers are kept; one real account plays | P2 |
| Jellyfin | PARTIAL | S | `sources/jellyfin-library.ts`: Quick Connect, paging, episodes | `p3-w5-jellyfin`, `b6-protocol` | Only MP4 files; no PlaybackInfo, repackaging or subtitles; sign-out never reaches the server (`sources/connector.ts` `signOut`); home addresses refused | OD-3, OD-5 | A mixed library with MKV and subtitles plays from a real server | **P0** |
| Plex | MISSING | – | Only an app name in `home/launcher.ts` | – | Everything | A proven Jellyfin path; Plex terms | Same criteria as Jellyfin | P3 |

Also present: Stremio-type add-ons (`addons/*`, PARTIAL, simulated, off by default) and TorBox/Real-Debrid (`providers/owned-media.ts`, UNVERIFIED, not imported by the app; recommended out of the first release).

### Media engine

| Feature | Status | Data | Evidence in code | Tests | Missing | Depends on | Done when | Pri |
|---|---|---|---|---|---|---|---|---|
| AVPlay | COMPLETE | R | `player/session-controller.ts`, `avplay-port.ts`; two-hour TV soak with 76 plays and 0 failures on `10eefe1` | `player-session`, `player-surface` | A run on STAB | Physical test | HW rows for STAB recorded | P1 |
| HLS | COMPLETE | R | `net/media-preflight.ts` reads playlists, AVPlay plays them | `dev-hls-pilot`, `p3-hls-probe` | Quality menu (`player/quality-menu.ts`) is not imported by the app | – | Met for playback; menu is P3 | P2 |
| DASH | MISSING | – | No `.mpd` handling. `player/shaka-session.ts` is a lab module outside the build | `shaka-session` (lab) | Everything in the app | A provider that needs it | A DASH title from an authorized source plays | P3 |
| Audio tracks | COMPLETE | R | `app/player-view.ts`, track choice and language | `app-playback`, `player-session` | A film with several real languages on STAB | Physical test | HW row recorded | P2 |
| Subtitles | PARTIAL | R | `player/sidecar-subtitles.ts`, `subtitle-priority.ts` | `p3b-browse-subtitles` | None from the user's libraries (`sources/user-library.ts` sends an empty list) | Jellyfin work | Albanian and English subtitles from a real source | P1 |
| Playback controls | COMPLETE | R | `app/player-view.ts`: play, seek, ±10 s, auto-hide | `player-seek-ready`, `stabilize-playback` | – | Physical test | HW row recorded | P2 |
| Resume | COMPLETE | R | `progress/policy.ts`, `storage/stores.ts` | `rewatch`, `series-playback` | If the resume jump fails, the film starts from the beginning | – | A failed jump is retried or announced | P2 |
| Buffer management | COMPLETE | R | `player/config.ts`: 30 s film and 20 s live limits, repeated-stall rule; buffering notice | `p3-w8-playback-rules` | Tuning on real servers | First source | No unexplained hold on a real source | P2 |

### Live TV

All live data in the Dev app comes from `live/synthetic-fixture.ts`. A screen is not proof of a channel.

| Feature | Status | Data | Evidence in code | Tests | Missing | Depends on | Done when | Pri |
|---|---|---|---|---|---|---|---|---|
| Live channels | PARTIAL | S | `live/live-service.ts`, `channel-merge.ts`, `variant-fallback.ts` | `m4-live-ui`, `live-integration` | Any real channel | An authorized live source | One real channel plays for 30 minutes | P1 |
| EPG | PARTIAL | S | `live/xmltv.ts`, `epg-match.ts`, `guide-store.ts` | `live-merge-epg` | Real guide; the grid shows 3 hours only | Real guide file | Now and next are right for real channels | P1 |
| Zapping | PARTIAL | S | `live/zapping.ts` | `multi-watch`, `live-integration` | Never tested between real channels | Two real channels | CH+/CH− between real channels | P1 |
| Channel categories | MISSING | – | `group` is parsed but no screen shows it | – | A category list | Live source | The list filters by category | P2 |
| Favorites (channels) | MISSING | – | Titles have favorites; channels have only 4 pins (`live/quick-switch.ts`) | `multi-watch` (pins) | Favorite channels | – | Favorites kept per profile | P2 |
| Catch-up | MISSING | – | None | – | Everything | A provider that offers it | A past programme plays | P3 |
| Multiview | MISSING | – | `quick-switch.ts` switches one stream. Two videos at once is **BLOCKED**: the TV pauses the player | `multi-watch` | Not possible on this TV as tested | Hardware | Quick switch stays the approved replacement | P3 |

### Personal experience

| Feature | Status | Data | Evidence in code | Tests | Missing | Depends on | Done when | Pri |
|---|---|---|---|---|---|---|---|---|
| Profiles | COMPLETE | R | `profiles/profile-service.ts` | `m7-profiles-ui` | – | Physical test | HW row recorded | P2 |
| Parental controls | COMPLETE | R | `profiles/pin.ts`; guarded actions since STAB | `stabilize-parental` | It is a convenience lock (ADR-006) | Physical test | HW row recorded | P2 |
| Continue Watching | COMPLETE | R | `progress/policy.ts`, Home row | `series-playback`, `rewatch` | – | – | Met | P2 |
| Watchlist | COMPLETE | R | `storage/stores.ts`, `app/screens.ts` | `app-catalog`, `integration-app` | – | – | Met | P2 |
| History | PARTIAL | R | "Completed" records exist | `rewatch` | No history screen; records are never trimmed | – | List, clear and limit | P2 |
| Preferences | COMPLETE | R | `preferences.ts`, ranking and subtitle settings | `m2`, `p3b-browse-subtitles` | – | – | Met | P3 |
| Recommendations | MISSING | – | "What tonight?" picks the best-rated playable title; nothing learns from viewing | – | Suggestions from watched titles, on the device | More playable titles | A row explained by what was watched | P3 |

### Advanced ecosystem

| Feature | Status | Data | Evidence in code | Tests | Missing | Depends on | Done when | Pri |
|---|---|---|---|---|---|---|---|---|
| Sports Center | PARTIAL | S | `sports/sports.ts` on `sports-fixture.ts` | `sports-center` | Real fixtures; events without two teams are dropped | Approved data source | Real events; Watch only with an authorized channel | P2 |
| LORI Cast | PARTIAL | S | Link rules `cast/cast-url.ts`; `cast/cast-file.ts` is not imported | `remote-relay`, `cast-file` | Relay; file transfer | Remote, Phase 07B approval | A chosen video plays from the phone | P3 |
| LORI Remote | PARTIAL | S | `apps/remote`, `remote/relay-client.ts`, `services/remote-relay` | `remote-relay` | Not in the build; no host; pairing only by the yellow key | Relay host | Pair, control and revoke on the TV | P2 |
| LORI Manager | PARTIAL | R | `services/manager`: login, imports, guide mapping, providers, audit | 26 service tests | No proof of real use; source passwords in a plain file | A real source | One list goes from import to the TV | P2 |
| LORI Home | PARTIAL | R | `main-home.ts`, `home/apps-service.ts`; Apps screen in the Dev app | `home-stage`, `e6-apps` | Weather, music, wallpapers. Replacing Samsung Home is **BLOCKED** | Stable media app (E6) | Approved launcher scope measured on the TV | P3 |
| Reversible Samsung debloat | MISSING | – | [Specification](LORI_HOME_AND_DEBLOAT_SPEC.md) only | – | Inventory, baseline, tested rollback | Stable app (E7), approval per item | Measured effect and proven rollback | P3 |

### Platform quality

| Feature | Status | Data | Evidence in code | Tests | Missing | Depends on | Done when | Pri |
|---|---|---|---|---|---|---|---|---|
| Samsung remote navigation | COMPLETE | R | `input/tizen-keys.ts`, `remote-input.ts` | `remote-input`, `m1` | Measurement on STAB | Physical test | Movies and Series entered and crossed with the remote | P1 |
| Focus management | COMPLETE | R | `focus/focus-manager.ts`, `navigation/navigation-stack.ts` | `focus-manager`, `focus-scale` | – | – | Same row | P1 |
| Performance | UNVERIFIED | – | Catalog moved out of `app.js` (B5) | `b4-benchmark-stage` | Every B5 target on the TV | Physical test | Targets in section 1 measured | P1 |
| Memory management | UNVERIFIED | – | 2,000-title limit, bounded rows | `catalog-feed` | TV values with this build | Physical test | No growth over a two-hour run | P1 |
| Security | PARTIAL | R | Origin gate, signed registry, strict parsers; production locked (DEC-24) | `uri-security`, `security-fixtures`, `package-net` | Production trust; Manager password file | DEC-10, DEC-24 | Phase 09 review passes | P1 |
| Credential storage | UNVERIFIED | – | `storage/credentials.ts` (Samsung KeyManager) | `m5-sources` | Proof that a login survives a TV restart | Physical test | Login survives restart; nothing in plain storage | P1 |
| Offline resilience | COMPLETE | R | Packaged catalog, resume near the same place | `offline-recovery` | Long outage on the TV | Physical test | HW row recorded | P2 |
| Backup and restore | MISSING | – | None | – | Export and import of profiles, lists and progress | A place to store the file | Data returns after a reinstall | P1 |
| Update and rollback | PARTIAL | R | Signed packages and rollback copies kept; procedure recorded | `manifest-diff`, `dev-certificate-gates` | Data-keeping update (the STAB install erased the old Dev data); one command | Package 4 | A new build installs and keeps the data | P1 |

### Totals

| Area | Complete | Partial | Missing | Unverified | Total |
|---|---|---|---|---|---|
| Core platform | 5 | 3 | 0 | 0 | 8 |
| AutoStream Engine | 2 | 8 | 1 | 0 | 11 |
| Media engine | 6 | 1 | 1 | 0 | 8 |
| Live TV | 0 | 3 | 4 | 0 | 7 |
| Personal experience | 5 | 1 | 1 | 0 | 7 |
| Advanced ecosystem | 0 | 5 | 1 | 0 | 6 |
| Platform quality | 3 | 2 | 1 | 3 | 9 |
| **All** | **21** | **23** | **9** | **3** | **56** |

**About a progress figure.** These counts are the only honest measure. A single percentage would be misleading: most COMPLETE rows are browsing, playback and profile functions, while every row that brings in real content is still open. Rows are not equal in effort either.

## 4. Remaining roadmap

The order follows Package 3B, then Package 4, then Phases 03 to 09 as approved. No phase was added.

| # | Step (owner phase) | Goal | Reuse | Missing work | Depends on | Accepted when | Tests | Risk | TV test |
|---|---|---|---|---|---|---|---|---|---|
| 1 | **B6a** Jellyfin client for ordinary libraries (Package 3B) | A normal library is usable | `jellyfin-library.ts`, `connector.ts`, discovery, resolver | PlaybackInfo, repackaged stream, text subtitles, sign-out on the server | Nothing | Section 5 | New host tests plus existing connector tests | Low | No |
| 2 | **B6b** pilot with a real server | Replace the simulator | B6a | Isolated Jellyfin on the PC with open films | OD-5 | The 7 pilot checks in section 5 pass | Real protocol run | Medium: real answers differ | No |
| 3 | **B6c** first real source on the TV, with B4/B5 acceptance and open TV rows | The product's core promise works | Dev build, install procedure | Build that lists the chosen server; measurements | OD-3, signing and install approval | A film, an episode, a jump, subtitles and sign-out from that source; B5 targets measured | HW-01 to HW-14 | High | **Yes** |
| 4 | **Package 4** update without data loss, and backup | Later builds cost little | `package-dev.mjs`, stores | One command; export and import of user data | Result of step 3 | Profiles and progress survive an update | Host and TV | High: Samsung may erase data | **Yes** |
| 5 | **B8 / Phase 03** real Live TV | Real channels and guide | `live/*`, `m3u-library.ts` | Categories, favorite channels, large lists | An authorized list or a written permission | 30-minute channel, zapping, correct guide | T03 rows | Medium: rights | **Yes** |
| 6 | **B5 hosting / Phase 04** catalog service | Full catalog and search; no June 2027 cut-off | `services/catalog-api`, `catalog-feed.ts` | Host, key, one new origin | OD-6, DEC-10, DEC-19 | New rows without reinstalling; tampered data refused | Service tests, TV fetch | Medium: cost | **Yes** |
| 7 | **B7** official apps; **Phases 05/06** gaps | Finish daily use | `handoff.ts`, `sports.ts`, stores | Back from YouTube, history screen, real sports data | Sports data approval | Each app and event recorded as real | T05, T06 | Medium | **Yes** |
| 8 | **Phase 07, 07B** Remote, then Cast | Phone control | `apps/remote`, `remote-relay` | Relay host, menu for pairing, send from search | OD-6 | Pair, control, revoke, reconnect | T07 | Medium | **Yes** |
| 9 | **Phase 08** Manager, as needed | Easier source upkeep | `services/manager` | Protected passwords, one real end-to-end use | Step 3 | One list from import to the TV | T08 | Low | Yes |
| 10 | **Phase 09** release audit | Accepted release | All | Regression, soak, security, DEC-24 | Steps 1–9 as scoped | Owner acceptance | Full regression once | Medium | **Yes** |
| 11 | **E5–E7, optional** mini player, LORI Home, debloat; Plex, DASH, catch-up, recommendations | Extensions | Existing parts | See matrix | Accepted release | Own approval each | Own | High for debloat | **Yes** |

Steps 5 and 6 can swap, depending on which owner decision comes first.

## 5. First implementation task: B6a

**Update, same day:** done on the PC. See [B6A-JELLYFIN-2026-12-26](B6A-JELLYFIN-2026-12-26.md). The matrix above shows the state before it.

**Why this one.** It is the next task in the approved plan, needs no approval for signing, installation, network or cost, and removes the reasons why a typical library would fail. It does not make Jellyfin a requirement: it is the first real provider for the same automatic engine, and the work on repackaged streams and library subtitles serves later providers.

| Change | File |
|---|---|
| Ask the server how each file can be played, with a device profile for this TV; keep direct play for MP4 and accept a repackaged HLS stream for the rest | `sources/jellyfin-library.ts` |
| Pass text subtitles as candidates instead of an empty list | `sources/user-library.ts`, `sources/jellyfin-library.ts` |
| Call the existing server sign-out when the user signs out or removes the source; forget the login on the TV even if the server does not answer | `sources/connector.ts` |

**Not in this task:** video conversion, new network addresses, signing, installation, any change to the simulator tests that hides a failure.

**Host acceptance:**

1. MP4 still plays directly.
2. MKV with supported tracks is offered as a repackaged stream. A file that needs full conversion is reported as unavailable, with the reason.
3. Every address returned by the server is checked against the approved origin before use.
4. Text subtitles reach the player; picture subtitles are not offered.
5. Sign-out calls the server once and always removes the login from the TV.
6. No token appears in logs, stored data or error text.

**Pilot (B6b) checks:** Quick Connect approved, refused and expired; films, series, second page and empty library; direct play with a jump; MKV and one repackaged file; subtitles; login revoked and server restarted; two users kept apart.

**Risks:** the TV has played MKV only in a laboratory test, and repackaged playback on this TV is unproven until step 3. The media address contains the access token, so it must stay out of logs.

## 6. Dependencies and obstacles

| Item | Effect | Who |
|---|---|---|
| **OD-3** which first source, and at which address | Blocks step 3. LORI refuses home addresses and plain http, so a server on the home network needs either a public https name or a separate decision | Owner |
| **OD-5** download of the Jellyfin image (about 751 MB) | Blocks step 2 | Owner |
| Signing and installation of the next build | Blocks step 3 | Owner |
| **OD-6**, DEC-10, DEC-19 host and key | Blocks steps 6 and 8 | Owner |
| DEC-24 production network lock | Blocks a production release, not the Dev app | Owner, Phase 09 |
| No authorized source was found that lets a third-party app play modern commercial films directly | Those titles stay as information or "Watch on <app>" until a licence or an authorized provider exists | Market |
| Two videos at once; replacing Samsung Home | BLOCKED on this TV | Hardware |
| Browser integration test | **BLOCKED** in the current environment (no browser there). It last passed on this PC on 23 December | – |
| HW-01 to HW-14 individually | **UNVERIFIED** | TV session in step 3 |

## 7. SDB decision

Use only `C:\tizen-studio\tools\sdb.exe`, version 4.2.25. Do not use the extension copy, version 4.2.36: Smart App Control blocks it, and Windows protection stays on. `tools/tv-regression/launch.sh` still defaults to the blocked copy, so set `LORI_SDB` to the approved path before using it.
