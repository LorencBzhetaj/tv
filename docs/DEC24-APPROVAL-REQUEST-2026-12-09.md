# DEC-24 — consolidated owner approval request (2026-12-09)

Checkpoint: `e0edb3e` (branch `checkpoint/b0-2026-11-21`, local, not pushed). M1 performance is resolved and closed.

This page asks for the **four outstanding DEC-24 decisions in one reply**. It approves nothing by itself.

The experiment is fully staged and host tested. Details are in:
- `docs/DECISION-DEC24-2026-12-07.md`;
- `experiments/shaka/DEC24-HTTPS-EXPERIMENT.md`;
- the tests `tests/dec24-lab.test.mjs` and `shaka-lab.test.mjs`.

## What the experiment is (exact technical scope)

| Item | Value |
|---|---|
| Application | **A separate lab app**, `LoriShk001.LORIShakaLab` 0.2.0. Not LORI TV Dev (`LoriDv0001`), not production (`O12p0Tvvrb`) |
| Privileges | Exactly one: `http://tizen.org/privilege/internet` |
| `<access>` | Exactly one: `https://hls-test.onlinemenu.al`, `subdomains="false"` |
| CSP | `default-src 'none'; script-src 'self'; style-src 'self'; img-src 'self'; media-src 'self' blob:; connect-src 'self' https://hls-test.onlinemenu.al; base-uri 'none'; form-action 'none'` |
| Network destinations | `https://hls-test.onlinemenu.al:443`, path `/phase10a/v1/index.m3u8` plus the playlists and segments it lists on the same origin. Nothing else is meant to be reached |
| Deliberate refusal probes | `other.invalid` / `unapproved.invalid` (reserved, unresolvable, refused by the guard before any request); `https://example.org/` (N6: must be blocked by the package CSP; one request reaching it is the failure being tested) |
| Signing | The existing development test profile (as every Dev and lab build so far). Not a production certificate |
| Server | No change to the VPS for option A |
| TV settings | None changed by me |
| Duration | About 1.5 h of TV time, including the 30-min networked soak (N7) |

Rows to run: N1, N2, N4, N6, N7, N8, N9 (plus N10 and N11 only if you approve them in question 3). N3 and N5 need server test objects (option B) and are skipped.

Pass criteria:
- R1: real HTTPS HLS through the guard;
- R4: a cross-origin child is refused before the request;
- R6: a direct `fetch` outside the guard is blocked by the CSP;
- R7: 30 min with 0 failures and heap growth under 20 MB;
- R8: clean recovery, or a clean error, with no request to unlisted hosts;
- R2 (CORS) is **recorded, not required**: the origin sends no `Access-Control-Allow-Origin` today, so Shaka is expected to fail there. AVPlay does not need CORS.

## The four decisions

| # | Question | My recommendation | Why |
|---|---|---|---|
| 1 | **Confirm that `hls-test.onlinemenu.al` is still yours and may be used as the test origin.** | **Yes, option A** (use it as is, no server change) | It is your published Phase 10A feed: public, credential-free, and already played on this TV (S1 H1-A). No VPS change. A CORS header (option B) is a separate VPS approval, asked only if the result shows it is needed |
| 2 | **Approve building, signing and installing lab 0.2.0** with the `internet` privilege and that single origin. | **Yes** | It is the first networking activation, limited to a throwaway lab app. It answers whether the Shaka guard plus the package CSP are real preventive controls before any networked LORI TV Dev build |
| 3 | **N10/N11: open AVPlay directly from the inspector to show the native bypass** (N11 needs an outside HLS URL). | **Skip both** | Already answered on this TV: S1 H1-B and H1-R showed that AVPlay ignores CSP, `<access>` and runtime narrowing. The product's in-app gate (`mediaOriginApproved` and `media-preflight.ts`) exists because of that. Repeating it adds no new evidence, and N11 would fetch from an origin outside the experiment |
| 4 | **N8: you switch off the router WAN or the Wi-Fi for 30 s and back on**, when I ask during the run. | **Yes** (about 1 min of your time) | It is the only way to test network loss and recovery (R8) without me changing any TV or router setting. If you prefer not to, N8 is skipped and R8 stays open for the networked Dev build |

A short reply covers all four, for example: "1 yes (A), 2 yes, 3 skip, 4 yes".

## Risks

| Risk | Likelihood | Mitigation |
|---|---|---|
| The CSP fails to block `example.org` (N6), so the TV makes one request outside the allow-list | Low (S1 H2-N1 showed the package CSP blocking `fetch`) | Recorded as a **security blocker**: I stop, widen nothing and report. That one request carries no data |
| Shaka fails on the origin because CORS is missing (N2) | High | Expected and recorded. AVPlay stays the engine for that origin; option B is decided later |
| The lab app keeps network access after the session | — | It is uninstalled at the end (rollback below) |
| An effect on LORI TV Dev or production | None | Different application ids; neither is rebuilt, signed or installed |
| Development certificate expiry | — | The lab certificate expires 2026-12-30, so run before then |

## Affected applications

| Application | Effect |
|---|---|
| `LoriShk001.LORIShakaLab` | Upgraded from offline 0.1.0 to networked 0.2.0 for the session, then uninstalled or reverted |
| `LoriDv0001.LORITVDev` (ec92d40, installed) | **None**; still `connect-src 'none'`, no `internet` privilege |
| `O12p0Tvvrb.LORITVProduction` | **None** |
| 09B, 10A and 10B pilots | None |
| The VPS (`onlinemenu.al`) | Read only (GET of public files); no configuration change |

## Rollback

1. `tizen uninstall -p LoriShk001.LORIShakaLab`, or reinstall the offline 0.1.0 WGT from `experiments/shaka/Build/signed/out/`.
2. No TV setting is changed; there is nothing to revert on the TV.
3. LORI TV Dev and production are never touched, so they need no rollback.
4. If N6 fails, the rollback is immediate (step 1) and nothing networked is proposed for Dev.

## What follows the result (approved separately, consolidated into one request)

If R1, R4, R6 and R7 pass, I will send **one** follow-up request ("approval package 2") covering:
- networking in LORI TV Dev, using DEC-24 option 1:
  - the `internet` privilege;
  - an explicit origin list in CSP, the in-app gate and the guard;
  - Shaka behind `shakaEnabled`, with AVPlay as fallback;
- the first real authorized sources (see `docs/ONLINE-CONTENT-SEQUENCE-2026-12-09.md`, stage 0).

If R4 or R6 fails, I stop and report a security blocker.
