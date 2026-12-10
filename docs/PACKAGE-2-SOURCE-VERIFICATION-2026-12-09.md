# Package 2: source verification and TMDB terms (2026-12-09, updated 2026-12-10)

Checked from the PC only. Playback on the Samsung TV is recorded separately. Rights notes are research, not legal advice.

## 1. Result per title

| Title | Result | Why |
|---|---|---|
| Elephants Dream | **Approved** (your group A condition is met) | Licence, credit, soundtrack and files verified |
| Tears of Steel | **Approved** | Same |
| NASA, Apollo 11 Restored Moonwalk | **Waiting for you** | NASA states no copyright "in the United States" only; nothing about other countries |
| NASA, The Apollo 11 Mission (1999) | Metadata only | Soundtrack rights not verified |
| Sita, Phantom, Caligari, 20,000 Leagues, Night of the Living Dead (Internet Archive) | **Excluded** | Files redirect to changing servers outside the approved list |
| Big Buck Bunny | Excluded | Blender offers zip files only |
| Sintel | Excluded for now | Server ignores byte ranges for that file, so no seeking |

## 2. Files

All answered `206` to a byte-range request, with no redirect (rechecked 2026-12-09).

### elephants-dream
- Files: `https://download.blender.org/ED/elephantsdream-{1024,720,480}-h264-st-aac.mov`. H.264 Main + AAC stereo, 658 s.
- Sizes: 1024×576 (326.6 MB), 720×405 (152.5 MB), 480×270 (103.6 MB). Labels in the app: 576p, 360p, none.
- Licence: CC-BY 2.5. Source: https://www.elephantsdream.org/ and the Blender licence post quoted at https://commons.wikimedia.org/wiki/Template:Elephants_Dream.
- Credit (the rights holders' wording): "(c) copyright 2006, Blender Foundation / Netherlands Media Art Institute / www.elephantsdream.org". Whole-film playback keeps the end credits.
- Soundtrack: part of the film, so CC-BY 2.5. The separate soundtrack downloads are CC-BY-NC-ND; LORI does not use them.
- Territory: the licence is worldwide.

### tears-of-steel
- File: `https://download.blender.org/demo/movies/ToS/tears_of_steel_720p.mov`. H.264 Main 1280×534 + **MP3** audio, 734 s, 372 MB. One source only.
- Subtitles: `https://download.blender.org/demo/movies/ToS/subtitles/TOS-en.srt` (4.8 KB).
- Licence: CC-BY 3.0, credit "(CC) Blender Foundation | mango.blender.org". The official page (https://mango.blender.org/sharing/) refuses automated reading; the licence was confirmed through Wikipedia and Wikimedia Commons.
- Soundtrack: CC-BY-ND 3.0, credit "(C) Joram Letwory - www.tearsofsteel.org" (https://download.blender.org/demo/movies/ToS/copyright.txt). LORI plays it unmodified.
- Territory: both licences are worldwide.

### apollo-11-restored-moonwalk
- Files: `https://images-assets.nasa.gov/video/KSC-20090716-MH-NAS01-0001-Apollo_11_Restored_Moonwalk-HM_795/…~{large,medium,orig}.mp4`. All 1280×720 H.264 + AAC, 3492 s; 2.2, 1.0 and 4.9 GB.
- Guidelines: https://www.nasa.gov/nasa-brand-center/images-and-media/ (updated 2026-10-27). Acknowledge NASA as the source; imply no endorsement; third-party material is marked by its owner's name. Non-US rights are not mentioned.
- Until you decide, the title shows as metadata and the NASA origin stays closed.

## 3. Network result
- Only `https://download.blender.org` opens (`apps/tv/net-profiles/package2.json`), fewer than the four origins you approved.
- Internet Archive: each file redirects (302) to a rotating `dn*.archive.org` server. The preflight check refuses that with `REDIRECT_ORIGIN`.
- AVPlay ignores CSP and `<access>`. The real controls are the in-app origin gate and the preflight check (entry address, final address, playlist children). What AVPlay does after it opens a file cannot be enforced.

## 4. Limits of the approved titles
- No approved title has two audio tracks, so audio switching cannot be tested with real online content.
- Elephants Dream has three separate files for fallback, but all on one server. Fallback across servers needs another origin.

## 5. TMDB terms (P2-4, your confirmation needed)

| Topic | What TMDB says | Link |
|---|---|---|
| Personal use | The API is for non-commercial use; commercial use needs a written agreement | https://www.themoviedb.org/api-terms-of-use |
| Website terms | "personal, non-commercial use" (§3.A) | https://www.themoviedb.org/terms-of-use |
| Metadata and posters | Allowed with attribution; no derivative works; TMDB must not serve as a general image host | https://www.themoviedb.org/api-terms-of-use |
| Caching | No longer than **6 months** (§1.C); delete on termination | https://www.themoviedb.org/api-terms-of-use |
| Notice | "This [application] uses TMDB and the TMDB APIs but is not endorsed, certified, or otherwise approved by TMDB." | https://www.themoviedb.org/api-terms-of-use |
| Logo | An approved logo, less prominent than LORI's own | https://www.themoviedb.org/about/logos-attribution |
| FAQ | Free for non-commercial use with attribution | https://developer.themoviedb.org/docs/faq |

Not found: rules on packaging posters inside an app, and rules for the JustWatch-based provider data.

**Current state:** the offline Dev build on the TV (ec92d40) already contains TMDB metadata and posters. The networked build contains none, and the packager refuses to add them until you confirm.
