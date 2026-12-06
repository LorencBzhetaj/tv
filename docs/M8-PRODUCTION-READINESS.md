# M8 production readiness (S11 gate) — status 2026-12-05

M8 opens the production identity `O12p0Tvvrb.LORITVProduction` to the reviewed network policy. **Nothing here is enabled.** Production today has no privileges, no `<access>`, and `connect-src 'none'; media-src 'none'`. `apps/tv/tests/manifest-diff.test.mjs` fails if that changes without review.

| # | Gate | Status | Evidence / where | Waiting on |
|---|---|---|---|---|
| G1 | Manifest diff reviewed (id, privileges, access, CSP by directive) | Tool ready | `node apps/tv/scripts/manifest-diff.mjs` | Owner review at the gate |
| G2 | Network policy decided (DEC-24): AVPlay + in-app origin gate, and/or Shaka with the preventive guard | Prepared, **not decided** | Shaka lab TV evidence (`experiments/p2/evidence/2026-12-05/shaka-lab.md`); `experiments/shaka/DEC24-HTTPS-EXPERIMENT.md` (N1–N11, rollback) | Owner approval of the HTTPS experiment, then the decision |
| G3 | Catalog signing key (DEC-10) | Verifier and cache done (ECDSA P-256, expiry, anti-rollback, sticky revocation); candidate public anchor only | `catalog-trust.test.mjs`, `catalog-client.test.mjs`; the test signature is refused without dev trust | Owner's final key ceremony; the private key stays outside the repo |
| G4 | Catalog host (DEC-19) and catalog-only network delta | Proposal | `docs/CATALOG-NETWORK-PROPOSAL.md`; `services/catalog-api` (loopback only today) | Host choice and VPS approval |
| G5 | Media origins (DEC-29 rights per item; DEC-30 live sources) | Lane A items pending per-item rights review | `mediaOriginApproved`; redirects trust the target (S1 F2-1) | Owner rights approval per origin |
| G6 | TMDB terms (DEC-09) for metadata, images, Where to Watch | Open | Publisher isolated; token only in `~/.lori/tmdb.env` | Owner terms check |
| G7 | Security review of the diff (CSP, gates, parsers, relay, cast) | Partly done per module | `uri-security`, `security-fixtures`, cast SSRF tests, relay schema tests | A full diff review at the gate (Codex review per `prompts/99_CODEX_REVIEW.md`) |
| G8 | Hardware regression on the gate build | Harness ready | `tools/tv-regression/` (P2 + integrated suites); last run `integrated-0399cb4` | Gate build plus an approved install |
| G9 | Remote relay hosting (Remote, Cast) | Prototype, loopback only | `services/remote-relay` | Host approval (same DEC-24/DEC-19 decisions) |
| G10 | Rollback | Defined per package | Reinstall the previous signed WGT; production stays network-locked until G1–G9 pass | — |

**Order:** G2 (experiment, then decision) → G3/G4 → G5/G6 → G7 → gate build → G8 → owner sign-off → M9 (4 h soak with `tools/tv-regression/soak.mjs`, signed package, rollback evidence). A dry run on the Dev build 88fbf87 passed 3300/3300 cycles (`experiments/p2/evidence/2026-12-06/m9-soak-88fbf87/`); it does not replace the gate-build soak.

**Rules kept:** test keys never become production anchors. No network widening if Samsung CSP or `<access>` behaves unexpectedly (stop and report). Production keeps no privileges until this table is signed off.
