# LORI TV — Final Architecture (Final-Spec-03)

Version 2.0 · 2026-11-29 · Specification only; nothing here is implemented unless §1 says so.

This revision consolidates:
- Final-Spec-02 (preserved unchanged in `..\Final-Spec-02\`);
- Content-Ecosystem-01;
- Competitive-Deep-01 together with its Addendum 01.

**Companion documents (same folder):**
- `FINAL-PRODUCT-SPECIFICATION.md`
- `FEATURE-COVERAGE.md`
- `PROVIDER-INTEGRATION-MATRIX.md`
- `ACCEPTANCE-CRITERIA.md`
- `DECISIONS-AND-OPEN-QUESTIONS.md`
- `IMPLEMENTATION-PLAN.md`

**Labels.**

| Label | Meaning |
|---|---|
| VERIFIED | Code, command output or probe evidence |
| RECORDED | Repository documents |
| USER-REPORTED | Stated by the user; no stored artifact |
| PROPOSED | This design |
| UNVERIFIED-HW | Needs a test on UE50M70HAUXXH |

**Precedence.** `AGENTS.md` precedence applies: MASTER_PROMPT, then ARCHITECTURE and ARCHITECTURE_DECISIONS. ADR numbering belongs to `docs/ARCHITECTURE_DECISIONS.md`.

**Approval status.** User approvals given in chat on 2026-11-23 (DEC-01, DEC-04, DEC-11) are **not yet recorded** as ADR refinements. DEC-24 (the production network gate) stays **blocked**.

---

## 1. Baseline: what exists today

Verified 2026-11-23; rechecked 2026-11-29. HEAD `150fb69` is unchanged.

**Repository.**
- Branch `checkpoint/b0-2026-11-21`, HEAD `150fb69`.
- Uncommitted H-experiment fixes in `experiments/samsung-h/` are preserved.
- Host tests: 216/216 pass.
- `tsc` exits 0.
- The H2 harness passes 8/8.

**Production app.**
- `O12p0Tvvrb.LORITVProduction` (M3, accepted on the TV).
- Shell, focus and history are accepted.
- The CSP is `connect-src 'none'; media-src 'none'` with no privileges, so the app **cannot play anything**.

**Content Engine.**
- Exists as a fixture-only reference implementation: 13 records, registry, eligibility, signed revisions with a test signer, in-memory state.

**Playback.**
- Three separate AVPlay pilots: 09B MP4, 10A VOD HLS, 10B live HLS.
- On the TV, Phase 00 R6 (MP4) and R8 (HTTPS HLS) PASSed in the diagnostic app (RECORDED, user-confirmed).
- The 10A result is USER-REPORTED. 10B has never been tested on the TV.

**Samsung experiments.** H1–H11 are **NOT EXECUTED**.

**Missing entirely.**
- Every content screen.
- Resolver.
- Tracks.
- Progress.
- Durable storage.
- Credentials.
- Any real provider.
- Any add-on support.
- Handoff.

---

## 2. Architecture at a glance

```
                 ┌──────────────────────────── LORI TV (Tizen 10.0, apps/tv) ──────────────────────────────┐
                 │  Screens (Home · Movies · Series · Live/EPG · Search · Details · Watchlist · Settings)  │
                 │                     │                     │                         │                   │
                 │           Unified Catalog & Search (WorkKey)        Progress · Watchlist · Favorites   │
                 │                     │                                                                   │
                 │                Source Resolver ── ranking ── sequential fallback ── handoff offer      │
                 │                     │                                                                   │
                 │     Playback Session Controller (single AVPlay owner, recovery ladder, verification)   │
                 │                     │                                                                   │
                 │      Provider layer:                                                                   │
                 │        Lane A  catalog providers (signed)   ← native adapters + LORI static add-ons    │
                 │        Lane B  user sources (device-local)  ← Xtream/M3U · Jellyfin · user add-ons     │
                 │        Lane C  handoff targets              ← launchAppControl to official apps         │
                 └─────────────────────────────────────────────────────────────────────────────────────────┘
   Off-device (free-first, ADR-004/008): static publisher (TMDB metadata + Lane A content → signed catalog
   and signed static add-on JSON) · minimal freshness authority (approved boundary). No video hosting,
   no media proxy, no add-on proxy, no mandatory PC, no mandatory Jellyfin.
```

### 2.1 Concepts adopted, with their exact source

All adoptions are concepts only. **No proprietary code is copied.**

| Concept | Taken from | Where it lands |
|---|---|---|
| TMDB-keyed catalog, details layout, search over titles and people | Watched.cx, Zorvi, MovieBox (search, filter, suggest, BFF shape) | §4, §6 |
| Modular provider interface (discover / search / meta / servers / resolve) | Streamflix `Provider` + `Extractor` split | §5 (capability-split) |
| Data-only add-on protocol (manifest, catalog, meta, stream, subtitles, `tv` + `date` EPG) | Stremio add-on protocol (MIT SDK docs) | §5.3 |
| `resolveAgain`, ID triggers, stable source IDs, `infos` (free / subscription / rent) | MediaURL | §4.1, §5 |
| Ranked automatic fallback; user ranking controls ("Tried first / next") | Haven (decompiled) | §7 |
| Same-source recovery ladder: buffering timeout, frozen-frame watchdog, bounded reconnects, decoder retry, network-change reconnect | Nura Player (decompiled) | §8.3 |
| Single hardware decoder, so no second player | Nura | §8 |
| Encrypted local store, hardware-held key | Nura | §11 (Tizen analogue) |
| Official-app launch payloads and app-list cache; IME 65376 | Couch TV, Free My TV / haven-tv (MIT) | §12, §10 |
| Progress rules (3 % / 2 min / 90 % / −10 s) | Streamflix | §9 |

### 2.2 Rejected, with the reason

| Rejected | Reason |
|---|---|
| Embed-host server lists | Zorvi, Watched, Streamflix `TmdbProvider`: unauthorized third-party streams |
| Scrapers and extractors | Streamflix, Anilili, CloudStream: unauthorized extraction |
| Circumvention | Anilili's Cloudflare-clearance and captcha modules |
| Mirror rotation | MovieBox: unlicensed distribution |
| Remote-code extensions | CloudStream, Kodi, Haven's QuickJS lists: "no arbitrary remote JS" |
| Torrent and debrid chains | Stremio Service, Haven |
| Stremio-hosted services | WatchHub restricted, Cinemeta terms unknown, Public Domain Movies torrent-only |
| GPL client code | stremio-web, jellyfin-web, Kodi |

---

## 3. Module map (all under `apps/tv/src`; no new dependency or framework)

| # | Module | Responsibility | Builds on | Status |
|---|---|---|---|---|
| M01 | `content/` | Canonical records, validation, registry, eligibility, signed revisions, refresh | Existing `content/*` | Exists (fixture-only); schema v2 needed (§4) |
| M02 | `identity/` | WorkKey derivation, alias table | `canonicalId` | New |
| M03 | `catalog/` | Persisted verified catalog, cached eligible projection (fixes N4), merge with Lane B library | `publisher.ts`, `eligibleProjection` | New |
| M04 | `search/` | Local index: titles, aliases, people, genres, year; accent-folded; scopes | — | New |
| M05 | `providers/` | Capability-split contracts; native adapters; **add-on protocol adapter** (§5.3); Lane B adapters (Xtream, M3U, Jellyfin, user add-on) | `ProviderAdapter`, `provider-transport.ts`, `live-m3u.ts` | New / refactor |
| M06 | `resolver/` | Candidate collection, gating, ranking, sequential attempts, budgets, handoff offer | `sourceDecision`, `registry.permits` | New |
| M07 | `player/` | Single AVPlay owner, generation tokens, release barrier, recovery ladder, playback verification, VOD and live policies, error parser | Merge of the 3 pilots | New |
| M08 | `player/tracks.ts` | Audio and subtitle enumeration, selection, preferences | — | New (H11) |
| M09 | `progress/` | Per-profile progress by WorkKey, Continue Watching, Watchlist, Favorites, autoplay-next | — | New |
| M10 | `storage/` | IndexedDB repository and migrations; preferences stay in `localStorage` | `preferences.ts` | New (HW-S1) |
| M11 | `storage/credentials.ts` | WidgetData → KeyManager → session-only | — | New (H8/H9) |
| M12 | `live/` | Channels, XMLTV and add-on EPG, Now/Next, zapping, stream health, sleep timer | `live-m3u.ts`, `Programme` | New |
| M13 | `screens/`, `components/` | All UI per `UI_UX_SPEC.md` | `frame.ts`, focus, history | New on the accepted shell |
| M14 | `platform/` | Network policy (runtime CSP narrowing if H2 passes), lifecycle, key registration incl. 65376, **handoff** (`launchAppControl`, app-list cache) | `tizen-keys.ts`, `remote-input.ts` | New / extend |
| M15 | `profiles/` (extension, Phase 05) | Profiles, kids flag, PIN gate at navigation and playback | ADR-006 | Later |
| M16 | `pairing/` (extension, Phase 07) | Remote pairing, command channel, Send to TV, Cast | ADR-003, C01–C05 | Later |

**Dependency rule.**
- Screens use catalog, search, progress and the resolver.
- The resolver uses catalog, the Lane B library, the provider layer and the player port.
- Only M07 imports `webapis.avplay`. Only M14 imports `tizen.application`.
- Nothing below M13 touches the DOM.

---

## 4. Data model

### 4.1 Canonical schema v2 (additive over v1; migration tests required)

| Record | Additions |
|---|---|
| `ContentItem` / `Series` / `Episode` | `workKey`, `externalIds {tmdb, imdb}`, `releaseDate` / `firstAirDate` / `airDate`, `runtimeMs`, `rating {source, value, votes}`, `castIds[]` (≤ 20), `originalLanguage` |
| `Person`, `Credit` (new) | TMDB person ID, names, artwork; `workKey`, `personId`, `role`, `character`, `order` |
| `PlaybackSource` | `stableSourceId`; `format: hls \| mp4` (+ `ts` after H10-2; `mov` / `mkv` only after an HW profile test); `audioLanguages[]`; `subtitles[]` (registered origins); `qualityLabel`; `refresh: static \| resolve-again`; `origin: native \| addon:<addonId>`; `infos[]` (free / subscription / rent, from MediaURL) |
| `HandoffTarget` (new) | `workKey`, `appId`, `payloadKind`, `regions`, `offerType` (free / subscription / rent / buy), `sourceRef` (availability-provider record). Never playable in LORI |

Unchanged invariants:
- Metadata never implies playability.
- No title-only matching.
- Record IDs stay provider-scoped.
- The caps stay at 1,000 / 500 / 1,500 until DEC-16.

### 4.2 WorkKey

| Kind | Key |
|---|---|
| Movie | `m:tmdb:<id>` |
| Series | `s:tmdb:<id>` |
| Episode | `e:tmdb:<tv>:<s>:<e>` |
| Channel | `c:<providerId>:<channelId>` |
| User-lane channel | `c:user:<sourceId>:<tvg-id or normalized name + index>` |
| No TMDB match | `m:p:<providerId>:<recordId>` (likewise `s:` and `e:`) |

- A versioned alias table carries progress across re-mappings.
- Lane B items join by external ID only: Jellyfin ProviderIds, add-on `tt` IMDb IDs mapped to TMDB, Xtream `tmdb` fields where present.

### 4.3 Local stores (IndexedDB, proposed; HW-S1)

| Store | Content |
|---|---|
| `profiles` | Profile settings |
| `progress [profileId, workKey]` | Viewing progress |
| `watchlist` | Watchlist entries |
| `favorites` | Favorite channels |
| `sourceHealth [stableSourceId]` | `lastSuccessAt`, `lastFailureAt`, `lastFailureClass`, `consecutiveFailures`; local only |
| `rankingPrefs [profileId]` | Order, preferred labels, quality cap, preferred audio |
| `userSources` | Non-secret settings and `credentialRef` |
| `userLibrary` | Normalized Lane B items |
| `addons` | Manifest snapshot, approved origins, enabled flag, last refresh |
| `catalog` | Verified catalog revisions |
| `policy` | Sequence and tombstones |
| `appListCache` | Handoff app list |

Eviction never touches progress, lists, policy or tombstones.

---

## 5. Provider layer

### 5.1 Capability-split contract

This replaces today's six-method `ProviderAdapter` (N10).

```ts
type Capability = 'catalog' | 'search' | 'metadata' | 'resolve' | 'subtitles' | 'epg' | 'health' | 'handoff';
type ContentType = 'movie' | 'series' | 'episode' | 'channel';
interface ProviderDescriptor {
  id: string; lane: 'catalog' | 'user' | 'handoff'; kind: 'native' | 'addon';
  contentTypes: ReadonlySet<ContentType>; capabilities: ReadonlySet<Capability>;
  formats: ReadonlySet<'hls' | 'mp4' | 'ts'>; auth: 'none' | 'user-credential' | 'user-token';
  idTriggers: ReadonlyArray<'tmdb' | 'imdb' | 'provider'>;
  origins: { api: string[]; media: string[]; artwork: string[]; subtitles: string[] };
}
// CatalogCapable.discover, SearchCapable.search, MetadataCapable.metadata, ResolveCapable.resolve(workKey),
// SubtitleCapable.subtitles, EpgCapable.epg, HealthCapable.health, HandoffCapable.offers(workKey)
```

**Rules.**
- Adapter output is untrusted.
- An adapter never approves rights or widens origins.
- A descriptor that differs from its registry or user record is rejected (AC-PRV-1, AC-LANE-3).

### 5.2 Native providers (Streamflix-style modules, authorized sources only)

| Lane | Adapter | Runs | Status |
|---|---|---|---|
| A | Internet Archive (PD films), NASA, Blender open movies, curated broadcaster HLS | Publisher | Candidates; formats VERIFIED by probe; rights per item / channel |
| A | TMDB metadata + watch-providers | Publisher (key off-device) | DEC-09 |
| B | Xtream (`player_api.php` family), M3U (+ `url-tvg`) | TV | H10, DEC-07 |
| B | Jellyfin (REST API, user token) | TV | Optional; H4 / H5 |
| C | Handoff (Tubi, Plex, Samsung TV Plus, Netflix, YouTube and others) | TV | DEC-22 |

### 5.3 Add-on protocol adapter (Stremio-compatible, data-only)

| Aspect | Rule |
|---|---|
| Transport | HTTPS GET of `/manifest.json`, `/catalog/{type}/{id}[/{extra}].json`, `/meta/…`, `/stream/{type}/{id}.json`, `/subtitles/…` |
| Size and time limits | Through `provider-transport.ts`; JSON validated by the bounded parser; no HTML or JS rendered |
| Accepted streams | `url` with HTTPS HLS or MP4 on the add-on's approved media origins; `externalUrl` → Lane C offer only |
| Rejected streams | `infoHash`, `fileIdx`, `nzbUrl`, `servers`, any archive URL list, `ytId` (until DEC-31), `proxyHeaders`, `notWebReady: true`, and Referer / User-Agent requirements |
| Mapping | `countryWhitelist` → Territory; `subtitles[]` → SubtitleRef (registered origins); `behaviorHints.bingeGroup` → ranking group |
| EPG | `tv` type, `date` guide catalog, `metasDetailed` programmes → `Programme` |
| Lane A | LORI's own add-ons are **static signed JSON** from the publisher. LORI's signed catalog is the trust root; the add-on format is the transport |
| Lane B | User-added add-ons follow §5.4 |

### 5.4 Secure opt-in user-configurable add-ons (DEC-28)

| # | Requirement |
|---|---|
| 1 | Off by default; the user types the exact HTTPS manifest URL. No directory, recommendation or index of third-party add-ons in LORI |
| 2 | Data only: JSON parsed by the bounded validator. **No code execution** (rejects the Haven / CloudStream model) |
| 3 | Stream filter as in §5.3; plain HTTP only for private-range hosts after acknowledgement (DEC-06) |
| 4 | Device-local (DEC-04 lane): never published, never merged into the signed catalog. Per-add-on enable, disable and remove; manifest refresh at most daily |
| 5 | Media origins are approved per add-on by the user. Enforcement depends on DEC-05 (runtime CSP narrowing) and the resolver allowlist (DEC-18) |
| 6 | The user attests rights. The source name and origin show on every stream; no LORI endorsement |
| 7 | Global kill switch through a signed control field (DEC-32) |

---

## 6. Unified catalog and search

- **Catalog = Lane A eligible projection ∪ Lane B library**, joined by WorkKey.
- **Metadata-only TMDB titles are searchable** but are labelled:
  - "Available in: <app>" when there is a Lane C offer;
  - "Not available" otherwise.

  They are never shown as playable.
- **Search** (Watched / MovieBox shape: search, filter, suggest):
  - local index; 250 ms debounce;
  - scopes ALL / MOVIES / SERIES / CHANNELS (SPORTS later);
  - matches titles, aliases, original titles, cast, genres and year;
  - suggestions from local history and index prefixes.
- **TMDB-wide search** (titles not in any lane) is a **publisher-built metadata index**, so the TV never holds the TMDB key. Its size is budgeted (DEC-16); results without sources show the availability label.

---

## 7. Source resolver: ranking and automatic sequential fallback

DEC-01 is user-approved (not yet recorded). The budget values are DEC-02.

**1. Collect** candidates for the WorkKey:
- Lane A eligible `PlaybackSource`s (native and LORI add-ons);
- Lane B library items;
- `resolve()` results from enabled Lane B adapters and user add-ons with a matching ID trigger.

**2. Gate.**
- Lane A uses `sourceDecision` (rights, territory, expiry, revocation, canonical URL, registered origin, fresh observation, device-profile evidence; DEC-03).
- Lane B uses enabled state, user-approved origin, the canonical URL check, credential availability, format, and the add-on stream filter.
- Both lanes skip sources with 3 or more failures in 24 h, unless no other candidate remains.

**3. Rank** (deterministic; Haven-style user controls on top):
1. individual device evidence;
2. local success in the last 30 days;
3. user source order and preferred labels (`rankingPrefs`);
4. quality cap and preference;
5. audio language match;
6. format preference HLS > MP4 > TS;
7. fewer recent failures;
8. lane: A before B, unless "prefer my sources";
9. provider priority;
10. `stableSourceId` as the tie-break.

**4. Attempt one source at a time.**
- At most **3 attempts within 45 s** (PROPOSED).
- Each attempt:
  - recheck eligibility;
  - refresh the URL when `resolve-again` applies;
  - `controller.start`;
  - **playback verification** (§8.2).
- Before the next attempt, the controller must report `released` (native `NONE`). **Never two sessions.**

**5. Failure classes.** `INELIGIBLE` (skip), `RESOLVE_FAILED`, `OPEN_FAILED`, `PREPARE_TIMEOUT`, `NATIVE_ERROR:<code>`, `NO_CLOCK_ADVANCE`, `FROZEN_FRAME`, `STALL`, `AUTH_FAILED` (skip the rest of that user source).
- `OFFLINE` stops everything.
- `RELEASE_FAILED` stops with `PLAYER_STUCK` (DEC-17).
- `USER_CANCELLED` stops.

**6. Midstream (VOD).** After the recovery ladder (§8.3) is exhausted, fall back once to the next candidate at `last − 10 s`; at most 2 per session (DEC-13).

**7. Live.** Ladder first, then the next channel source; at most 2 cross-source fallbacks per 10 minutes.

**8. User-visible states.**
- "Starting…" → "Trying another source (k of N): <source name>", with the Haven "Tried first / next" wording and no URL.
- At the end: one message with Retry and Back.
- If a Lane C offer exists, also "Watch on <app>".

**9. Health.**
- Success resets `sourceHealth`.
- Failures increment it, except `USER_CANCELLED` and `OFFLINE`.

Invariants:
- A denied, revoked or expired source is never attempted.
- No HTML5, untrusted or authorization / geo fallback.
- No discovery during playback.

---

## 8. Playback Session Controller (single AVPlay owner)

### 8.1 State machine

```
idle → opening → preparing → ready → starting → playing ⇄ paused     (buffering overlay)
playing → ended | recovering → playing | error
any → releasing → idle | stuck
```

| Transition | Guard |
|---|---|
| `idle → opening` | Native `NONE`; one module-level owner (replaces the three `WeakSet`s) |
| `preparing → ready` | `prepareAsync` OK within 15 s (VOD and live; PROPOSED) |
| `ready → starting` | Seek to resume (VOD), then `play()` |
| `starting → playing` | **Verification** (§8.2) |
| `* → releasing` | Stop if `READY` / `PLAYING` / `PAUSED` (a throw is tolerated), `close()` always, then confirm `getState() === 'NONE'` within 5 s (H6) |
| `releasing → stuck` | Bound exceeded; keep ownership; block new sessions (A3, unless H7-1) |

- Generation tokens filter stale callbacks; the 10B pilot is the template.
- `visibilitychange` (hidden) and `pagehide` always release.
- One `onerror` parser (`errors.ts`; payload shape UNVERIFIED-HW).
- Navigation awaits `release()`, which fixes N5.

### 8.2 Playback verification

Success is declared only when **all** of these hold:
1. `oncurrentplaytime` advanced at least 3 s of media time;
2. there was no `onbufferingstart` without a matching completion during that window;
3. the duration is valid (VOD) or the live clock is monotonic.

Until then the state is `starting`. A timeout of 10 s after `play()` gives `NO_CLOCK_ADVANCE`.

### 8.3 Recovery ladder (Nura concepts; values PROPOSED, DEC-02)

| Step | Trigger | Action |
|---|---|---|
| R1 | Buffering longer than **20 s live / 30 s VOD** (Nura: 25 s; 45 s timeshift) | Same-source reopen at the current position (VOD) or live edge |
| R2 | Frozen clock: `oncurrentplaytime` unchanged for 10 s while `PLAYING` and not buffering (the AVPlay analogue of Nura's frozen-frame watchdog) | Same-source reopen |
| R3 | Network change (Tizen network event if available, UNVERIFIED-HW) | Reopen after the network is back; does not count against the budget |
| R4 | Live provider closed the stream (`onstreamcompleted` on live) | Reopen |
| R5 | Reopen budget exhausted (**live: 2 per 10 min; VOD: 1**; Nura uses 4) | Hand to the resolver for cross-source fallback (§7.6 / §7.7) |

- There is no "software decoder" or "second engine" step: AVPlay exposes no decoder choice, and HTML5 fallback is excluded.
- All reopens are **release to `NONE`, then open**. Never two players: the TV has a single hardware decoder (Nura evidence).

### 8.4 Policies

| Policy | VOD | Live |
|---|---|---|
| Startup | 15 s | 15 s |
| Pause | Unlimited | 20 s, then Go Live |
| Seek | ±10 s / ±30 s | Go Live only |
| Progress writes | Every 10 s, on pause and on release | No progress; recent channels only |

---

## 9. Tracks, progress and lists

**Tracks (H11).**
- `getTotalTrackInfo`, `setSelectTrack` and `setSilentSubtitle`.
- Profile audio and subtitle preferences: Off / Auto / Always.
- External subtitles only from registered origins (catalog or user server). No OpenSubtitles (DEC-14).

**Progress.**
- Key `[profileId, workKey]`; one history across providers.
- Started: more than 2 min or more than 3 %. Completed: at least 90 % or end of stream.
- Resume at saved position − 10 s.
- Continue Watching shows at most 20 items.

**Autoplay next episode (DEC-11).**
- Per-profile setting, Off by default.
- 10 s countdown with Play now and Cancel (Cancel focused).
- Goes through the resolver and the PIN gate.
- Chain limit of 3; never for live TV, movies or Home.

**Lists.** Watchlist and Favorites are per profile and keyed by WorkKey.

---

## 10. Live TV and EPG

**Channel sources.**
- Lane A curated broadcaster HLS.
- Lane B Xtream / M3U channels.
- Add-on `tv` catalogs (LORI's own, or user add-ons).

**EPG.**
- XMLTV parser: bounded, DTD and entities off.
- Xtream `get_short_epg`.
- Add-on guide catalogs.
- 48 h window in UTC; ambiguous times are quarantined.

**Zapping.**
- CH± if registered, else on-screen controls; last-channel toggle.
- A 400 ms coalesce window; the last target is opened through release, then start.
- No pre-warmed second player.

**Other.** Stream health uses §8.3. Sleep Timer offers 30 / 60 / 90 min. Mini-player / PiP stays feature-flagged OFF.

**Text input.** IME Done (65376) is mapped to OK.

---

## 11. Settings, credentials and security

- **Preferences** stay in `localStorage`. **Durable data** goes to IndexedDB (HW-S1).
- **Credentials:** WidgetData if H8 passes, else KeyManager if H9 passes, else session-only. Tokens are preferred.
  - Descriptors hold handles; the secret is joined only at transport or open time.
  - Redacted everywhere (AC-LANE-2).
- **Network policy** (DEC-05, DEC-24 blocked):
  - package ceiling plus runtime narrowing only if H2 passes completely and a security review accepts it;
  - otherwise exact origins only, which limits Lane B to origins known at build time.
- **AVPlay origin control:** if H1 shows AVPlay ignores CSP, the resolver allowlist is the only media guard.
- **SSRF and redirect rules** of ARCHITECTURE §15 apply to every adapter and add-on.
- **Logs** never contain URLs with credentials, tokens or user-add-on hosts beyond the display name.

---

## 12. Official application handoff (Lane C, secondary)

| Aspect | Design |
|---|---|
| Data | TMDB watch-providers (per country; JustWatch-sourced; attribution) from the publisher. `externalUrl` from add-ons becomes an offer only |
| Mechanism | `tizen.application.launchAppControl` with app ID + payload (Couch TV / Free My TV pattern); app-list cache via `getAppsInfo` |
| Privileges | `application.launch`, `application.info`, which need the DEC-24 gate |
| UX | The secondary button on Details and on the all-failed screen: "Watch on <app>". It never auto-launches. Back from the other app is OS-owned |
| Limits | Per-app payloads are unverified on this model (HW-L1). Undocumented operations (e.g. `eden_resume`) need explicit approval |

---

## 13. Full product scope: core release versus extensions

**Nothing is removed.** Extensions keep their existing phase documents and gates.

| Capability | Tier | Owning phase / document | Dependency |
|---|---|---|---|
| Home, Movies, Series, Live TV, EPG, Search, Details, seasons and episodes, Continue Watching, Watchlist, Favorites, Settings, provider management, resolver, fallback, recovery, tracks, handoff | **Core release (R1)** | Phases 02–04, 06; this spec | DEC-24 gate |
| Profiles, kids profiles, parental PIN at navigation and playback | **Core release (R1-b)**: MASTER_PROMPT requires it | Phase 05, ADR-006 | DEC-12, HW-S1 |
| Sleep Timer, Channel Zapping, Stream Health | **Core release (v1 targets)** | TV_ENHANCEMENTS_SPEC | — |
| Sports Center (fixtures and scores ≠ streams) | **Extension E1** | Phase 06 | Sports-data provider rights |
| LORI Remote PWA: pairing, D-pad, keyboard, **voice search** (optional), **Send to TV** | **Extension E2** | Phase 07, ADR-003 | LAN or relay decision; T07-01..03 |
| **LORI Cast** (Gallery, Files, authorized URL) | **Extension E3** | Phase 07B, LORI_CAST_SPEC | C01–C05 feasibility |
| **LORI TV Manager** (admin, imports, mapping, audit) | **Extension E4** | Phase 08 | Optional backend approval |
| Mini-player / PiP | **Conditional extension E5** | TV_ENHANCEMENTS §D | HW feasibility; OFF by default |
| **LORI Home** launcher | **Extension E6** | Planning label 14 | Platform feasibility |
| Samsung safe debloat | **Extension E7** | Planning label 15 | Separate approval |
| Trailers (YouTube handoff or official embed) | **Extension E8** | DEC-20 / DEC-31 | Terms |

---

## 14. Content availability: honest statement

| Lane | What really plays in LORI | Evidence |
|---|---|---|
| A | Reviewed public-domain films (Internet Archive: 7,668 PD-labelled feature films, upper bound before review); NASA video; Blender open movies; tens of official broadcaster channels after terms review | Probes VERIFIED; **rights review pending; AVPlay on these hosts UNVERIFIED-HW** |
| B | Whatever the user's own subscriptions, servers and add-ons provide | The user's rights; H-tests pending |
| C | Nothing plays in LORI; it opens the official app | Handoff UNVERIFIED-HW |
| Metadata | All TMDB titles are searchable | **Not playable content** |

Current commercial movies and series are **not** playable inside LORI without licences. No architecture choice changes that.

---

## 15. Inconsistencies to fix during implementation (unchanged from Spec-02, plus additions)

| ID | Issue |
|---|---|
| X1 | Three AVPlay lifecycles |
| X2 | `onerror` parsing |
| X3 | Fat `ProviderAdapter` |
| X4 | `format` is HLS / MP4 only; `publicHttps`-only `permits` (keep for Lane A; add a Lane B gate) |
| X5 | No external IDs |
| X6 | Projection recomputed on each read |
| X7 | Synchronous Back guard |
| X8 | Manifest blocks the network (DEC-24) |
| X9 | Docs stale (DEC-21) |
| X10 | Unused `pc-navigation.ts` |
| **X11** (new) | No `application.launch` privilege for handoff (DEC-24) |
| **X12** (new) | No add-on JSON validator; reuse `parseBoundedJson` limits |
