# B6a: Jellyfin client for ordinary libraries, 2026-12-26

Status: **done on the PC with a simulated server. Not proven with a real Jellyfin server and not proven on the TV.** Those are B6b and B6c. Package 3B, after the [gap analysis](PRODUCT-GAP-ANALYSIS-2026-12-26.md) `c6b1a2a`. STAB-5d6e59c, frozen B4, Production and the app identity are untouched; nothing was signed or installed.

## What works now

| Area | Behaviour |
|---|---|
| How a file plays | At Play time LORI asks the server (`POST /Items/{id}/PlaybackInfo`) and gets the original file or an HLS stream the server repackages or converts |
| Formats declared | Original file: MP4, M4V, MOV with H.264 (8-bit, up to level 5.0) and AAC up to 6 channels. Server stream: HLS with H.264 and AAC. These have a recorded result on this TV |
| Formats not declared | MKV as a file, HEVC, AV1, VP9, 10-bit, AC-3, E-AC-3, DTS. The server converts them if the account may; otherwise the title is shown as unavailable with the reason |
| Account rights | Read from the server (`/Users/Me`). If they cannot be read, only original files are offered |
| Automatic choice | Unchanged Model A Hybrid. The original file is tried first, then the server's version of the same file, then other sources. At most 3 attempts in 45 seconds |
| Audio | Every track of a converted file is listed. Choosing another one asks for a new stream and continues from the same place |
| Subtitles | SRT and WebVTT files, the owner's languages first, forced ones last. Picture subtitles (PGS, VobSub) are not offered |
| Sign-out and removal | The login is deleted from the TV first, then the session is ended on the server (5-second limit). If the server does not confirm a sign-out, the screen says so; removing a source does not report it |
| Recovery | A refused login disconnects the source and asks for a new sign-in. Sources connect 3 at a time, and again when the network returns. A silent server costs at most 10 seconds |
| Clean-up | Leaving a converted film, or changing its audio, ends the conversion on the server |

Jellyfin stays optional: without it the app behaves as before.

## Safety rules for server answers

An address is used only if it is on the same server, for the same item and file, and carries only this session's login. Anything else is refused, and a bad subtitle address is dropped without stopping the film. Redirects are refused for API calls. The login does not appear in stored data, result codes or errors. Media addresses contain it, because Jellyfin needs it there, so they are never stored or logged.

One shared limit changed: a playlist made by the owner's server may be up to 4 MB instead of 512 KB, because Jellyfin repeats a long address for each segment. The segment limit (5,000) and the limit for all other sources are unchanged.

## Files

| Part | Files under `apps/tv/` |
|---|---|
| New | `src/sources/jellyfin-playback.ts`, `src/player/media-capabilities.ts`, `tests/b6a-jellyfin.test.mjs`, `scripts/jellyfin-pilot.mjs` |
| Library and connector | `src/sources/jellyfin-library.ts`, `user-library.ts`, `connector.ts` |
| Shared engine | `src/resolver/resolver.ts`, `ranking.ts`, `intelligence.ts`, `src/providers/contracts.ts`, `src/net/media-preflight.ts` |
| App | `src/app/playback.ts`, `player-view.ts`, `screens.ts`, `src/locales.ts`, `src/main-dev.ts` |
| SDB | `tools/tv-regression/launch.sh`, `reconnect.sh`, new `sdb-path.sh` |

## Tests

Run in a separate copy of the working tree, so existing build outputs were not overwritten.

| Check | Result |
|---|---|
| TypeScript, and the production, Dev and Home builds | Pass |
| TV tests | 749 of 749, including 11 new B6a tests |
| Services and Samsung-h | 88 of 88 |
| Total | 837 of 837, none skipped |
| Pilot script | Smoke-tested against a small fake server only |

The first full run had 2 failures: older Jellyfin tests that count requests saw the new rights request. The tests were not changed. Reading the rights became an option that the app switches on.

**These are simulations.** They follow the Jellyfin 12.4 source code but do not prove that a real server answers this way.

## Known limits

- Playback of a stream repackaged by Jellyfin has not been tried on this TV. Converting video also needs a PC that is fast enough.
- MKV is not played directly. Seeking in MKV was never tested on the TV; B6c can settle it.
- The TV app needs a server address without a path (`https://name`, not `https://name/jellyfin`). The pilot script accepts a path.
- The TV build must list the exact server address (OD-3).

## Home network: analysis and proposal

**Nothing was changed. This needs a decision before B6c.**

### Why a home address is refused today

| Layer | Rule |
|---|---|
| Build profile, `scripts/net-profile.mjs` | Only exact https addresses with a public DNS name; no IP addresses, `.local` or `.lan` |
| Source registry and connector | `allowPrivateHttp` is fixed to false in the app |
| Play-time gate, media check and subtitles | https and a listed address only |

The rules exist because AVPlay does not follow the web page's security policy: the app's own gate is the only control on media. Plain http would also send the login unencrypted over Wi-Fi.

### Two different paths

| | TV to Jellyfin | Manager or relay |
|---|---|---|
| Who connects | The TV, directly | A server program, on someone's request |
| Main risk | Login read on the network; app led to another device | SSRF: the program is made to reach internal services |
| Protection | Exact address in the build, owner's approval, same-server check on every answer | Manager checks every resolved address and always refuses loopback, link-local and metadata addresses. The relay does not fetch media |
| Needed for Jellyfin | Yes | **No. Those protections stay exactly as they are** |

### Options

| Option | Cost | Policy change | Points to know |
|---|---|---|---|
| **1. Public DNS name with a valid certificate that points to the PC's home address (recommended)** | Free, for example DuckDNS and Caddy with a DNS certificate check | None. It already passes the existing rules | No internet port is opened. Traffic is encrypted. The name and the private address are visible in public DNS. Some routers block such names (DNS rebinding protection) and need an exception. Whether the TV accepts it is unverified |
| 2. One exact http home address fixed in the build, confirmed on the TV | Free | **Yes, needs separate approval** | Login and video travel unencrypted at home. Loopback, metadata and every other address stay refused |
| 3. Tunnel service | Free tiers exist | None | Makes the server reachable from the internet. Not recommended |

Option 1 still needs the owner's approval for: the exact address in the build (OD-3), one Windows firewall rule limited to the home network, and signing and installing the build.

## Next: B6b with a real server

`scripts/jellyfin-pilot.mjs` uses the app's own code from the PC. It shows a Quick Connect code, reads the library, asks how a few films can be played, checks the answers, signs out and confirms that the old login is refused. It writes nothing to disk and prints no login.

| Way | Needs | Proves |
|---|---|---|
| **A. Jellyfin's public demo server**, `https://demo.jellyfin.org/stable` (12.4.0, Quick Connect on, checked 2026-12-26) | Nothing to install. The owner signs in there and approves the code | Real answers for sign-in, library, negotiation and sign-out. Its content and limits are not ours |
| **B. Own server on the PC with open films** | Approval for the download (OD-5, about 751 MB for the image). `localhost` only, so no firewall change | All pilot checks in section 5 of the gap analysis |

Neither proves playback on the TV; that is B6c.
