# LORI TV — Provider Integration Matrix (Final-Spec-03)

Revision 3 · 2026-11-29. Final-Spec-02 is preserved.

**No provider is approved or implemented.** Approving a *lane* (DEC-04) approves no individual source. While DEC-24 is blocked, **nothing runs in the production package**.

Every row needs, before it can be enabled:
- a rights review;
- a registry entry, or a user record for Lane B;
- device-profile evidence;
- the listed H-tests.

**Evidence labels.**

| Label | Meaning |
|---|---|
| VERIFIED | Format and availability observed by a live probe (Content-Ecosystem-01, Addendum 01) |
| UNVERIFIED-HW | Not yet tested on the TV |

## 1. Lane A: catalog providers (signed; publisher-side ingestion)

| Provider | Content | Form | Format evidence | Rights basis (to review) | HW tests | Status |
|---|---|---|---|---|---|---|
| TMDB | metadata, people, watch-providers | Native adapter (publisher only; key off-device) | API documented; not called (needs key) | TMDB terms + attribution (DEC-09) | Artwork CSP | Candidate |
| Internet Archive | PD feature films | Native adapter → `lori-archive` static add-on | **VERIFIED**: H.264 MP4, HTTPS, Range 206, 302 to `dn*.archive.org` | Per-item PD review (7,668 PD-labelled; upper bound) | HW-F2 (redirect), H1 | Candidate (DEC-29) |
| NASA Image and Video Library | Documentaries | Native → `lori-nasa` | **VERIFIED**: MP4, HTTPS, Range | Mostly PD; per-item | HW-F2 | Candidate |
| Blender open movies | Films | Native → `lori-archive` | **VERIFIED**: `.mov` H.264 206; `.mkv` 200 | CC-BY | HW-F1 (MOV/MKV profile) | Candidate |
| Official broadcaster HLS | Live | Native → `lori-live` (+ EPG) | **VERIFIED** example: Euronews Akamai HLS, H.264/AAC, CORS `*` | Per-broadcaster terms (DEC-30) | H1, soak | Candidate per channel |
| XMLTV EPG | Programmes | Native | — | EPG rights | — | Unselected |
| iptv-org | Seed index only | — | 19,300 streams, mixed rights | Index ≠ rights | — | Seed only |

## 2. Lane B: user sources (device-local, opt-in; DEC-04 user-approved, not recorded)

| Source | Content | Auth | Format | HW tests | Notes |
|---|---|---|---|---|---|
| Xtream-compatible API | Live, VOD, series, EPG | user-credential (H10 forms) | HLS; TS after H10-2 | H2, H8/H9, H10 | Nura / Haven model (concepts) |
| M3U (+ `url-tvg`) | Live | none or credential in URL | HLS; TS after H10-2 | H1, H2, H10 | Parser exists (`live-m3u.ts`) |
| Jellyfin (optional) | Movies, series | user-token | HLS, MP4 | H2, H4, H5, H11 | Never mandatory |
| **User-added Stremio-protocol add-ons** | Any type | none or add-on specific | HTTPS HLS/MP4 only | H1, H2 | §5.4 seven rules; DEC-28; DEC-32 kill switch |
| Plex (user's server) | Movies, series | user-token | HLS | as Jellyfin | Not planned for R1 |

## 3. Lane C: official-app handoff (secondary)

| Target | Data source | Mechanism | HW tests | Status |
|---|---|---|---|---|
| Tubi, Plex, Samsung TV Plus, Netflix, Prime Video, Disney+, YouTube and others | TMDB watch-providers (publisher); add-on `externalUrl` | `launchAppControl` app ID + payload (Couch TV / Free My TV pattern) | HW-L1 per app | DEC-22 |

## 4. Prohibited (never implement)

| Pattern | Seen in |
|---|---|
| Embed-host server lists keyed by TMDB ID | Zorvi, Watched, Streamflix `TmdbProvider` |
| Site scrapers, host extractors | Streamflix, Anilili, CloudStream extensions |
| Cloudflare clearance, captcha, proof-of-work solvers | Anilili |
| Mirror rotation, share-to-unlock | MovieBox |
| Remote-code extensions | CloudStream, Kodi, Haven QuickJS lists |
| Torrent, usenet, debrid | Stremio PD add-on, Stremio Service, Haven |
| Stremio-hosted services | WatchHub (authorized clients only), Cinemeta (terms unknown) |
| Undocumented or private APIs | JustWatch GraphQL, MovieBox BFF |

## 5. Readiness by hardware test

● = blocking; ○ = relevant.

| Test | Lane A HLS | Lane A MP4/MOV | Xtream | M3U | Jellyfin | User add-ons | Handoff |
|---|---|---|---|---|---|---|---|
| H1 media origin control | ● | ● | ● | ● | ● | ● | — |
| H2 runtime CSP narrowing | — | — | ● | ● | ● | ● | — |
| H4 / H5 LAN HTTP / HTTPS | — | — | ○ | ○ | ● | ○ | — |
| H6 / H7 release, hung prepare | ● | ● | ● | ● | ● | ● | — |
| H8 / H9 credential store | — | — | ● | ○ | ● | ○ | — |
| H10 Xtream forms, TS | — | — | ● | ○ | — | — | — |
| H11 tracks | ● | ● | ○ | ○ | ● | ○ | — |
| HW-F1 MOV/MKV profile | — | ● | — | — | ○ | ○ | — |
| HW-F2 redirect to mirror | — | ● | — | — | — | ○ | — |
| HW-L1 app launch | — | — | — | — | — | — | ● |
