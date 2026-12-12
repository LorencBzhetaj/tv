# Package 3, W9: more authorized films, candidate list (2026-12-12)

**Nothing here is admitted.** No title was added to the seed, no origin was added to a network profile, and nothing plays. Each film needs its own rights record and the owner's approval (P3-G). A new origin also needs the owner's approval of that exact origin before any build that contains it.

This list reuses the completed research (Competitive-03 / Content-Ecosystem-02, `C:\Users\Krris\lori-research\competitive-03\`, files 04, 05 and 10). No new research was done.

## 1. Blender shorts on `video.blender.org` (origin already approved)

The origin is already approved, so these films need no new origin, only one rights record each.

| Film | Video id (server) | Licence evidence so far | Still to verify before approval |
|---|---|---|---|
| Cosmos Laundromat | f507dfdc-e73e-45a4-9778-d758cbe1ce96 | Server field "Attribution" | Licence and soundtrack on the project page; real file id; resolution and H.264 level |
| Spring | 3d95fb3d-c866-42c8-9db1-fe82f48ccb95 | Server field "Attribution" | Same |
| Charge | 04da454b-9893-4184-98f3-248d00625efe | Blender Studio terms (CC BY 4.0 unless noted) | Same, plus any "unless noted" exception |
| WING IT! | bd0084a5-1d26-4816-ab5e-1bad9e2fb990 | Blender Studio terms | Same |
| Glass Half, HERO, Caminandes 3 | research source S1 | Server field "Attribution" | Same |

- The server's licence field is not enough on its own; package 2 had the same rule.
- For some films the file address carries a different id from the video id. The publisher must read it from the API.

## 2. ESO documentaries (new origin `https://cdn.eso.org`)

| Item | Evidence | Still to verify |
|---|---|---|
| 10 films, to be chosen | CC BY 4.0 unless noted; visible credit required; 206 answer from Albania; no redirect on the checked file (research record S10) | The exact 10 films; the credit line for each; music on each film; codec and level on the TV |

**Owner approval needed:** the origin `https://cdn.eso.org`, and the list of 10 films.

## 3. Public domain films (new origin pattern `https://*.archive.org`)

- **Evidence:** in Wikidata, 246 candidates name their director and writer, and every named author died before 1956. Albania protects a film for 70 years after its authors' deaths.
- **Still to verify by hand, for each film:**
  - every author, including the score;
  - any restoration;
  - the final file address after the redirect;
  - that the height shown in the catalog equals the measured height.
- **Network-profile blocker:** the current profile rejects wildcards by design (`scripts/net-profile.mjs`). The rotating `dn*.archive.org` hosts would need either:
  - an exact list of hosts, which would go stale; or
  - a change to that rule.

  That is a security decision for the owner, and nothing was changed.

## 4. Not now

- **Wikimedia Commons:** first needs one WebM/VP9 test on the TV.
- **ESA/Hubble:** music is excluded from its licence, so each film needs a soundtrack check.

## What happens after approval

1. Record one rights entry per film in the reviewed seed: licence, holder, credit, link, date, territory.
2. Add any new origin to the approved network profile.
3. Build an unsigned stage and run the host tests.
4. Sign and install only with the owner's separate approval (P3-H).
