# Package 2 acceptance on the TV, 2026-12-10

Build on the TV: `025dab2`, package sha256 `a9d3084f…8b16`, installed once on 2026-12-10 (owner approved). All films are real online files unless a row says otherwise. Raw output: `experiments/p2/evidence/2026-12-10-package2/accept-run1.txt` to `accept-run5.txt`.

| Check | Result |
|---|---|
| Start, 5 s of playback, stop | PASS, 4.0 s start |
| Forward, back, pause, continue | PASS |
| Resume and Continue Watching | PASS |
| Cancel at 0, 100, 400, 900, 1500 and 3000 ms | PASS (100 ms failed on the previous build) |
| Fallback to another server after a missing file | PASS, `download.blender.org` to `video.blender.org` in 8.2 s. The first address was changed to a missing file on the real server |
| One server down | PASS for both two-server films. SIMULATED: the app's own check for that server was refused; the film then really played from the other one |
| All six films: normal speed for 20 s and one seek | PASS, starts 1.7 to 7.4 s |
| 1080p playback | PASS: Big Buck Bunny 1920x1080, Sintel 1920x818. Tears of Steel and Sprite Fright in 1080p: not opened yet, see the next row |
| **Quality setting** | **FAIL**: after a film has played once, 720p, 1080p and Automatic all open the same file |
| Subtitles en, de, it, es and Off, two films | PASS |
| NASA film | PASS, 1280x720, 10.8 Mbit/s |
| TMDB notice, logo, posters | PASS, 106 of 106 posters loaded. The first run failed because the test looked at Home, which shows no TMDB titles |
| Finish and watch again | PASS |
| Two-hour soak (previous build) | Memory stable, 4 interruptions in 76 attempts: see `SOAK-2H.md` in the evidence folder |
| Wi-Fi loss | PENDING |
| Switching audio tracks online | NOT TESTED: no approved film has two audio tracks |

## The quality defect

- Cause: ranking put "played here before" ahead of both the setting and the file's quality.
- Fix (`c6e6c9a`, **not installed**): the setting comes first. A better file inside it that has not failed in the last day is tried once; if it fails, the film goes back to the file that works.
- Host evidence only: the four films with both qualities, through the app's engine and stores. The same test fails on the installed ranking.
- This narrows AC-RES-4: past success now decides only between files of equal quality.
- Still needed on the TV: one more signing and installation, then `quality` and `qualityProven` again.
