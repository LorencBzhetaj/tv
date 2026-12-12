# Package 2 acceptance on the TV, 2026-12-10 and 2026-12-11

**Status: COMPLETE. Every testable check passed on the final build.** One item could not be tested: switching audio tracks online. **Accepted by the owner on 2026-12-12 with these limits.** Package 3 plan: `docs/APPROVAL-PACKAGE-3-2026-12-10.md`.

Final build: `fdd4cf8`, package sha256 `2150d630…e4b2`, signed and installed once with the owner's approval. TV: UE50M70HAUXXH. Three approved origins: `download.blender.org`, `video.blender.org`, `images-assets.nasa.gov`. All films are real online files unless a row says otherwise. Raw output: `experiments/p2/evidence/2026-12-10-package2/` (`final-*` for this build, `accept-run*` for the build before it, `025dab2`).

## Results on the final build

| Check | Result |
|---|---|
| Automatic, 720p, 1080p on Tears of Steel, Sprite Fright, Sintel, Big Buck Bunny | PASS 16/16; the frame size reported by the TV matches the setting |
| The same again after an app restart, all files played before | PASS 16/16 |
| 720p chosen, 720p file missing (Big Buck Bunny) | PASS: 480p plays, 1080p is never opened |
| 720p chosen, nothing left inside the limit (Sprite Fright) | PASS: "No source could be played", 1080p is never opened |
| 1080p chosen, 1080p file missing (Sintel) | PASS: 720p plays, and stays chosen on the next start |
| Return to 1080p more than an hour after that failure | PASS: 1080p and Automatic play 1080p again, 720p stays 720p |
| Fallback to another server; one server down (SIMULATED) | PASS |
| Cancel, resume, finish and watch again, four subtitle languages and Off | PASS |
| Physical Wi-Fi loss and recovery | PASS, below |
| Every film at normal speed for 20 s, with a seek | PASS 6/6, rate 1.00 for every film |
| Pause and seek buttons; NASA film on its own; TMDB notice, logo and 106 of 106 posters | PASS |
| Two-hour soak | PASS: 76 plays, no failed start, no failed play, memory flat at 10 MB |

Missing files were made by changing the address to one that does not exist on the same real server, so AVPlay received a real 404.

Soak details, including one 18 s start and five plays that reached the end of the film: `SOAK-2H-FINAL.md` in the evidence folder.

## Wi-Fi loss (the owner disconnected the TV, 2026-12-11)

| Time | What happened |
|---|---|
| 0 s | Network lost. The film kept playing from its buffer |
| 10 s | Playback stopped, "Reconnecting…", one attempt |
| 26 s | "The network is unavailable. Playback will retry when it is back." No further attempts while offline |
| 69.5 s | Network back |
| 74.5 s | Playing again by itself, 10 s before the point where it stopped |

Three opens in total: the original, one while offline, one after the return.

## Defects found and fixed during acceptance

1. **The quality setting had no effect after the first play** (`025dab2` on the TV). Past success ranked above the setting. Fixed in `c6e6c9a`. This narrows AC-RES-4: past success now decides only between files of equal quality.
2. **Fallback could go above the limit** when every file inside it failed. Found by reading the code before signing, fixed in `fdd4cf8`. A title with no file inside the limit still plays, from its lowest file.

## Void runs, kept as evidence

- `final-run2-limit-early-back.txt`: the test pressed Back before playback was verified, so the app had not yet recorded the fallback as good.
- `final-run3-*-VOID-overlap.txt`: the inspector dropped, and an unfinished test ran at the same time as the next one.

## Limits of this acceptance

- Switching audio tracks online is NOT TESTED: no approved film has two audio tracks.
- The first soak (`SOAK-2H.md`) ran on build `9102cfc`: stable memory, 4 interruptions in 76 attempts.
- DEC-24, the production gate, stays BLOCKED. Nothing was pushed or deployed.
