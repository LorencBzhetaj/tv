# Package 2: source verification and TMDB terms (2026-12-09, updated 2026-12-10)

Checked from the PC only. Playback on the Samsung TV is recorded separately. Rights notes are research, not legal advice.

## 1. Result per title

| Title | Result | Why |
|---|---|---|
| Elephants Dream | **Approved** (your group A condition is met) | Licence, credit, soundtrack and files verified |
| Tears of Steel | **Approved** | Same |
| NASA, Apollo 11 Restored Moonwalk | **Approved 2026-12-10** for personal viewing in Albania | Your decision; rights checked below |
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
- **Personal viewing in Albania (checked 2026-12-10): allowed as LORI uses it.**
  - The US may claim copyright abroad in its works (https://www.usa.gov/government-copyright), and both countries are in the Berne Convention (https://www.copyright.gov/circs/circ38a.pdf), so the film is treated as protected in Albania, not as free of rights.
  - Albanian Law 35/2016 reserves communication **to the public** (Art. 29). It exempts temporary copies that are part of a technical process for a lawful use, without economic gain (Art. 71). Text: https://www.wipo.int/wipolex/en/legislation/details/21610 (2016 English version; the articles amended in 2022 do not include 29 or 71).
  - NASA is the named creator and publishes the film itself, without a country limit on the files. LORI plays NASA's own file at home and does not copy, host or show it publicly.
  - No third-party notice in the item's metadata or in nine sampled frames. The title card shows NASA logos; LORI does not reuse them.
  - **Not covered:** public showing, redistribution, or commercial use.

## 3. Network result
- `https://download.blender.org`, `https://video.blender.org` and `https://images-assets.nasa.gov` open (`apps/tv/net-profiles/package2.json`).
- Internet Archive: each file redirects (302) to a rotating `dn*.archive.org` server. The preflight check refuses that with `REDIRECT_ORIGIN`.
- AVPlay ignores CSP and `<access>`. The real controls are the in-app origin gate and the preflight check (entry address, final address, playlist children). What AVPlay does after it opens a file cannot be enforced.

## 4. Limits of the approved titles
- No approved title has two audio tracks, so audio switching cannot be tested with real online content.
- Elephants Dream and Tears of Steel are on two servers, so fallback works across servers. Both servers belong to Blender.

## 5. TMDB terms (P2-4, confirmed 2026-12-10: personal, non-commercial use)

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

**How LORI complies:** Settings shows the exact notice and the official long logo, smaller than LORI's own name. Packaged data older than 180 days is refused, so it disappears before the 6-month limit (the package itself must then be rebuilt). Posters are packaged; the TV never contacts TMDB.

## 6. video.blender.org (approved 2026-12-10)

You approved this origin for verified open films. Checked from the PC on 2026-12-10; the TV result is recorded with the package 2 acceptance.

| Film | Licence | Where it is stated |
|---|---|---|
| Big Buck Bunny (60 fps version) | CC BY 3.0, both versions | End credits, about 10:20 |
| Sintel | CC BY 3.0 | Last credit screen |
| Sprite Fright | CC BY 4.0 | Last credit screen |
| Tears of Steel | CC BY 3.0; soundtrack CC BY-ND 3.0 | Description on the server, and section 3 |
| Elephants Dream | CC BY 2.5 | Section 2 |

- No credit screen names a separate licence for the music. The Blender project pages refused automated reading, so they were not used as evidence.
- Every file answers byte ranges without a redirect. The 1080p files of Tears of Steel, Sintel and Big Buck Bunny declare H.264 level 3.1, too low for their size, so the TV decides.
- Subtitles: English, German, Italian and Spanish for Tears of Steel and Sprite Fright. No Albanian file was found.
- The server sometimes drops a connection (2 of about 30 requests). LORI tries another server or retries.
- Sprite Fright is rated PG-13 by its makers. Children's profiles do not show titles without a known rating.
