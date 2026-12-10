# Approval package 3: more films, your own sources, live TV (draft, 2026-12-10)

**Nothing here is active.** The app on the TV can reach only the origins of package 2. The draft is final once the package 2 tests on the TV are complete.

## Decisions

| # | Decision | Recommendation |
|---|---|---|
| P3-1 | Open `https://video.blender.org` (Blender's own video server) | **Approved 2026-12-10,** moved into package 2 |
| P3-2 | Which of your own sources to connect: M3U, Xtream or Jellyfin | **Tell me which you have.** Each opens only the servers it needs |
| P3-3 | Plain HTTP on the home network, only if your source has no HTTPS | **Only if needed**: the login would travel unencrypted at home |
| P3-4 | Live TV from broadcasters' public streams | **No**, see below. Use your own provider or the official apps |
| P3-5 | One more signing and installation of LORI TV Dev | **Yes**, after P3-1 or P3-2 |

## P3-1: Blender's video server

Checked from the PC on 2026-12-10. Every file listed answers byte ranges and has no redirect. **Not played on the TV yet.**

| Film | Best file | What it gives LORI |
|---|---|---|
| Elephants Dream | 1280x720 | Second server: real fallback if the first is down |
| Tears of Steel | 1920x800 | Second server, and 1080p |
| Big Buck Bunny | 1920x1080, 60 fps, 5.1 sound | New film |
| Sintel | 1920x818 | New film |

- The server's licence field says "Unknown" for most films. The licence must be recorded per film from the project's own page before it is approved.
- The 1080p files declare H.264 level 3.1, which is too low for their size. They need a TV test; 720p is the fallback.
- Both servers belong to Blender, so this protects against a failed server, not against Blender going offline.

## P3-2: your own sources

| Source | What you enter | Built so far |
|---|---|---|
| M3U | Playlist address | Parser, storage and screen |
| Xtream | Server, user name, password | Storage, screen, and loading of channels, films and series |
| Jellyfin | Server address, then approve a code in Jellyfin | Sign-in and library |

- **Tested only against fake servers on the PC.** None has been tested with a real provider.
- Still to build: the connection to the app, the Jellyfin screen, and a question before each new server is allowed.
- Enter addresses and passwords yourself on the TV or with LORI Remote. Do not send them in chat.
- LORI does not check whether your provider has the rights to its channels.

## P3-4: live TV

None of the terms I could read allow a third-party app to play the public stream:

| Broadcaster | Finding |
|---|---|
| Euronews | Use in any "other website or computer environment" needs permission: https://www.euronews.com/terms-and-conditions |
| Al Jazeera | Showing the service inside another app is not allowed: https://www.aljazeera.com/terms-and-conditions |
| RTSH, Red Bull TV, NASA+ | No statement about other apps found |
| DW, France 24 | Terms could not be read |

**This corrects the earlier plan,** which named Euronews as a candidate. An open stream is not permission. Two routes remain: your own M3U or Xtream provider inside LORI, or a button that opens the broadcaster's official app. Written permission from RTSH is possible; I can draft the letter.

## Sports

Fixtures need a licensed data source; matches play in the official app or through your own provider's channel. No authorized free source of live matches was found.

Research: `C:\Users\Krris\lori-research\competitive-03\` (read `00-EXECUTIVE-SUMMARY.md` first).
