# Decisions waiting for the user — 2026-12-03

Everything below is implemented up to the point where a decision, an account, a host or a physical action is needed. Nothing here is approved by this document.

## 1. DEC-10 — catalog signing key (ready to approve)
- **Evidence:** WebCrypto on the TV verifies ECDSA P-256/SHA-256 (`experiments/p2/evidence/2026-12-03/webcrypto-signature-probe.txt`). Ed25519 returns NotSupported.
- **Implemented:**
  - TV verifier (`src/content/catalog-trust.ts`);
  - expiry, anti-rollback, sticky revocation and last-known-good cache;
  - publisher signing via `publish-addon.mjs --sign-key <PKCS#8 PEM outside the repo> --key-id <id> --valid-days N`.
- **What approval means:**
  - You generate one P-256 key pair offline and keep the private key outside the repository. One command is needed; I won't run it or see the key.
  - Its **public** JWK becomes the build's only production trust anchor.
- **Proposed policy:** publications are valid for 14 days and are re-signed weekly. A test key is never an anchor; a test enforces this.

## 2. DEC-19 — where the signed catalog is served
| Option | Cost | Needs |
|---|---|---|
| A. Existing VPS, static files over HTTPS (one directory, no server code) | No new spend | VPS change approval; one origin added to the TV's gated `connect-src` |
| B. GitHub Pages on the existing repo | No new spend | Push approval; the catalog becomes public (it holds only public-domain metadata) |

**Recommendation:** A. It is the same host as the approved minimal online service (freshness authority / relay), so the TV trusts a single origin.

## 3. DEC-24 — network gate for the dev identity (prerequisites done)
- **Done:**
  - media preflight (redirects, HLS variants/segments/keys/init maps, revocation, bounds, credentials omitted, URLs never in errors);
  - remote URLs refused while the gate is closed;
  - Lane B credentials in KeyManager, deleted with the source.
- **Approval needed:** add exactly the approved origins to the **dev** manifest's `connect-src`/`<access>` and grant the `internet` privilege.
- Production is unchanged until a separate S11 review.

## 4. DEC-09 — TMDB metadata
- TMDB requires your own API account and its terms: attribution logo and text, and non-commercial use unless licensed. The key must stay off the TV.
- **Approval needed:**
  - you create the TMDB account and key;
  - the key lives only in the publisher on the host from DEC-19, which fetches metadata into the signed catalog;
  - the TV never calls TMDB, so no TV secret and no new TV origin are needed.

## 5. DEC-30 — legal live TV source
I cannot certify a third-party stream as authorized. Choose one or more:
1. **Your own IPTV subscription** (M3U/Xtream): already supported in Source Manager, and plays once DEC-24 opens.
2. **Broadcasters' own official free streams:** you name the channels; I record each origin with its terms page as rights evidence (DEC-29 style) before admission.
3. **Samsung TV Plus**, through handoff only (no LORI playback).

## 6. LORI Remote and Send to TV — feasibility result (`experiments/remote-probe/EVIDENCE-2026-12-03.md`)
- **The TV can host a local app-to-app channel:** PASS.
- **LAN clients are not admitted:** two attempts, stopped.
- **Physical check needed:** did the TV show a connection prompt? Is Settings → Connection (or General) → External Device Manager → Device Connection Manager → Access Notification (the menu location varies by model year) set to "First time only" or "Always"? I won't change TV settings.
- Even if LAN admission works, an https phone web page can't open `ws://` to the TV (mixed content). Options:
  - **(a)** the approved minimal relay over wss on the DEC-19 host;
  - **(b)** a native phone wrapper.

  Recommendation: (a). It is local-first in UX, but needs the host and a network-gate entry for the relay origin.

## 7. Conflict to resolve — "screen mirroring" in LORI Cast
- The new request lists screen mirroring. The approved LORI Cast scope (CLAUDE.md, LORI_CAST_SPEC) says: **never capture or mirror the entire phone display**.
- I have not implemented mirroring. Samsung's built-in Smart View / AirPlay already mirror and stay separate.
- **Decision needed:** keep the rule (recommended), or approve a scope change in writing.

## 8. LORI Home as its own package (E6)
- The Apps screen works inside LORI TV Dev, as verified on the TV.
- The spec places LORI Home in a **separate package** (`application.info`, `application.launch`, `tv.inputdevice`).
- **Approval needed:** a new app identity, signed with the development profile.
