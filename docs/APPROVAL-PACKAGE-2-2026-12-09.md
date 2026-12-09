# Approval package 2 — networked LORI TV Dev and the first real titles (2026-12-09)

This page approves nothing. It is the second of the five grouped approvals in `docs/ONLINE-CONTENT-SEQUENCE-2026-12-09.md`.

It builds on the completed DEC-24 lab results (`experiments/shaka/evidence/2026-12-09-dec24/RESULTS.md`):
- **no security blocker**: no request left the approved origin; the cross-origin child was refused (N4), a guard bypass was blocked by the CSP (N6), and revocation works (N9);
- recovery after a network loss works (N8b);
- the Tizen runtime did not apply CORS to the `<access>` origin (N2);
- Shaka played real HTTPS HLS but retained +22 MB over 30 min (N7), so Shaka stays out of this package;
- native AVPlay is not bound by CSP or `<access>` (S1 H1), so the in-app gate and preflight are its controls.

## What you approve (one reply)

| # | Decision | My recommendation |
|---|---|---|
| P2-1 | **Networked LORI TV Dev build** (`LoriDv0001.LORITVDev`): `build-dev-stage.mjs --net-profile` with the exact origin list below. This adds the `internet` privilege, one `<access>` per origin, and those origins in CSP `connect-src`/`media-src` and the in-app media gate. Production stays network-locked | **Yes** |
| P2-2 | **Engine:** AVPlay stays the engine for every source. Shaka is not bundled in this build | **Yes**, AVPlay only. Shaka works over HTTPS on this TV (N1), but N7 showed +22 MB heap retention over 234 cycles, and startup was bound by the origin's 1.3 MB TS segments. Explaining the retention and bundling Shaka is package 5 |
| P2-3 | **DEC-29 rights: first titles** (table below). Each one becomes playable only after you approve it here | Approve group A; group B only if you accept the territory note |
| P2-4 | **DEC-09 TMDB terms:** you confirm that LORI's personal, non-commercial use is within TMDB's API terms, with the attribution already shown. Posters are packaged; the TV never contacts TMDB | Read the terms and confirm, or say no and LORI uses its own placeholders |
| P2-5 | **One sign and install** of that Dev build on the TV, then the P2 checklist on real content and a 2 h networked soak | **Yes** |

## P2-1: exact origin list (`apps/tv/net-profiles/package2-proposal.example.json`)

| Origin | Use | Why | Evidence |
|---|---|---|---|
| `https://hls-test.onlinemenu.al` | media | Your test HLS: regression and fallback tests | S1 H1-A (AVPlay); DEC-24 N1 (Shaka) |
| `https://archive.org` | media | Internet Archive titles in group A/B | S1 F2-1: AVPlay follows the 302 to `dn*.archive.org` |
| `https://images-assets.nasa.gov` | media | NASA videos | S1 F2-2 |
| `https://download.blender.org` | media | Blender open movies | S1 F1 |

**Security limits recorded, not hidden:**
- AVPlay ignores CSP and `<access>` (S1 H1-B/H1-R), so for AVPlay the in-app gate is the control. It is checked at play time, with media preflight on the entry URL and on the HLS children.
- The Internet Archive mirror (`dn*.archive.org`) is reached by AVPlay's own redirect. It is not in the CSP, because wildcards are refused, and the app cannot inspect it.
- A source is refused before any request if its origin is not on this list.

## P2-3: first titles (rights candidates; you decide)

Rights notes are my research, **not legal advice**. "US PD" titles are public domain in the US through a missing notice or no renewal. The EU uses the life-of-authors-plus-70-years rule, so a US PD title can still be protected where the TV is.

**Group A: recommended (open licence, or every author of the film died before 1955)**

| Title | Source | File (H.264 MP4) | Rights basis |
|---|---|---|---|
| Big Buck Bunny, Sintel, Tears of Steel, Elephants Dream | Blender (`download.blender.org`) | MP4/MOV (S1 F1) | CC-BY; attribution shown on Details |
| Sita Sings the Blues (2008) | Internet Archive `Sita_Sings_the_Blues` | 1080p, 508 MB | CC0, from the author |
| The Phantom of the Opera (1925) | IA `ThePhantomoftheOpera` | 512 kb, 464 MB | US PD; director (d. 1943), lead (d. 1930) and novelist (d. 1927) all died before 1955 |
| The Cabinet of Dr. Caligari (1919) | IA `DasKabinettdesDoktorCaligariTheCabinetofDrCaligari` | 512 kb, 222 MB | Director d. 1938, writers d. 1944 and 1954: EU term over in 2025 |
| 20,000 Leagues Under the Sea (1916) | IA `20000LeaguesUndertheSea` | 512 kb, 430 MB | Director d. 1944 |
| NASA documentaries (5–10 clips I list after approval) | NASA library | MP4 | US government works; NASA media guidelines |

**Silent films:** Internet Archive copies often carry a later added music score, which has its own copyright. Before publishing, I check each file's audio and its item notes. A title with an unclear score stays pending.

**Group B: US PD only. Approve only if you accept the territory risk**

| Title | Source | Note |
|---|---|---|
| His Girl Friday (1940) | IA `his_girl_friday` (H.264, 575 MB) | US copyright not renewed; director d. 1977 |
| House on Haunted Hill (1959) | IA `house_on_haunted_hill_ipod` | US: no notice; director d. 1977 |
| Night of the Living Dead (1968) | IA (already in the seed) | US: no notice; director d. 2017 |

Every approved title is entered through the existing Manager rights gate (enabled + authorized + note), published by the existing publisher, and bundled with the test-only signature (Dev only; production refuses it, DEC-10).

## Prepared locally before you approve (no network, no install)
- **Done:** the networked stage builder (`build-dev-stage.mjs --net-profile`).
- **Next:** a networked packaging mode in `package-dev.mjs`. It is refused unless a profile is given, and it checks the WGT against that exact profile. The forbidden-content check keeps every item (keys, tokens, LAN addresses, sockets, the TMDB API host) except `fetch(`, which media preflight needs.
- **Next:** a retry policy with backoff for network errors (N8b finding). The resolver moves to the next source instead of retrying one source endlessly.
- After approval: the P2 checklist on real titles, a two-source fallback on the TV, a 2 h networked soak, and a Wi-Fi-loss check (you switch it off when I ask).

## What is not in this package
- Live TV channels (DEC-30), and your own M3U, Xtream or Jellyfin sources: **package 3**.
- The catalog host and signing key (DEC-19, DEC-10): **package 4**.
- Shaka in Dev, relay hosting, Cast, production, M8/M9: **package 5**.

## Rollback
- Reinstall the current offline Dev package (`apps/tv/Build/dev-signed/out/LORITVDev.wgt`, ec92d40).
- Profiles, progress and watchlist stay in IndexedDB on the TV.
- No TV setting changes.
