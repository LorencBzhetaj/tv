# Real authorized online content: implementation sequence (2026-12-09)

Checkpoint `e0edb3e`. This sequence follows DEC-24 (`docs/DEC24-APPROVAL-REQUEST-2026-12-09.md`).

It reuses:
- Final-Spec-03 and its provider matrix (`docs/final-spec-03/PROVIDER-INTEGRATION-MATRIX.md`);
- the S1 hardware results (`experiments/samsung-h/README.md`);
- the dual-engine design (`experiments/shaka/DUAL-ENGINE-ARCHITECTURE.md`).

No research is repeated and no built component is rebuilt.

**Target experience:**
1. Select a movie, series or channel and press Play.
2. LORI collects every eligible source from the enabled providers, ranks them, plays the best one, and falls back automatically.
3. There is never a server list to choose from. Manual choice remains only as an optional "Other sources" menu, which already exists in the player as the quality and source menu.

## 1. Content providers: what is verified, what is missing

"Verified on the TV" means S1 (2026-12-03): the isolated `LORIExpWide` test app, using AVPlay. Those test apps are uninstalled. **No real online source has played inside LORI TV itself yet**, because the Dev build has no network (`connect-src 'none'`).

| Provider | Lane | Playback on this TV | In LORI code | What is still needed |
|---|---|---|---|---|
| Own test origin `hls-test.onlinemenu.al` | test | **Verified** (S1 H1-A, AVPlay HLS) | Pilot feed; DEC-24 lab origin | DEC-24 (questions 1–2) |
| Apple BipBop HLS | test only | **Verified** (S1 H1-B) | Not a product source | Nothing; test reference only |
| Internet Archive (public-domain films) | A | **Verified** (S1 F2-1: MP4, follows the 302 to `dn*.archive.org`) | Publisher adapter, `lori-archive` add-on shape, rights gate | **DEC-29 per-item rights review** (10–20 titles), DEC-09 for artwork, networking in Dev |
| NASA Image and Video Library | A | **Verified** (S1 F2-2, direct HTTPS MP4) | Same publisher path | DEC-29 per item, networking in Dev |
| Blender open movies (CC-BY) | A | **Verified** (S1 F1: `.mov` plays; `.mkv` plays, seek untested) | Same path | DEC-29 (attribution), networking in Dev |
| Official broadcaster HLS (**Euronews excluded 2026-12-10**: its terms restrict other apps, see approval package 3) | A (Live) | Probe only from the PC: H.264/AAC, CORS `*`. **Not played on the TV** | `live/*`: lineup, signed Manager lineup, zapping, Guide, variant fallback, stream health | **DEC-30 per-broadcaster terms**, networking in Dev, one TV run |
| TMDB (metadata, artwork, Where to Watch) | metadata | n/a. Used at package time only; the token never reaches the TV | `content/tmdb-part.ts`, publisher | **DEC-09 terms confirmation**; artwork origin in the image CSP |
| Your M3U / IPTV subscription | B | Forms verified with synthetic lab media (S1 H10, H4); **no real subscription tested** | `live/user-m3u.ts`, `live-m3u.ts`, `xmltv.ts`, source registry | **Your subscription** (you add it on the TV or through the Manager); networking in Dev with that origin |
| Xtream-compatible service | B | Path, query and userinfo forms, raw TS and a clean failure all verified against the lab server (S1 H10) | `providers/xtream.ts`; WidgetData credential store (S1 H8) | **Your account**; networking in Dev |
| Stremio-protocol add-ons (authorized only) | B | Add-on JSON fetch verified (S1 A1-1/A1-2) | `addons/stremio-client.ts`, `stream-filter.ts`, kill switch | **Owner approval per add-on**, checked against the prohibited list (no debrid, scrapers or torrents) |
| Jellyfin (your server) | B | LAN HTTP plays (S1 H4); LAN HTTPS with a self-signed certificate is **rejected** (S1 H5) | **Not implemented** | Your server; HTTPS with a certificate the TV trusts, or LAN HTTP after a security decision |
| Plex | B | — | Not planned for R1 | — |
| Netflix, Prime Video, Disney+, Tubi, Plex, TV Plus, YouTube | C (handoff) | App listing works (S1 L1-1); target apps were not installed | `home/launcher.ts`, Where to Watch rails ("Opens the provider's own app") | DEC-22; L1-2..4 on the TV. **These titles are never played inside LORI** |
| Licensed sports feed | Sports | — | Strict feed parser and mapping (TEST fixture) | A licensed feed chosen by you |

Never implemented: embed-host lists, scrapers, extractors, debrid, torrents, captcha solvers, mirror rotation, undocumented APIs (matrix §4).

### 1a. Official free-streaming services and broader legitimate content (2026-12-09)

This reuses Content-Ecosystem-01 §4.3–4.5 (`C:\Users\Krris\LORI-TV-Investigations\`). The new evidence is the TV's installed app list (read over SDB, 2026-12-09) and an Internet Archive catalogue query. No playback rights are assumed.

| Service or source | How LORI can include it legitimately | Status |
|---|---|---|
| Tubi, Pluto TV, Samsung TV Plus, Plex (free), Rakuten TV | **Handoff only:** Where to Watch (TMDB watch-providers, DEC-09) and "Open in <app>". They offer no public playback API, so their streams are never played inside LORI | Not installed on this TV. Availability in your country is unverified (Tubi and Pluto are region-limited). The L1-2..4 launch tests stay pending until one is installed |
| Netflix, Prime Video, Disney+, YouTube, SkyShowtime | Handoff (Lane C) | **Installed on this TV**, so the plain launch (HW-L1) can be tested now with your approval (package 3). Exact-title deep links are unverified per app |
| YouTube official uploads and trailers | Handoff now; the in-app IFrame player only with an ADR (DEC-31) | Trailer variants A/B/C await one physical check |
| Internet Archive feature films | Lane A, per-item rights | 30,705 items in `feature_films`; first candidates in approval package 2 (EU territory notes) |
| Public broadcasters' own HLS (news, public service) | Lane A Live, per-channel terms (DEC-30) | Euronews opens technically but its terms restrict other apps (2026-12-10), so it is not used; more candidates are picked from the iptv-org index using the four eligibility rules, then checked against each broadcaster's terms (package 3) |
| Your own media (Jellyfin) | Lane B | Adapter not implemented; needs a server you run |
| Your IPTV subscription (M3U, Xtream) | Lane B | Adapters built; needs your account |
| Library of Congress, Wikimedia Commons, other PD archives | Lane A candidates | **Not probed yet.** Format (Wikimedia is mostly WebM/VP9, not AVPlay-friendly) and terms to be checked before proposing |

## 2. What already exists per stage (reuse map)

| Stage | Already built and host tested | Missing |
|---|---|---|
| HTTPS streaming (AVPlay, Shaka) | AVPlay session controller and recovery ladder; `player/shaka-session.ts`; `engine-router.ts`, `engine-select.ts`; the lab guard | The DEC-24 run; Shaka bundled in Dev (gated) |
| Network security | `net/media-preflight.ts` (gate closed → no request; origin, redirect and child checks); `resolver/gate.ts` (`mediaOriginApproved`); package content check (no secrets or LAN addresses in the WGT); the CSP/`<access>` model proven in S1 H2 | A Dev network manifest generator: an origin list built from the enabled sources, one list feeding the CSP, the gate and the guard |
| Provider adapters | Lane A publisher and signed catalog; Live lineup (signed); Xtream; user M3U; XMLTV; add-on client | Jellyfin adapter; real-source fixtures; Lane A seed data |
| Discovery and resolution | `providers/contracts.ts` `ProviderEngine`; `resolver/resolver.ts`; source registry | Wiring real adapters into the engine of the Dev build |
| Ranking and quality | `resolver/ranking.ts`, `intelligence.ts` (learned source health), quality cap, `player/quality-menu.ts` | Device-profile scores from real streams |
| Fallback | Sequential resolver fallback (host tested); `live/variant-fallback.ts`; `stream-health.ts`; the `failOnce` TV path | Two-source fallback on the TV (needs real sources) |
| Catalog sync | `content/refresh.ts`, `catalog-client.ts`, last-known-good, anti-rollback, revocation; `services/catalog-api` (loopback) | DEC-10 key, DEC-19 host |
| Manager | `services/manager`: auth, roles, audit, M3U/XMLTV imports, validation, rights gate, revisions, export | Managing Lane B sources for the TV; delivery to the TV (needs relay or host) |
| Remote, Send to TV, Cast | `apps/remote`, `services/remote-relay`, relay client, cast contract | Transport (relay hosting, G9), F1–F6 |

## 3. Implementation sequence

**Legend:**
- **G** = needs an owner approval before that step runs on the TV or a server;
- "local" = I do it without approval: host and DOM tests, loopback servers, local commits.

| # | Stage | Local work (no approval) | Gate | TV acceptance |
|---|---|---|---|---|
| 0 | **DEC-24 lab experiment** | Done (staged, tested) | **G: DEC-24 questions 1–4** | N1, N2, N4, N6, N7, N8, N9 per the request |
| 1 | **HTTPS streaming validation** | Add a Dev "network profile" build flag (off by default): when on, `internet` plus the explicit origin list; Shaka stays out unless `shakaEnabled` | **G: approval package 2** (networked Dev build: internet privilege, origin list, sign and install) | HTTPS HLS and MP4 from the approved origins through LORI's own player: start, tracks, seek, Back release, 30-min soak |
| 2 | **Network request enforcement** | One generated allow-list feeding the CSP `connect-src`/`img-src`, `media-preflight`, `gate.ts` and the Shaka guard. Tests that nothing outside the list is requested (preflight, redirect, child playlists). Package check: the origin list in the WGT equals the approved list | In package 2 | Refusal probes on the TV: unlisted origin, redirect off-list, child off-list → no request (server log plus page log) |
| 3 | **Real provider adapters** | Lane A seed pipeline from the existing publisher (IA, NASA, Blender), rights-gated; Live: broadcaster channel definitions in the signed lineup; Lane B: Xtream and M3U already built, Jellyfin adapter new | **G: DEC-29** (titles), **DEC-30** (channels), **DEC-09** (TMDB), your own subscription or server for Lane B | Each provider plays at least 2 titles or channels on the TV |
| 4 | **Automatic discovery and resolution** | Register the real adapters in `ProviderEngine` for the Dev build; Details shows "Play" only when at least one eligible source exists; Lane C shows "Open in <app>" | none beyond 3 | Play from Details with no manual choice for each provider |
| 5 | **Ranking and quality** | Seed device-profile scores from S1 (MP4 H.264, HLS, TS forms); quality cap setting; learned health from `intelligence.ts` | none | Best source chosen on titles with more than one source; quality cap respected |
| 6 | **Automatic fallback** | Fault-injection rows on the TV (`failOnce` extended to N sources: first open throws, prepare hangs past 30 s, an HTTP 404) | none beyond 3 | Two-source fallback on the TV: the first source fails and the second plays without user action (the case only host-tested today) |
| 7 | **Physical end-to-end with real streams** | Extend `reg2.mjs` and `phase-run.mjs` with network scenarios; network loss handling | **G: install** (one per build) | The P2 checklist on real content; 2 h networked soak; N8-style network loss |
| 8 | **Catalog synchronization and availability** | `refresh.ts` against the loopback `catalog-api`; availability = a probe of the source at publish time plus learned health on the TV; revocation | **G: DEC-10** (signing key, generated offline by you), **DEC-19** (host; my recommendation: static files on the existing VPS) | The TV refreshes from the host; a revoked source disappears; last-known-good after a failed refresh |
| 9 | **Manager source management** | Lane B source records in the Manager (M3U, Xtream, Jellyfin; credentials kept in the Manager store, never exported in the catalog); export to the signed lineup and catalog; TV import path | Hosting decided in 8; delivery to the TV over the relay is gated by the relay host | Add a source in the Manager → it appears on the TV and plays |
| 10 | **Remote, Send to TV, Cast, production readiness** | Remote PWA and relay (built); cast F1–F6 harness; M8 manifest diff; M9 soak driver | **G: relay hosting (G9), F1–F6, Shaka in Dev, M8 sign-off, production network gate, M9 release** | Per `docs/M8-PRODUCTION-READINESS.md` |

Then, last: UI/UX polish, then reversible debloat.

## 4. Consolidated approvals (as few requests as possible)

| Request | Contains | When |
|---|---|---|
| **1. DEC-24** | 4 questions (sent 2026-12-09) | Now |
| **2. Networked Dev + first sources** | Networked LORI TV Dev build (internet; origin list = the DEC-24 origin plus the Lane A hosts `archive.org` + `*.archive.org` mirror policy, `images-assets.nasa.gov`, `download.blender.org`); DEC-29 list of 10–20 titles I propose with rights notes; DEC-09 confirmation; one sign and install | After the DEC-24 result |
| **3. Live and your own sources** | DEC-30 broadcaster channels I propose (official HLS with published terms); your M3U, Xtream or Jellyfin details, entered by you; origin list extended per source | With or after 2 |
| **4. Sync and hosting** | DEC-10 key (you generate it), DEC-19 host, the VPS change for static catalog files | When stage 8 is ready |
| **5. Remote/Cast and release** | Relay hosting, F1–F6, Shaka in Dev, M8, production gate, M9 | Last |

**Open design point for package 2:** Internet Archive answers with a 302 to rotating `dn*.archive.org` mirrors.
- AVPlay follows it natively; S1 F2-1 played it.
- The in-app gate approves the `archive.org` entry URL; the redirect target cannot be checked by the app, which matches the S1 finding.
- For `connect-src`/Shaka, `*.archive.org` would be needed; I recommend **AVPlay only** for Internet Archive, keeping wildcards out of the CSP.

## 5. What I do now without approval
1. **Done 2026-12-09:** the Dev network profile (`apps/tv/scripts/net-profile.mjs`, `build-dev-stage.mjs --net-profile <file>`). One validated list of bare public https origins renders the CSP (connect/media/img), `<access>`, the internet privilege and the in-app media gate list; without a profile the stage keeps the offline policy (`tests/net-profile.test.mjs`, stage verification). `package-dev.mjs` always rebuilds the offline stage, so a networked stage cannot be signed until approval package 2 changes that. The proposed package 2 list is `apps/tv/net-profiles/package2-proposal.example.json` (marked NOT APPROVED).
2. The Lane A seed candidate list for DEC-29 (metadata and rights notes only; nothing published).
3. The N-source fault-injection scenarios (stage 6) on host and DOM doubles.
4. The Jellyfin adapter, host tested against a loopback fake.
5. Manager Lane B source records (loopback).
