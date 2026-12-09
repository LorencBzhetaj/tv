# Decisions waiting for the owner — 2026-12-06

Everything here is built and tested up to the point where it needs an approval, an account, a host or a physical check. This page approves nothing. **Update 2026-12-09:** #1 is done (ec92d40 installed; M1 resolved). DEC-24 (#2) is now asked as one consolidated request: `docs/DEC24-APPROVAL-REQUEST-2026-12-09.md`; **DEC-24 was approved and completed the same day** (`experiments/shaka/evidence/2026-12-09-dec24/RESULTS.md`); the next request is `docs/APPROVAL-PACKAGE-2-2026-12-09.md`. The online-content sequence and the later grouped approvals are in `docs/ONLINE-CONTENT-SEQUENCE-2026-12-09.md`. It replaces the open items of `APPROVALS-2026-12-03.md`, which is kept for history.

## Ordered by what each one unblocks

| # | Decision | What it unblocks | What is ready | My recommendation |
|---|---|---|---|---|
| 1 | **Install the next Dev build** (routine, per package) | Puts the 2026-12-06 fixes on the TV: seek buttons wait for verification, resume label, series title tag | Commits `902f8d0`, `851996f`; package checks automatic | Approve: one install, then `seekReady`, `series`, `seriesProgress` on the TV |
| 2 | **DEC-24 HTTPS experiment** (dev identity only, rows N1–N11, rollback defined) | Every networked feature: catalog refresh, Lane B sources, quality menu, Shaka on real HLS, Remote and Cast relay | `experiments/shaka/DEC24-HTTPS-EXPERIMENT.md`; Shaka adapter and router tested; media preflight and origin gate done | Approve the experiment alone first; production is not affected |
| 3 | **DEC-10 signing key** (you generate it offline, I never see it) | Production trust for catalogs and lineups | Verifier, expiry, anti-rollback, revocation, signing commands | One P-256 key, 14-day publications re-signed weekly |
| 4 | **DEC-19 catalog host** | Dynamic Catalog activation | `services/catalog-api` (loopback today), network proposal | Option A: the existing VPS, static files over HTTPS |
| 5 | **DEC-09 TMDB terms** | Real posters, metadata and Where to Watch in a published catalog | Publisher isolated; token only in `~/.lori/tmdb.env` | Read TMDB's terms for a personal, non-commercial app and confirm |
| 6 | **DEC-29 rights per Lane A item** | Real playable titles beyond the `[Test]` clips | Manager rights gate (enabled + authorized + note), publisher | Start with 10–20 public-domain films you review |
| 7 | **Licensed sports feed** | Real Sports Center data | Strict feed parser, event→channel mapping, labelled TEST fixture | Choose only a feed whose terms allow this use |
| 8 | **Gallery/Local File casting F1–F6** and relay hosting (G9) | Casting files from the phone | TV contract (offer, confirm, MP4 check, bounded receive), relay shapes | After #2; run F1–F6 on the phone and TV first |
| 9 | **Shaka in the Dev build** (vendor hash verified at build) | Dual-engine playback on the TV | Adapter, router, guard, lab evidence | After #2 decides DEC-24 |
| 10 | **Physical checks (your eyes)** | Acceptance of Search visuals, the exact trailer (A/B/C), mini player look, Screen Mirroring screen | Dev build has the variants and flags | One short session at the TV |
| 11 | **M8 gate sign-off, then M9** | Production release | Manifest diff tool, harness, M9 soak driver; a 4 h soak of the installed Dev build passed 3300/3300 cycles with flat memory (evidence `m9-soak-88fbf87`; second-hour slowdown is the watch item) | After #2–#6 |

## What I keep doing without approval
- Fixes and features that need no network: host and DOM tests, local commits.
- Manager work (local only, 127.0.0.1).
- Hardware runs on the already installed Dev build with the read-only harness.

Last: UI polish and visual consistency, then reversible debloat. Both are user-performed or approved step by step.
