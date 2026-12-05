# LORI TV Dev with bundled TMDB catalog on the Samsung TV — 2026-12-04

Approved by the user 2026-12-04: sign and install LORI TV Dev with the TMDB catalog, and update LORI Home. Production app untouched.

## Packages
Both were signed with LORI_TV_Development via the official Tizen CLI.

| Package | Id | sha256 | Entries | Check |
|---|---|---|---|---|
| LORITVDev.wgt | `LoriDv0001.LORITVDev` | `9a0027a6b0bd6b6a6807d556dfea6e483b8f05c38ebe03ee6a99ca92e2c56190` | 218 (216 stage files + 2 signatures) | no problems |
| LORIHome.wgt | `LoriHm0001.LORIHome` | `b569a7546aec4e88c54a2585ac23e3b8a6d8601c684c3321d885353ff8b9b839` | 7 | no problems (includes the developer-app filter) |

LORI TV Dev check: files byte-identical to the verified stage, both signatures cover all files, identity separate, the 5 approved dev privileges, no internet, no `<access>`, `connect-src 'none'`.

Both installs reported "install completed". The device address is not recorded.

## Results (inspector/CDP on the TV; keys dispatched as keydown)

| Check | Result |
|---|---|
| Startup | Boot `ready`. DOMContentLoaded 614 ms. JS heap 10 MB used (limit 347 MB), unchanged after browsing all screens (10 MB). Wall time from kill and debug launch to ready ~6 s, including a 2 s scripted wait and the debugger attach. |
| Artwork | Movies: 106 of 106 package-local posters loaded (342×513), 0 broken. Screen rendered in 519 ms. Series details: poster 342 wide, backdrop 780 wide. Screenshots: `movies.png`, `details-series.png`, `kids-series.png`. |
| Rails | Movies and Series each show Trending this week, Popular, Top rated, All titles, with the "Information from TMDB…" note. |
| Details | Breaking Bad: year, certification, genres, rating, overview, cast with characters, "Information only" note, Watchlist and Trailer buttons, Seasons 1–5. Season 2 switches the list (Pilot → Seven Thirty-Seven). |
| Episodes | Down moves season → episode 1 → 2 → 3, and the main area scrolls (51 → 288 → 523 → 793 px). |
| Focus restoration | Back from details returns focus to the originating card (`disc-popular-series-1`). |
| Search | "dune" → Dune: Part Three. "bryan cranston" (cast) → Breaking Bad. |
| Kids filtering | Temporary kids profile: Movies 1 title (12 Angry Men, certified U), Series 3 (Avatar: The Last Airbender, Nine to Six, Wizards Beyond Waverly Place). The adult profile has 50 movies and 57 series. The temporary profile was removed afterwards; only the default profile remains. |
| Trailer handoff | Dune: Part Three → Trailer → the appControl view deep link was accepted ("Opening the trailer in YouTube…"), and LORI went to the background. **Whether YouTube started that trailer needs the user's eyes.** |

## Defect found and fixed in source (needs a new package to reach the TV)
Long card titles were not clipped and overlapped the next card (visible in `movies.png`). `.card-title` now has `display:block; min-width:0; max-width:100%`. In the PC preview, 0 titles overflow their card and 49 long titles now end in "…".

## Re-sign with the title fix — 2026-12-05 (user-approved)
- Built from the clean tree at `02565e4`: TMDB catalog, title fix, and the Remote/Manager merges. The relay client is not in the bundle (no relay origin set), and `connect-src 'none'` is unchanged.
- `LORITVDev.wgt` sha256 `86fa5eee90885fd6c91130ea851c72586974616577df3b546596eb80ef7a8444`, 218 entries. Package check: no problems. Install completed.
- On the TV (Movies), 110 card titles:
  - 0 extend past their card;
  - 49 long titles end in "…";
  - 106 of 106 posters loaded;
  - JS heap 10 MB.
- Screenshot: `movies-after-fix.png`.
