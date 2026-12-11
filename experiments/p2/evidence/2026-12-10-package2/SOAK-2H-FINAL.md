# Two-hour online soak on the final build, 2026-12-11

Build under test: `fdd4cf8`. Real online files on the Samsung TV, 00:00:54Z to 02:02:44Z. Elephants Dream, Tears of Steel, Big Buck Bunny and Sprite Fright in turn, quality Automatic, 19 plays each.

| Measure | Final build | First soak (`9102cfc`) |
|---|---|---|
| Plays attempted | 76 | 76 |
| Failed starts | 0 | 2 |
| Stalls that failed the check | 0 | 2 |
| Start time, median / 95th percentile / longest | 2.7 s / 4.6 s / 18.1 s | 2.9 s / 5.6 s / 9.2 s |
| Longest close | 0.45 s | 0.57 s |
| JavaScript heap | 10 MB in every row | 10 MB in every row |
| File opens per play | 1 in every row | 2 in one row |
| App restarts | none | none |
| Inspector drops | 4 | 6 |

The two runs used different title lists, so the table is not a like-for-like comparison of the builds.

- **Five plays closed by themselves because the film ended** (1547, 4261, 4847, 4915, 6905 s; last field 1). Plays resume where the previous one stopped, so a film reaches its end after several turns. The TV's saved records confirm the last one of each title: Elephants Dream completed at 01:57:05Z with position equal to duration (654361 ms), Big Buck Bunny at 01:22:45Z, Sprite Fright at 01:23:56Z. The records of the two earlier Elephants Dream endings were overwritten; their spacing (seven plays of about 95 s in a 654 s film) fits.
- **Two slow moments, both recovered without a second open:** one play advanced 62 s in 70 s (775 s), and one start took 18.1 s (4734 s). Inspector drops were logged close to both, so a short network problem is likely but not proven. The browser reported no offline event.
- No source failure was recorded by the app during the run.
- Result: **PASS**.

Row format in `soak-2h-final/phase.jsonl`: [second, title, start ms, ms advanced, close ms, heap MB, native opens, ended].
