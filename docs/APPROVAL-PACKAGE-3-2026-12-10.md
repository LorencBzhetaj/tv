# Approval package 3: one Play button for every source (updated 2026-12-12)

**Nothing here is active, and no implementation has started.** Package 2 was accepted by the owner on 2026-12-12, with its documented limits: `docs/PACKAGE-2-ACCEPTANCE-2026-12-10.md`. The baseline is the final package 2 build `fdd4cf8`, on the TV, and commit `dece48c`.

This update replaces the draft of 2026-12-10. It adds the actionable findings of Competitive-03 and Content-Ecosystem-02 (`C:\Users\Krris\lori-research\competitive-03\`). The research is not repeated here. The code was read again at `dece48c`, because the research read an older commit (`9102cfc`).

## 0. Implementation status (2026-12-12, host only)

The owner approved package 3 on 2026-12-12 (P3-A to P3-I). Host implementation of W1–W8 is committed locally: `b10958e`…`fdb09c7`. **Every result below is simulated** (fake loopback servers, an in-memory add-on, the strict AVPlay mock, DOM doubles). Nothing was signed, installed or run on the TV. No network origin was activated.

| Item | Status | Simulated tests | Real acceptance still needed |
|---|---|---|---|
| W8 stall rule, length check | Built | `p3-w8-playback-rules` | Package 2 soak and Wi-Fi test repeated on the next build |
| W1 Play asks every source at once | Built; the Dev app routes Play through it | `p3-w1-discovery` | A real second provider on the TV |
| W2 one title across sources, "Not the same title" | Built | `p3-w2-title-match`, `p3-w2-title-ui` | The owner's library on the TV |
| W3 M3U, Xtream | Built: connector, approval on the TV, test, connect | `p3-w3-w4-sources` | The owner's provider and its exact origins (P3-B, P3-C) |
| W4 Live TV from the owner's source | Built: channels and guide, time offset, country pass | `p3-w3-w4-sources` | Large playlist and guide on the TV |
| W5 Jellyfin | Built: Quick Connect, sign-out | `p3-w5-jellyfin` | Only if the owner runs Jellyfin; plain HTTP needs P3-D |
| W6 user add-ons | Built: off by default, kill switch, typed address | `p3-w6-addons` | An authorized add-on and its exact origins. Not done: HLS addresses without `.m3u8` |
| W7 official-app handoff | Built: "Watch on <app>" after every source failed | `p3-w7-handoff` | Opening each installed app on the TV |
| W9 more films | Candidate list only: `docs/PACKAGE-3-W9-RIGHTS-CANDIDATES.md` | — | A rights record and approval per film |

- **Fix included in W5:** the Dev app passed no user-source state to the playback gate, so connected sources would have been refused.
- **Investigation:** adding providers without a new installation, in `docs/PACKAGE-3-PROVIDER-ADDITIONS-WITHOUT-REINSTALL.md`.

## 1. Goal

Today, Play uses only LORI's own signed catalog (lane A). After package 3, one Play press asks every source the owner has connected:

| Lane | Sources |
|---|---|
| A | LORI's signed catalog |
| B | The owner's M3U, Xtream, Jellyfin and authorized add-ons |
| C | The official apps, offered only as a button |

The result is shown as one title and starts the best version. If that version fails, the next one starts at the same minute.

## 2. Facts that shape the plan

- **A new server means a new signed build.** The app's own requests are limited by the CSP fixed in the signed package. This covers the Xtream, Jellyfin and add-on APIs and the media check before playback. So every server of the owner's must be named before the build, and adding one later needs a new signing and installation.
- **The server names stay out of Git.** They go into a local, untracked network profile, like device addresses.
- **LORI's own check is the only control for media.** AVPlay ignores the CSP and `<access>` (H1, H3). The origin check right before AVPlay opens a file stays the only control for media addresses, and nothing in package 3 weakens it.
- **Commercial content stays out.** Mainstream films come only from the owner's own sources or the official apps. LORI does not check whether the owner's provider holds the rights to its channels.

## 3. Work items: what exists, what remains, acceptance

"Built" means the code exists and passes host tests. "TV" means it was checked on the Samsung. Acceptance runs on the TV unless the criterion is marked U (unit test).

### W1. Providers connected to Play, with automatic discovery (largest gap)

**Built:**
- `ProviderEngine`: registration, checks against the configured record, and the providers able to resolve a title (`providers/contracts.ts`).
- The resolver with ranking, health, the quality limit and sequential fallback. Tested on the TV with lane A.
- `gateCandidate` with the rules for lane B, and the credential store.

**Missing:**
- The engine is created only in tests. In the app, Play collects candidates only from the lane A catalog (`app/playback.ts` `collect`).
- No request is sent to several providers at once with a time limit.
- User libraries are not added to the catalog.

**Remaining work:**
1. Register lane A and every enabled lane B source in one engine.
2. On Play, ask all of them at once, with a 3 s limit each (proposed). A late answer is ignored.
3. Rank everything together, with the existing rules.
4. At start-up, and on a refresh the owner starts, load each library into the catalog, within the existing size limits.

**Acceptance:**
- A title available from two sources shows once. Play starts the better one. If that one fails, the other starts at the same minute.
- A source that answers too slowly does not delay Play beyond the limit.
- With every lane B source disabled, Play works as in package 2 (AC-LANE-4).
- An adapter that differs from its configured record is rejected (AC-PRV-1, AC-LANE-3; U).
- The request log shows only origins that are listed in the package and approved by the owner (AC-SEC-1).

### W2. One title across sources (deduplication)

**Built:**
- The unified catalog merges by WorkKey, which is the TMDB ID.
- Lane B items that carry a TMDB ID use it.
- Live channels already have automatic merging and manual link/split (`live/channel-merge.ts`).

**Missing:**
- A rule for titles without a TMDB ID.
- An IMDb-to-TMDB mapping for add-on items.
- A "Not the same title" choice, and a manual split that a refresh cannot undo.

**Remaining work:** apply these rules, in this order:
1. Same TMDB ID, or an IMDb ID mapped to it: merge.
2. Same normalised title, same year and length within 5% (proposed): merge.
3. Anything else stays separate. Never merge on title alone.
4. The owner's manual splits and joins win over every automatic run.

**Acceptance:**
- Two sources of one film give one tile.
- Two films with the same title but different years stay apart.
- A manual split survives a refresh (U + TV).
- AC-ADD-3 (U).

### W3. M3U and Xtream (the owner's provider)

**Built:**
- The source list in Settings, with credentials kept behind a handle (`sources/source-registry.ts`).
- Adding a source from the phone through LORI Remote.
- A tolerant M3U parser (`live/user-m3u.ts`).
- The Xtream library: live, films, series (`sources/xtream-library.ts`).
- All of this is tested against fake servers on the PC only. In the app, every source shows "waiting for network" (`networkAllowed: () => false`).

**Remaining work:**
- Open the network only for the origins in the local profile.
- Load the libraries, and add a "Test source" action that never shows the secret.
- Ask the owner once before each new server is used.
- Show a warning about plain HTTP.

**Acceptance:**
- AC-PRV-3, AC-PRV-4, AC-PRV-5 and AC-SEC-3, AC-SEC-5.
- AC-LANE-1, AC-LANE-2: no address or password in logs, IndexedDB, exports or the signed catalog.
- On the TV, the owner's provider lists its channels and films, and one film and one channel play.

### W4. Live TV with a real source

**Built and tested on the TV, with synthetic channels only:**
- The live service, channel merging and the EPG ladder (`live/*`).
- XMLTV parsing and the guide store.
- Zapping, the Sleep Timer, Stream Health, variant fallback, the signed lineup and the live watchdog.

**Missing:**
- A real channel source. The owner's M3U or Xtream comes through W3.
- An XMLTV guide fetched from the provider.
- A country pass and a time offset in guide matching.

**Remaining work:**
- Feed W3's channels into the live service.
- Fetch the provider's guide within the existing limits.
- Add the country pass and the time offset.

**Acceptance:**
- AC-LIVE-1..5 on the owner's channels.
- The guide shows 48 h in the TV's local time.
- 20 fast CH+ presses open only the last channel.
- A large playlist stays within memory and scrolls smoothly on the TV (target: the existing limit of 5,000 channels).

### W5. Jellyfin (optional, only if the owner runs it)

**Built:** Quick Connect sign-in, library and direct play (`sources/jellyfin-library.ts`), tested against a fake server only.

**Missing:**
- A source type in the registry.
- A sign-in screen that shows the code.
- A sign-out action that deletes the token.

**Acceptance:**
- Sign-in without typing a password.
- A film in both Jellyfin and lane A shows once.
- With the server off, lane A still plays.
- AC-PRV-2: the library is listed within 60 s for up to 2,000 items.

### W6. Authorized add-ons (optional)

**Built:**
- A bounded Stremio-compatible client.
- A stream filter that drops torrent, Usenet, YouTube, proxy and non-HTTPS entries.
- A gate that refuses user add-ons today (`userAddonsAllowed: false`).

**Missing:**
- Adding an add-on by a typed HTTPS address, and storing it as a secret.
- Registering it in the engine.
- `skip` paging and the `subtitles` request.
- Recognising HLS addresses that do not end in `.m3u8`.
- The kill switch, wired to the signed control.

**Small fixes found by the research:**
- LORI's own manifest declares `search`, which static files cannot answer.
- The licence link is still a placeholder.

**Never:** player or library events are not sent to add-ons, and no directory or recommendations are shown.

**Acceptance:**
- AC-ADD-1, AC-ADD-4, AC-ADD-6..10.
- A slow add-on does not delay Play (W1).

### W7. Official app handoff

**Built:**
- Launch and app-control chains (`home/handoff.ts`, `home/launcher.ts`).
- "Where to watch" from TMDB, with JustWatch credit and opening the app by name.
- A labelled test fixture.
- The dev build has the `application.launch` and `application.info` privileges.

**Missing:**
- Real offers for Albania, shown only for installed apps.
- An offer of the official app after every source has failed. This is a secondary button only, never automatic.
- A check on the TV of each installed app.

**Acceptance:**
- AC-HND-1..4.
- Back returns to LORI.
- A title without data shows no button.

### W8. Playback rules from the research

- **Media check:** three of the four proposed checks are built in `072cc34`: same-origin redirect to another file, no byte ranges, and a web page instead of media. **Missing:** stop and try the next source when the player reports less than half of a known length (proposed).
- **Stall rule, missing:** today there is only one long stall (30 s for films, 20 s live). **Add:** the third stall of 3 s or more within 5 minutes moves to the next version. Each version is tried once, at most 8, and playback never changes to a different channel.
- **Acceptance:**
  - Unit tests for the length check and the stall counter: three stalls switch once, two do not (U).
  - The package 2 files still pass.
  - The 2-hour soak still passes.
  - No retry storm under a Wi-Fi loss (the package 2 test, repeated).

### W9. More authorized films (only with per-item approval)

| Candidate | Origin | Status |
|---|---|---|
| Cosmos Laundromat, Spring, Charge, WING IT! and the other Blender shorts | `video.blender.org`, already approved | Rights record needed per film |
| ESO documentaries, 10 films | `cdn.eso.org`, new | New origin, CC BY 4.0, credit on the detail page |
| Public domain films, 10, checked for Albania | `https://*.archive.org` | Wildcard origin; check the final address after the redirect |
| Wikimedia Commons | — | Only after a WebM/VP9 test on the TV |

## 4. Proposed order

1. **W8:** media and stall rules. Needs no approval.
2. **W1 + W2:** providers into Play, and deduplication. Built against lane A plus a fake lane B source; host tests.
3. **W3 + W4:** the owner's provider, then Live TV.
4. **W7:** handoff.
5. **W5, W6:** only if the owner wants them.
6. **W9:** in parallel, per approved item.

Then one signed Dev build for the TV session.

## 5. Approvals needed from the owner

| # | Decision | Recommendation |
|---|---|---|
| P3-A | Start package 3 implementation (W1, W2, W8 first) | **Yes** |
| P3-B | Which of your own sources exist: M3U, Xtream, Jellyfin, add-ons | **Tell me which.** Only server names are needed for the build. Addresses and passwords are typed on the TV or the phone, never in chat |
| P3-C | Open the network for the named servers of those sources, in the Dev build only, with a question before each first use | **Yes,** for the sources you name |
| P3-D | Plain HTTP on the home network, for example Jellyfin | **Only if needed;** the login would travel unencrypted inside the home |
| P3-E | User add-ons as a feature: typed address, off by default, no directory | **Yes,** if you use any |
| P3-F | Live TV from broadcasters' public streams | **No** (unchanged). Live TV only from your own provider or the official apps |
| P3-G | New film origins: `cdn.eso.org`; `*.archive.org` for a list of 10 checked films; more Blender shorts | **Yes,** each with its rights record before it is shown |
| P3-H | One signing and installation of the package 3 Dev build, with a TV session where you enter your sources | **Later,** when W1–W4 pass host tests |
| P3-I | Letters asking ARTE, RTSH, DW or SRG for permission | **Optional;** I can draft them |

Unchanged:
- Production, the VPS and DEC-24 stay untouched.
- Shaka stays disabled.
- Nothing is pushed or deployed.
- Sports fixtures still need a licensed data source.

## 6. Not in package 3

- MediaSTRM, yt-dlp or any stream extraction.
- Docker or a new server.
- Bundled public IPTV lists.
- Sending viewing activity to add-ons.
- Encrypted sync, recording and live rewind.
- Sports by guide (W10 in the research): waits for a licensed sports data source.
- Switching audio tracks online stays untested until a source with two audio tracks exists.
