# Proposal: enable ONLY the Dynamic Catalog API in LORI TV Dev (for approval; nothing is active)

**Date:** 2026-12-05.
**Status:** proposal only.
- Not deployed, no VPS contact, no networking enabled, no production trust.
- An addendum to `DEC-24-NETWORK-GATE-PROPOSAL.md` §1a and to DEC-19 (`APPROVALS-2026-12-03.md` §2).
- Production `O12p0Tvvrb.LORITVProduction` is unchanged: no privileges, `connect-src 'none'`, `media-src 'none'`.

## 1. Separating metadata networking from media networking
| Layer | Can be separated? | How |
|---|---|---|
| CSP `connect-src` / `img-src` | **Yes** | Only the catalog origin is listed. `media-src` stays `'self'`, with no media origins. |
| `<access origin>` (WARP) | **Yes** | One entry: the catalog origin, `subdomains="false"`. |
| `http://tizen.org/privilege/internet` | **No**: one privilege covers all network use | Required for the catalog. **AVPlay ignores CSP and WARP** (S1 H1/H3), so the privilege could in principle let the native player open any URL. |
| App-level media gate | **Yes** (already in place) | The player opens only packaged clips and `mediaApproved` entries (`mediaOriginApproved`). A catalog-only build adds **no** media origin, so the effective media set stays package-only. Metadata never grants playback (`CatalogService.merge`, tests). |

**Conclusion:** a catalog-only dev build is technically separable at the CSP and WARP layers and at the app media gate. At the privilege layer it is not, and that must be accepted explicitly. Shaka/MSE (roadmap item 8) is what would make media enforcement preventive later.

## 2. Exact dev-identity delta (catalog only)
```xml
<tizen:privilege name="http://tizen.org/privilege/internet"/>
<access origin="https://<catalog-host>" subdomains="false"/>
<!-- CSP: only connect-src and img-src change; everything else stays as DEV_CSP today -->
default-src 'none'; script-src 'self'; style-src 'self'; img-src 'self' https://<catalog-host>; object-src 'self'; media-src 'self'; connect-src https://<catalog-host>; base-uri 'none'; form-action 'none'
```
- **No `wss://`.** That belongs to the Remote relay, which is a separate approval.
- **No media origins.**
- **Exact origin:** `https://<catalog-host>`, one HTTPS origin, default port, no path. The name depends on the VPS's DNS, which is not documented in the repo (§6).

## 3. Request restrictions (already implemented and tested)
**`content/catalog-transport.ts`:**
- one pinned origin;
- GET only, with paths restricted to the client's own shapes (`/v1/manifest|rows|rows/<id>|search|title/<key>|title/<key>/season/<n>`);
- `credentials:'omit'`, `redirect:'error'`, `referrerPolicy:'no-referrer'`, `cache:'no-cache'`;
- a 10 s timeout (1–30 s);
- `application/json` required for 200;
- 512 KB body cap;
- error codes never contain the URL;
- `gateOpen()` false means no request at all.

**`content/catalog-client.ts`:**
- every response is untrusted, size-capped and strictly parsed;
- revoked work keys are hidden;
- bounded LRU in IndexedDB (300 entries / 2 MB), with serialized index updates;
- stale copies are served for up to 7 days on failure, then the bundled TMDB part.

**`app/catalog-feed.ts`:**
- at most 1000 added titles;
- 1.5 s per-request bound;
- stale answers dropped;
- never rebuilds a screen under focus.

## 4. Images
- Served only as `https://<catalog-host>/v1/image/<w185|w300|w342|w780>/<file>`.
- The API fetches from the fixed TMDB CDN with no redirects, checks size (≤ 1 MB) and magic bytes (JPEG/PNG/WebP), and keeps a bounded on-disk cache for 30 days. TMDB image paths are immutable.
- **TV side:** `screens.ts` currently renders only package-local images (`LOCAL_IMAGE`). Rendering catalog images means extending that check to exactly `https://<catalog-host>/v1/image/…`. This is a small, tested change made at activation, not before.
- At most 12 images are prefetched (`IMAGE_POLICY.maxPrefetch`).

## 5. Trust, expiry, revocation, failure, rollback
| Topic | Behaviour |
|---|---|
| Signature | ECDSA P-256 (DEC-10 format) over the manifest, verified with a **dev** trust anchor. A test key is never an anchor (test enforced). |
| Key scope | The catalog key signs `addonId: lori-catalog` (metadata only). A compromised key can change metadata but **cannot make anything playable**: playback needs a verified source part. |
| Expiry | Publications valid 14 days, re-signed weekly. Once expired: no network metadata, the cached copy for up to 7 days, then the bundle. |
| Anti-rollback / replay | Sequence numbers are monotonic. An older signed feed is refused (`ROLLBACK`); the same sequence is `unchanged`. |
| Revocation | Signed revoked keys are sticky and hidden from cached and bundled results alike. |
| Offline / cold start | The bundled 103-title TMDB part is used. The network is never needed to start. |
| Failure | Exponential backoff polling (1 min up to the refresh interval). The UI never blocks: 1.5 s bound, then local data. |
| Rollback | (1) Stop the API service: the TV falls back automatically. (2) Reinstall the previous dev WGT without the origin. (3) Rotate the catalog key and revoke it with the next signed control. |

## 6. The existing VPS as catalog host (evaluated without contacting it)
**What the service needs:**
- **Runtime and data:**
  - Node.js 24.11.x, with no npm dependencies;
  - about 100 MB RAM and a light CPU load;
  - a 256 MB disk cache plus a state dir (configurable).
- **Network:**
  - outbound HTTPS to `api.themoviedb.org` and `image.tmdb.org` only;
  - inbound 443 through a TLS reverse proxy to `127.0.0.1:8787`. The service refuses public binding without `--allow-public-bind`.
- **Secrets:** the TMDB token file and the signing key file live outside any web root, owned by the service user, mode 0600. Neither is ever logged.
- **Operations:** a systemd unit running as a dedicated user, plus log rotation.

**It fits the "no always-on PC" rule:** the VPS replaces the PC, and the TV works offline from the bundle.

**Unknown, must be verified before any deployment (not documented in the repo):**
1. VPS plan, CPU/RAM/disk headroom, OS and version, and whether Node 24 is available.
2. Existing services and ports, firewall rules, and whether the relay or freshness authority will share the host.
3. The DNS name for `<catalog-host>` and the TLS setup (existing certificate or ACME).
4. Outbound egress policy, backups, monitoring and who has root access.
5. TMDB terms for server-side caching and image proxying, plus attribution placement (DEC-09).
6. Request-log retention: client IPs are personal data; propose no request logging (the server already logs nothing about requests).

## 7. Security tests required before activation
- Already passing (host): transport (path, redirect, content type, size, gate), client (signatures, rollback, expiry, revocation, offline, hostile bodies, LRU bound), feed (metadata only, stale drop, timeout, bound), screens (no rebuild under focus, field never recreated), API (SSRF-safe upstreams, magic bytes, rate limit, body refusal, loopback bind).
- **To add with the activation change:**
  1. A manifest test: the dev `config.xml` lists exactly one origin, in `connect-src`, `img-src` and `<access>`; `media-src` stays `'self'`; no `wss://`.
  2. A production stage test: still no privileges and `connect-src 'none'`.
  3. An image rule test: only `https://<catalog-host>/v1/image/(w185|w300|w342|w780)/<file>` renders.
  4. The `uri-security` WGT check on the signed package.
  5. TV check: start offline (bundle), online (network rows), server stopped (stale, then bundle), and a key rotation with revocation.

## 8. Approvals needed (none given yet)
1. DEC-19: the catalog host (the existing VPS is recommended) and its DNS name.
2. VPS change and deployment approval.
3. Approval of this catalog-only dev manifest delta, including accepting the `internet` privilege caveat in §1.
4. A DEC-10 dev anchor (the public key of `lori-catalog-2026-12`) added to the dev trust anchors.
5. Signing and installing the resulting dev package.
