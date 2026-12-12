# Package 3: network approval list and the single TV acceptance plan (prepared 2026-12-12)

**Nothing here has been signed, installed or run on the TV.** This plan needs:

- the owner's approvals in section 1;
- one signing and installation (P3-H).

Production, the VPS and DEC-24 stay untouched.

## 1. Approvals needed before the session

| # | Decision | Exact content |
|---|---|---|
| A1 | **Network origins of the acceptance build** | **No new origin.** Media only, already approved in package 2: `https://download.blender.org`, `https://video.blender.org`, `https://images-assets.nasa.gov`. API origins: none (no owner server is confirmed). The CSP is identical to build `fdd4cf8` |
| A2 | **W9 films** | Approve each film or not: Cosmos Laundromat, Spring, Charge, WING IT!, Glass Half, Caminandes 3: Llamigos (`PACKAGE-3-W9-RIGHTS-CANDIDATES.md`). All on `video.blender.org`. ESO and Internet Archive are not proposed |
| A3 | **Simulated providers in the build** | `--provider-fixtures`: the four `*.fixture.lori.test` origins are answered inside the app. They are not network origins, so not in the CSP, and never contacted. The Sources screen labels them "[Test]". The Dev identity only |
| A4 | **User add-ons allowed by the build's signed control** | `--allow-user-addons` (implied by `--provider-fixtures`). Add-ons stay off until switched on in Settings. Privacy: `PACKAGE-3-ADDON-PRIVACY.md` |
| A5 | **One signing and installation** | LORI TV Dev, built from the commit that closes package 3. Data kept (as with `fdd4cf8`). Rollback: `fdd4cf8` |
| A6 | Later, not in this session | The owner's own servers. Each needs: exact API and stream origins in a local `*.local.json` profile, approval, and a new build (see the package 4 note) |

**Proposed build command.** It signs, so it runs only after A5:

```
node scripts/package-dev.mjs --net-profile net-profiles/package2.json --seed publisher/seeds/lori-open.seed.json --tmdb --provider-fixtures
```

## 2. What is real and what is simulated in this session

| Area | On the TV | Status after the session |
|---|---|---|
| LORI catalog, W8 rules, quality, fallback between Blender servers, Wi-Fi recovery | Real online playback | Real acceptance |
| Fixture M3U channels and the fixture add-on's files | Simulated provider answers; **the media is real** (approved Blender files) | **Simulated provider, real playback.** Not provider acceptance |
| Fixture Xtream and Jellyfin films | Simulated answers. Their media addresses are on fixture origins, so the gate must **refuse** them and LORI's own source plays | Simulated. It proves isolation and fallback, not a provider |
| A real provider, a real add-on server, a large playlist, HLS without `.m3u8`, a real Jellyfin | Not available | **Not tested**, said so in the report |
| Repeated short stalls (W8) | Cannot be caused safely on the real network | Host tests only |

## 3. Session steps (about 2.5 h, plus a 2 h soak)

Tools: `tools/tv-regression/net.mjs`. Scenarios for steps 4–9 are added before the session; they read `window.__loriFixtures` (request log: origin, path and query names, no values).

| # | Step | Pass criterion | Who |
|---|---|---|---|
| 1 | Install, open LORI, open Sources | "[Test]" notice. Every fixture source shows "waiting for your permission" or "server not approved". No request in the fixture log | Claude via SDB |
| 2 | **Package 2 regression:** `play controls resume subtitles cancel fallback quality limit films nasa tmdb finish` | All PASS as on `fdd4cf8` | Claude |
| 3 | W9 films, if approved in A2 | Each starts, seeks and plays at normal speed. Charge 1080 and WING IT! 1080 play, or fall back to 720/480 without a fault | Claude |
| 4 | **Add the fixture sources on the TV** (test values from `tests/fixtures/providers.json`, typed on the TV, never in chat). Allow each one, then Test source | Counts shown, never an address or password. Jellyfin shows a code and connects without a password | Owner types; Claude reads |
| 5 | **One title per film** | Sintel, Elephants Dream and Big Buck Bunny each show once. "LORI Fixture Film (2026)" is its own tile. "Not the same title" separates and survives a restart | Claude |
| 6 | **Fallback and isolation** | Big Buck Bunny at 720p with LORI's files forced to fail (URL rewrite hook): the fixture add-on's 360p file plays. No fixture-origin address ever reaches AVPlay. A wrong-token M3U fails alone | Claude |
| 7 | **Back during discovery** | 20 Back presses within 0–500 ms of Play: the player never starts behind the closed screen | Claude |
| 8 | **Live TV from the fixture M3U** | Two fixture channels with a 48 h guide. "AL\| Fixture Kanal 1" matched by tvg-id. Zapping works. "Fixture Unapproved Server" is listed but not playable | Claude |
| 9 | **Add-on privacy and kill switch** | Request log: the manifest, then one stream request per played title with an IMDb id, and nothing else. Switch off: no further requests | Claude |
| 10 | **Credential storage** | IndexedDB dump through the inspector: no test password, token or manifest path | Claude |
| 11 | **Official app** | "Watch on <app>" appears only after all sources fail, and only for installed apps. Opening YouTube from Where to Watch works, and Back returns to LORI | Owner confirms on screen |
| 12 | **Physical Wi-Fi loss**, as in package 2 | Same result: one attempt offline, playback resumes by itself | Owner disconnects |
| 13 | **Two-hour online soak** on this build | No failed play; memory flat | Unattended |

## 4. Exit report

The report covers, per row:
- real or simulated;
- PASS / FAIL / NOT TESTED;
- evidence files.

Simulated provider rows are reported as "integration verified with fixtures". Real provider acceptance waits for the owner's own source.

## 5. Package 4 (carried over)

**A secure, data-keeping provider update and reinstall in one command.** The owner names a source's exact origins; the command:

1. writes the local profile;
2. shows the CSP difference for approval;
3. builds;
4. checks the package (no secrets, exactly the approved origins);
5. signs and installs only after a yes, keeping all data;
6. keeps the previous package for rollback.

The signed-origin limitation stays: `PACKAGE-3-PROVIDER-ADDITIONS-WITHOUT-REINSTALL.md`.
