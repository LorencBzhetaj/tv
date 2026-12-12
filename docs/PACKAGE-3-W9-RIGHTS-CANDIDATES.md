# Package 3, W9: more authorized films, verified 2026-12-12

**Approval list for the owner.**
- Six Blender shorts are verified.
- They are in the seed as `pending-review`. Builds publish them as metadata only (no stream address, shown as "Not available") until the owner approves each one.
- **They need no new origin:** every file is on `https://video.blender.org`, which is already approved.
- ESO and Internet Archive are **not** proposed.

## Method

The method is the one used for package 2 (`PACKAGE-2-SOURCE-VERIFICATION-2026-12-09.md` §6). It reuses Competitive-03 records S1, S10 and S17.

| Check | How |
|---|---|
| **Licence** | Read on each film's end-credit card, from frames taken out of the file itself. The server's licence field ("Attribution" / "Unknown") was not relied on |
| **Files** | From the server's API |
| **Server behaviour, checked from Albania** | Each file answers a byte range with 206, with no redirect and `video/mp4` |
| **Codec** | ffprobe |
| **IMDb/TMDB ids** | Wikidata, recorded only to match sources and add-ons |

## Verified films

| Seed id | Film | Licence (end card) | Credit line to show | Files (video.blender.org) | Notes |
|---|---|---|---|---|---|
| `cosmos-laundromat` | Cosmos Laundromat: First Cycle (2015), 12:10 | "licensed as creative commons attribution 4.0" | Blender Institute, www.cosmoslaundromat.org | 1920x804 and 1718x720, H.264 High L3.1 | Makers give the audience as 13+; children's profiles hide unrated titles anyway. IMDb tt4957236, TMDB 358332 |
| `spring` | Spring (2019), 7:44 | "Licensed as Creative Commons Attribution 4.0" | Blender Animation Studio, cloud.blender.org/spring | 1920x804, 1718x720, L3.1 | No ids recorded: the one Wikidata search made found none |
| `charge` | Charge (2022), 4:23 | "Licensed as Creative Commons Attribution 4.0, © Blender Foundation" | © Blender Foundation, studio.blender.org/charge | 2580x1080 and 1720x720, L3.1 | The wide 1080 file has an unusual width: a TV check is needed; 720p is the fallback |
| `wing-it` | WING IT! (2023), 3:58 | "Licensed as Creative Commons Attribution 4.0, © Blender Foundation" | © Blender Foundation, studio.blender.org/wing-it | 1920x1080 **L5.0**, 854x480 L3.0 | Level 5.0 needs a TV check; 480p is the fallback. IMDb tt29100749 |
| `glass-half` | Glass Half (2015), 3:13 | "Licensed as Creative Commons Attribution 4.0" | Blender Institute, cloud.blender.org | 1920x1080, 1280x720, L3.1 | — |
| `caminandes-llamigos` | Caminandes 3: Llamigos (2016), 2:30 | "Creative Commons Attribution 4.0" | Blender Institute, caminandes.com ("Caminandes" is a trademark: name only, no logo use) | 1920x1080, 1280x720, L3.1 | IMDb tt7993892, TMDB 406956 |

- **Territory:** every file answered from Albania, with no login and no geo-block. CC BY 4.0 has no territorial limit.
- **Music:** no end card names a separate licence for the music, the same as the package 2 films. Spring and Caminandes credit Torin Borrowdale for the music, inside the film's credits.
- **Subtitles:** the server has none for these six.
- **Excluded:** HERO. Its only file is 536 lines high; it is a showcase rather than a film.

## Not proposed

| Candidate | Why not |
|---|---|
| **ESO** (`cdn.eso.org`) | Of the 10 checked videos, 9 credit third-party music: Envato stock music, or Stellardrone tracks. The tenth (cs0032a) names no music. ESO's CC BY 4.0 covers ESO material, so the music is not cleared. **No ESO origin is proposed.** |
| **Internet Archive** (`*.archive.org`) | Needs a wildcard origin, which the network profile rejects by design, or a list of rotating hosts that would go stale. A check by hand for each film in Albania is still open |
| **Wikimedia Commons** | WebM/VP9 needs a TV test first |
| **ESA/Hubble** | Music is excluded from its licence; a check per film is needed |

## Also recorded in this step: matching ids for package 2 films

The approved seed gains metadata only:
- `imdbRef`: Elephants Dream, Big Buck Bunny, Sintel, Sprite Fright;
- `tmdbRef`: those four and Tears of Steel.

**Source:** Wikidata.

**Not set:**
- The IMDb id of Tears of Steel: Wikidata lists two.
- Any id for Apollo 11.

Published ids and WorkKeys do not change, so progress on the TV is kept. The ids let the owner's add-ons and sources join these films (`PACKAGE-3-ADDON-PRIVACY.md` lists what that discloses).

## Owner decision

**Approve each film.** Approval flips its `rights.status` to `approved` in the reviewed seed; nothing else changes.
