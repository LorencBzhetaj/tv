# Two-hour online soak, 2026-12-10

Build under test: `9102cfc` (the build installed at the time, **not** the corrected package). Real online files on the Samsung TV, run from 02:30:53Z to 04:31:08Z. Titles alternate; each is played for 70 s and closed.

| Measure | Result |
|---|---|
| Plays recorded | 74, plus 2 starts that failed |
| Interruptions | 4: two failed starts (1820 s, 3319 s) and two stalls (386 s, 3572 s) |
| Start time | median 2.9 s, 95th percentile 5.6 s, longest 9.2 s |
| Close time | longest 0.57 s |
| JavaScript heap | 10 MB in every row |
| App restarts | none |
| Inspector drops | 6, all reconnected without relaunching the app |

- An inspector drop was logged within about 85 s of each of the four interruptions. Two other drops had no interruption. A short network drop is therefore the likely cause, but this was not proven.
- After each interruption the next title played. In the stall at 386 s the app opened the file a second time by itself.
- The two failed starts ended with "No source could be played". The corrected package (`025dab2`) retries these; this soak does not test that change.
- Result: stable memory and no crash, but **not a clean pass**: 4 interruptions in 76 attempts.

Row format in `soak-2h/phase.jsonl`: [second, title, start ms, ms advanced, close ms, heap MB, native opens, ended].
