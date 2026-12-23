# Stabilization, 2026-12-23: evidence, candidate, recovery, first TV session

Local work only. Nothing was signed, installed, pushed or activated, and the TV was not contacted. Everything below was measured on a PC. **AVPlay, the Samsung screensaver, start time and remote speed are unverified on the TV with this code.**

## 1. What changed

| Area | Before | Now | Tests |
|---|---|---|---|
| Parental control | Unreadable profile data counted as an adult profile; some actions checked rights only when the screen was drawn | Unknown state is restricted; every action asks again | `stabilize-parental` |
| Provider registry | A write cut off half-way could block all online playback for good | Repaired at the next start; a denial is never lost | `stabilize-registry`, integration |
| Playback time | Each stage had its own limit, so the total was unbounded | One 45 s limit for discovery, checks, preparation and fallback; 3 attempts at most | `stabilize-deadline` |
| Back, cancel, replay | Late answers of an old playback could reach the new one | Each playback owns its session | `stabilize-playback`, integration |
| Player | Controls never hid; the screensaver was not handled | Controls hide after 4 s of playback; the screensaver is off only while a video plays | `stabilize-ui`, integration |
| Daily use | No Retry, next episode or Favourites screen; 556 season buttons in one row; no search by original title | All added; 24 seasons at a time with ranges | `stabilize-ui`, integration |

Automatic play of the next episode stays off: it is offered, never started.

## 2. Measured playback limits (PC, simulated players, real time)

| Case | Ends after |
|---|---|
| Three slow HLS servers, 16 variants each | 21.0 s |
| Three sources that never prepare | 45.0 s |
| Three sources that prepare late and never move | 45.0 s |
| Discovery that never answers | 45.3 s |
| Media check that never answers and ignores the abort | 45.3 s |

Lower limits need TV figures first. Proposal once measured: 30 s in total if the slowest good start on the TV stays under 10 s.

## 3. Application test

`apps/tv/tests/integration-app.test.mjs` starts the built app (index.html, app.js) in headless Chrome or Edge with a real, empty IndexedDB, and presses keys. It covers start, profiles, restrictions, catalog, search, details, series, playback, cancellation, Retry, saved data, reload, power cut, half-written registry and damaged profile data. It also proves that it fails when the app cannot start. `LORI_APP_STAGE=<folder>` runs it on another stage, such as the candidate.

- **Real:** the app, IndexedDB, video decoding of the packaged CC0 clips.
- **Simulated:** AVPlay (the app's HTML5 stand-in) and the screensaver call (a recorder).

## 4. Speed, compared with the frozen B4 candidate

`node tests/app-perf.mjs <stage>` with the 453-title catalog and the processor slowed 6 times. The two builds are in the same range: later starts about 0.4 to 0.6 s, Movies 0.15 to 0.5 s, median key 16 ms, heap 2 to 3 MB, no lost focus, no detail file read before a title is opened. The slowest keys vary from run to run for the same build (P95 111 to 338 ms for B4, 119 to 342 ms for this one), so small differences cannot be excluded. These are not TV figures.

Elephants Dream: the 11 s hold (7 of 80 plays, 0 of 162 for other titles) still has no proven cause. Nothing was changed for it.

## 5. Unsigned candidate

- **Folder on the build PC:** `C:\Users\Krris\lori-candidates\STAB-5d6e59c` (`dev`, `dev-inventory.json`, `dev-net-profile.json`)
- **Source:** `5d6e59c`. Two clean clones gave the same inventory. Later commits change documents only.
- **Size:** 1,262 files, 67,308,459 bytes. Inventory SHA-256 `a3328163646950666062d7f3ff88038ebb896bc261e134ce869481d5f97e2913`
- **Different from frozen B4 in three files:**
  - `app.js` `8175929200e2fda7ea8f7f12815c76b1ef6c6ddeb4ff6e6da8930b9cb841ff47`
  - `boot.css` `d377a83ed56b4d8ba608101612be7881849845015ca3101567c4e51ba6ab6e78`
  - `data/index.json` `ae2a52f55edb99aa9d8450e8ef24e33abc9ff67ac1ddf73771eee4259e027c9b` (original titles added)
- **Manifest, privileges, network origins:** identical to B4. The screensaver call is documented without a privilege; the TV must confirm that.
- **Catalog:** 453 titles, 3,255 seasons, 263,765 episodes, no read error.
- The frozen B4 candidate was hashed again: 1,262 files, none changed.

To rebuild, first pack the catalog with `catalog-pack.mjs --in <tmdb-b5> --out <new folder>`; the older `packed` folder has no original titles.

### Known limitations

- A failed seek to the saved position starts the video from the beginning.
- If the next season is not loaded yet, its first episode is assumed to be number 1.
- Kids profiles have no search; titles without a rating stay hidden.
- Only titles with an approved source play. Most of the 453 are information only.

## 6. Recovering SDB and signing

Windows Smart App Control refuses the unsigned `sdb.exe` of the VS Code SDK on this PC. It stays on. The supported way is a second computer.

1. **Second computer:** one without this restriction that Samsung's [prerequisites](https://developer.samsung.com/smarttv/develop/tools/prerequisites.html) support. Install Tizen Studio, TV Extensions and the Samsung Certificate Extension from Samsung. The certificate extension must be 2.0.73 or later ([Samsung](https://developer.samsung.com/smarttv/develop/getting-started/setting-up-sdk/installing-tv-sdk.html)).
2. **Certificates, moved by the owner only:** `author.p12` and the existing `distributor.p12`, on an encrypted USB drive. Type the passwords on the second computer; do not write them on the drive, in chat or in email. Delete the copy on the drive afterwards and keep one encrypted backup away from both computers.
3. **Profile:** in Certificate Manager add a Samsung TV profile and choose "Select an existing author certificate". Never create a new author certificate: an update signed by another author may count as a different app ([Samsung](https://developer.samsung.com/smarttv/develop/getting-started/setting-up-sdk/creating-certificates.html)). Samsung's wizard creates a new distributor certificate for the TV's DUID. Samsung's page does not describe importing the old one. If a new one is made, record its fingerprint and get the owner's approval first, because certificate replacement is not approved.
4. **TV:** in the developer mode window (Apps, then App Settings, then 12345) set Host PC IP to the second computer and restart the TV ([Samsung](https://developer.samsung.com/smarttv/develop/getting-started/using-sdk/tv-device.html)). Afterwards this PC can no longer connect.
5. **Check before anything else:** the tool's version and one device listing. If either fails, stop.

Leave the DUID, the TV's address and certificate files out of the repository and reports.

## 7. First TV session, in order (about 90 minutes, needs separate approval)

Stop at the first failure in steps 1 to 3.

| # | Check | Pass |
|---|---|---|
| 1 | Hash the candidate, sign a copy, run `package-dev.mjs --check-only` with the same profile, seed and catalog | No problem reported |
| 2 | Count stored entries, profiles and progress records; install over the same app; count again | Same counts. No uninstall. The previous package is at hand |
| 3 | Cold start three times, then open Movies | Start 3 s or less, Movies 1.5 s or less |
| 4 | Remote: move through Movies and Series, open Lecture Room, reach season 300 | P95 120 ms or less, focus always visible, 25 presses or fewer |
| 5 | Kids profile, PIN, restart | Restrictions unchanged after the restart |
| 6 | Local clip: play, wait 5 s, press OK, pause, press Back twice | Controls hide and return; Back hides, then closes |
| 7 | Screensaver: set it to its shortest time; play longer than that; then pause for as long | None while playing; it appears while paused |
| 8 | Play, Back, Play ten times on an approved online title, also during "Preparing" | The next title always starts; no sound left behind |
| 9 | Record time to first picture for every approved title | Used to choose a lower limit than 45 s |
| 10 | Network cable or Wi-Fi off for 60 s during playback (the owner does it) | A clear message, then Retry works |
| 11 | Elephants Dream, ten plays with `b4-hold.mjs` | Cause found, or the count recorded |
| 12 | Heap after 30 minutes | 25 MB or less |
