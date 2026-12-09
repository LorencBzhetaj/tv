# LORI technical health check — 2026-12-07 (HEAD c76c550 + this commit)

Sources:
- `docs/HANDOFF.md`, `docs/ROADMAP.md`, `docs/M8-PRODUCTION-READINESS.md`, `docs/APPROVALS-PENDING-2026-12-06.md`;
- the TV evidence folders of 2026-12-05/06;
- a code trace of which modules the Dev app actually imports;
- a review of the Manager viewer role (no secrets reach viewer sessions: `listSources` returns `publicSource` only, and source URLs and credentials stay in `secrets.json`).

**Verified** means seen on the Samsung UE50M70HAUXXH. **Host/DOM** means automated tests only, with mocked AVPlay, network or relay.

## 1. Findings by severity

### Critical (security, data loss, playback failure, production risk)
None open.
- Production is still network-locked: no privileges, no `<access>`, `connect-src 'none'; media-src 'none'`; `manifest-diff.test.mjs` enforces this.
- The Dev package built today at c76c550 passes every pre-install check:
  - both signatures cover all 218 files, with 0 digest mismatches;
  - `config.xml` is byte-identical to the installed 88fbf87 (same id, five privileges, no internet, no `<access>`, same CSP);
  - the content check finds no JWT, private key, Bearer header, TMDB host, LAN address, relay path, socket, WebRTC, XHR, fetch or beacon.

### High (does not work as intended)
| # | Finding | State |
|---|---|---|
| H1 | **Resolved 2026-12-07 (verified on the TV, `integrated-c76c550`).** Three fixes were not yet verified on the TV: series episode title on the primary/Continue action, ±10 s disabled until playback is verified, resume label without "· 00:00" | Host/DOM tested. Package at c76c550 built and verified. Install **blocked 2026-12-07**: this PC's address changed again (DHCP) and the TV did not answer at its address (2 attempts, then stopped). Owner: TV on, Developer Mode host IP = this PC's current address |
| H2 | The production app plays nothing and has no Dynamic Catalog | By design until M8. Needs DEC-24, DEC-10, DEC-19 |
| H3 | Only `[Test]` clips are playable; no real Lane A titles | Needs DEC-29 rights per item (and DEC-09 for metadata/posters) |
| H4 | LORI Remote, Send to TV, cast-url and add-source-from-phone work only on loopback | Code complete, host tested. Needs relay hosting (G9) and DEC-24 networking |

### Medium (incomplete integration or reliability)
| # | Finding | State |
|---|---|---|
| M1 | Soak: start and close slowed down steadily after a launch (press→open 86 → 169 ms in 30 min of cycling) and recovered on relaunch. 0 failures | **Resolved 2026-12-09** (fix 0112b5f, diagnostics removed in ec92d40, installed on the TV). Root cause: every time the `<object type="application/avplayer">` went from display:none to rendered (it sat inside the hidden `#player` overlay), the TV created a new native plugin instance, and main-thread cost grew with each one. The surface now lives once in a persistent `.player-plane` layer behind the app and is never hidden. TV evidence on ec92d40: 30-min phase soak 536/536, press→open 42 → 43 ms; 2-hour soak 2130/2130, 0 fails, 0 reconnects, press→open 41 → 42 ms, open→play 775 → 785 ms (native). Functional regression PASS (`experiments/p2/evidence/2026-12-09/regression-fix-ec92d40/`). Bisection: `experiments/p2/evidence/2026-12-07/PERF-INVESTIGATION.md` |
| M2 | Harness transport: 5 of 170 soak batches returned empty inspector output | Counted as unknown, never as passes (`soak-summary.mjs`). No app failure followed |
| M3 | Shaka: adapter and router done; not bundled; never played real HLS on the TV | Needs DEC-24 experiment, then owner approval for Shaka in Dev (dual-engine items 3–4) |
| M4 | Gallery/Local File cast: TV contract only, no transport | Needs F1–F6 on phone + TV and networking approval |
| M5 | Mini player: coordinator done, flag OFF; MP-1 resize accepted by AVPlay; visual, focus and lifecycle proof open | Owner visual check |
| M6 | Trailer: exact-video deep link unconfirmed (variants A/B/C) | Owner visual check |
| M7 | Sports Center runs on a labelled TEST fixture only | Needs a licensed feed |
| M8 | Where to Watch shows no real data until a TMDB enrich run | Needs DEC-09 |
| M9 | Live/EPG on the TV uses the signed test lineup and synthetic guides; user M3U/XMLTV sources need network | Needs DEC-24 |
| M10 | Two simultaneous live streams are impossible on this model (one decoder per app) | Verified. Quick Switch (one stream) chosen by the owner |

### Low (UI/UX, cosmetic)
- Owner visual acceptance is still open for: Search visuals, mini player look, the Screen Mirroring receiver screen.
- The Dev-only Trailer A/B/C buttons are removed once the owner picks one.
- Legacy pilot player stacks and preview prototypes are kept until debloat (last).
- General UI polish, kept until the end as instructed.

## 2. Genuinely fixed (verified on the TV) vs simulated only

| Verified on the TV | Host/DOM only (not yet on the TV) |
|---|---|
| Series: 3 episodes play, Watched/Continue rows, Continue Watching card, resume 10 s back, persistence after relaunch (88fbf87) | Series title tag on the primary/Continue action |
| Movie: audio and subtitle switching, pause, ±10 s, Back release (197 ms) | ±10 s disabled during verification; resume label wording |
| Live with CH±, signed test lineup v1 (3 channels), Multi-Watch Quick Switch | Shaka session adapter (fake Shaka) |
| Cancellation 30/30 in every phase; instant-Back hidden playback fix (701e092) | Remote relay, Send to TV, cast-url, add source from phone (loopback relay) |
| Sports wording, `[Test]` ordering (a37b38e) | Gallery cast contract; quality menu; catalog refresh over network |
| AVPlay the only engine through the router; no `<video>`, no Shaka | Mini player in the player UI (flag off) |
| 4 h soak 3300/3300, heap flat (88fbf87) | Real-data Where to Watch, Sports feed, user M3U/XMLTV over network |

## 3. M9 Release Candidate: what is still required
The 88fbf87 soak was a dry run on the Dev identity. RC sign-off needs, in order:
1. **G2**: DEC-24 HTTPS experiment (rows N1–N11), then the network policy decision.
2. **G3**: DEC-10 production key (owner ceremony; public anchor in the build, private key never in the repo).
3. **G4**: DEC-19 catalog host and the catalog-only network delta.
4. **G5/G6**: DEC-29 rights for the release titles; DEC-09 TMDB terms.
5. **G7**: full security review of the gate diff (`prompts/99_CODEX_REVIEW.md`).
6. **Gate build**: production identity `O12p0Tvvrb.LORITVProduction` with the reviewed manifest (G1 diff), signed, then an owner-approved install.
7. **G8**: hardware regression on the gate build: P2 suite plus integrated suite, including the three H1 fixes.
8. **M9 soak on the gate build**, 4 h, with networking as released. Proposed pass criteria:
   - 0 failed cycles;
   - harness drops ≤ 5 %, counted as unknown;
   - JS heap growth ≤ 4 MB;
   - batch-median start p95 ≤ 2 s in every hour;
   - the M1 slowdown stays fixed (resolved 2026-12-09; press→open flat over 2 h on ec92d40);
   - a catalog refresh during the soak.
9. **Rollback evidence**: reinstall the previous signed WGT; profiles and progress kept.
10. **Owner sign-off.**

What I can do before any approval: the H1 TV verification (M1 is resolved). Both need the TV reachable, and the install needs the owner's approval, which was given for this phase.
