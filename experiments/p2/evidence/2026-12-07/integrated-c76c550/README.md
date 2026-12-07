# LORI TV Dev @ c76c550 on the Samsung UE50M70HAUXXH — 2026-12-07

**Approval:** the owner's phase instruction of 2026-12-07 ("build, sign and install the updated Dev package and verify them on the TV"), then "Done, install now".

## Package (checked before install)
- Built from `c76c550` with `package-dev.mjs --signer cli --tmdb` after the full suite passed (469 TV + 12 + 10 + 25 + 18, 0 failed, 0 skipped) and tsc exited 0.
- WGT sha256 `31756dca1055ad4bcc0b0e5a3ce9b53b91c3edd756b6aa824ecf12209d2977bd`.
- Signatures: `author-signature.xml` has 216 refs, `signature1.xml` 217; 0 SHA-512 digest mismatches; no unsigned file.
- `config.xml` is byte-identical to the installed 88fbf87:
  - identity `LoriDv0001.LORITVDev`;
  - five privileges (filesystem.read, tv.inputdevice, application.launch, application.info, keymanager);
  - no internet, no `<access>`;
  - CSP `connect-src 'none'`.
- Content check clean: no JWT, private key, Bearer, TMDB host, LAN address, relay path, socket, WebRTC, XHR, fetch or beacon.
- Production identity untouched.

**Install:** the TV and this PC both received new DHCP addresses. The owner set the TV's Developer Mode host IP to the PC's new address and gave the TV's new address. The same package was installed with the official CLI, with no rebuild. Addresses are not recorded here; the harness reads them from `LORI_TV`.

## Results (`runs/`)

### Fixes from 2026-12-06, now verified on the TV
| Fix | Run | Result |
|---|---|---|
| ±10 s disabled until playback is verified | `seekReady` | Disabled at start (AVPlay `IDLE`); enabled after 4.3 s with AVPlay `PLAYING`; a seek then moves 3.4 s → 15.4 s; close 231 ms. **PASS** |
| Series title on the primary / Continue Watching action | `seriesProgress` (fromRail) | Player title "LORI Test Series [Test] · S1 E2" (88fbf87 showed no tag); resumes at 44.9 s for a saved 53.2 s (10 s back). **PASS** |
| Resume label without "· 00:00" | `series` | After a 3 s replay of E3 the primary reads "Continue S1 E3" (no "· 00:00"). **PASS** |

### Regression
| Area | Result |
|---|---|
| Boot | Ready, AVPlay present, `<object>` surface, heap 11 MB |
| Series | 3 episodes start in 453–755 ms, titles "· S1 E1/E2/E3", Back to Details, AVPlay `NONE` after each; Watched/Continue rows; Continue Watching card first; persistence after relaunch |
| Movie | Audio eng→sqi, subtitle cue "LORI subtitle test two", pause holds |
| Back and resume | Back release 212 ms (focus `details-primary`); resume start 460 ms; Back during prepare at 0/150/300/450/600 ms always closes, AVPlay `NONE` |
| cancel30 | 30/30 cancellations, every one ends in `NONE` |
| cycles=30 | 30/30; start p50 848 / p95 885 / max 934 ms; close p50 167 / p95 181 ms; heap 11 → 11 MB |
| Live | 3 lineup channels with Now/Next; start 827 ms; CH+ zap; Back; `NONE` |
| Multi-Watch | Blocked tile refused; one active tile; CH± within pins; cleanup 0 tiles |
| Lineup | "signed version 1, 3 channels · test signature (development build only)" |
| Engine | AVPlay only: no `<video>`, `window.shaka` undefined, `NONE` after close |
| Catalog order | `[Test]` metadata fixtures after real titles; playable entries first (by design) |
| Sports | TEST data labelled; Live/Upcoming/Results; blocked channel says so |
| EPG search | "Test Clip" → "Now · Test Clip Loop" → OK plays the channel |
| Search Back | Results → Details → Back restores query, focus and results; second Back to the keyboard |

## Observations
1. **Replaying a watched episode clears "Watched".** The `series` scenario replays E1 for 3 s; past the 3 % started rule it becomes "in progress", so its "Watched" mark disappears until it is finished again. No spec rule covers rewatching. This is the common convention, so it is unchanged and listed for the owner's UI review.
2. **Close shows 0 ms in some runs.** Back hides the player at once and releases AVPlay behind a barrier; AVPlay always reaches `NONE` (checked in every run). This is not a skipped close.

No security check failed. No networking, Dynamic Catalog, deployment, push or production change.
