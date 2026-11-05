# Content Engine trusted bootstrap and persistent security state

Implementation 06 · Proposed design for review · ADR-004/005/008 remain authoritative. On 2026-11-06 the user allowed a minimal online freshness authority; see the [ADR-004/008 refinement](ARCHITECTURE_DECISIONS.md#adr-004008-refinement-online-freshness-authority--2026-11-06).

## Current inventory

| Component | Implemented and tested in fixtures | Production gap |
|---|---|---|
| `publisher.ts` | Test-only signature port, canonical control/revision/shard digests, sequence, exact pending-transfer resume, in-memory activation and last-known-good (LKG) | Authenticated bootstrap, cryptographic verifier and durable transactions |
| `publisher.ts` revocations | Accepted control advances provider/source tombstones even if payload verification fails. Grant tombstones and updated grant evidence commit only after authenticated catalog activation. Rollback generates a higher sequence and reapplies denies. | Restart durability, complete revocation checkpoint, authenticated recovery |
| `serialization.ts`, `fingerprint.ts` | Bounded canonical JSON and representation fingerprint. Fingerprints bind observations to exact URL/media properties. | Production wire encoding and target crypto verification |
| `registry.ts`, `eligibility.ts` | Independent provider, rights and device pins. Per-use, territory, provenance, expiry and revocation checks. | Authenticated registry provisioning, trusted time and country input |
| `live-media-evidence.ts` | Fixture-only check of a discovery reference against a current catalog and operator registry. Requires individual device evidence in this path. | Authoritative production reader and playback integration |
| `live-active-catalog.test.mjs` | 4 fixture integration cases within the previously validated 132 tests. Replay/conflict, grant/source revocation, rollback, corrupted transfer and stale observation coverage. | Restart, storage tampering, production signatures and target behavior |

The test signer and in-memory state have no production authority. This specification defines candidate contracts. Algorithms, providers, infrastructure and storage APIs require separate approval.

## A–B. Bootstrap, signatures and rotation

The signed application package is the initial local trust anchor, assuming the installed application and OS remain trustworthy. Bundle a catalog namespace and schema allowlist, exact HTTPS origins, key IDs bound to public keys and algorithms, a minimum acceptable epoch/sequence, and a separately pinned policy authority. Do not read trust anchors from cache, feeds, or unverified envelopes. Application identity and Tizen signing remain separate from catalog signing.

For protection against adversarial restoration of the entire app database, use an external freshness anchor. Candidate baseline: on each cold start, obtain a nonce-bound authenticated statement from an approved policy authority. Bind the namespace, app trust epoch, current authoritative sequence and control digest, key-policy generation, current UTC time and short validity. Require a fresh locally generated cryptographic nonce, exact audience and no caching. The authority must retain its own monotonic state and report the latest committed policy, including revocation policy. An older static signed file or a cache timestamp cannot substitute for this exchange. A publisher serving only static artifacts cannot provide this guarantee by itself. An approved hardware-backed monotonic store with a trusted clock could replace the online dependency only after target evidence. A package downgrade can invalidate the local root assumption and requires platform controls or rejection by the authority.

Proposed envelope v1 contains a bounded protected header, payload bytes and signature bytes in strict base64url encoding. Bind protocol purpose, envelope version, namespace, key ID and algorithm into the signed message with domain separation and unambiguous length framing. Verify those exact bytes, never parsed/re-serialized data. Use a single prescribed encoding, reject unknown/duplicate fields, noncanonical encodings, invalid UTF-8 and trailing bytes. Bound sizes before decoding. Check key/algorithm pairing against the pinned policy before calling crypto. Validate signature before trusting parsed claims, then check control, revision and required shard digests, inventory, schemas and provider bindings. Fixtures and production envelopes must have distinct domains and keys.

Compare RSA with SHA-256 and ECDSA P-256 with SHA-256 on the TV. Freeze the algorithm, public-key encoding, signature representation, framing and test vectors only after device evidence and approval. Key rotation requires a higher-generation policy authorized by the independent policy root, with activation/retirement windows and explicit revocation. Persist generation with accepted control. Reject downgrade and unknown keys. A catalog signer cannot add or retire keys. If a signing key is compromised, the authority rejects it and advances policy; affected catalogs lose eligibility. A compromised trust root requires a trusted application update or equivalent separately approved root recovery. Offline clients learn compromise only on contact or lease expiry.

## C–E. Sequence, revocations, time and territory

- Compare namespace, epoch, sequence and digest under one writer. Reject lower sequence and conflicting same-sequence controls. Allow only exact authenticated pending-control resumption after revalidation. Completed identical controls may be recognized as already committed without changing state or renewing a lease. A higher-epoch reset needs an explicitly authorized migration preserving prior denies.
- Durable deny records cover provider IDs, source IDs and grant IDs. A changed evidence reference can update a revoked grant while preserving denial. Merge denies monotonically. ID reuse or migration cannot resurrect an identity. Defer compaction until there is an authenticated equivalence proof and a bounded retention policy.
- Preserve the existing distinction between control-level provider/source revocations and grant tombstones learned from a complete authenticated catalog. Before allowing LKG during an incomplete production update, require an independently verified complete deny checkpoint covering all three scopes, or block playback until all required data verifies. This is a proposed production requirement, not an assertion about the current control schema.
- An intentional rollback is a newly authenticated higher-sequence publication of older compatible content re-evaluated against current grants, observations, time and tombstones. Never switch to an old control or restore old security metadata.
- Use authority-provided UTC plus measured monotonic elapsed time within a verified session. Require a bounded round trip and conservatively budget clock uncertainty and expiry. Compare with the persisted trusted-time floor as an inconsistency check. Wall clock, UI timezone and writable timestamps are insufficient. Rebootstrap after restart, unbounded suspension or loss of time confidence. An expired observation, right, control or trust lease denies playback.
- Territory must come from an approved independent policy input with scope, expiry and provenance. Intersect provider, source and grant restrictions. Unknown or conflicting territory denies. Language and timezone cannot establish country. No territory provider or privacy model is selected.

## F–H. Storage and recovery proposal

Use IndexedDB provisionally for crash consistency. Local database checksums detect accidental damage. Signatures authenticate artifacts but do not prove freshness. A journal, a second slot or a MAC stored with its key in the same rollbackable storage does not protect against an attacker restoring the entire database.

| Logical store | Required records |
|---|---|
| Security metadata | Storage schema version, namespace, trust epoch and key-policy generation, sequence high-watermark, accepted control digest, trusted-time floor, pending/active pointers |
| Verified policy | Exact signed control, authenticated deny checkpoint and provenance, revoked IDs and evidence refs |
| Immutable catalog objects | Revision/shard bytes indexed by namespace and digest, declared length, verified inventory and schema version |
| Staging | Bounded candidate objects keyed by exact control digest and transfer status |

Persist signed objects and their provenance so recovery can revalidate them. A cached verified flag has no independent authority. Bind pointers to digest and sequence. Separate storage schema version from wire schema and trust epoch. Unknown versions or failed migrations enter recovery. Eviction may remove only unreferenced catalog objects or disposable staging. Never evict policy to free space.

1. **Locked → Bootstrap.** Open storage and validate structure/bounds. Obtain authoritative freshness, time and policy. Empty, deleted, corrupt or suspicious storage remains locked until verified recovery. Recover the complete current deny checkpoint before trusting any catalog.
2. **Bootstrap → Policy committed.** Verify exact signed control and scope. Serialize writers and compare the durable high-watermark within the transaction. Atomically commit accepted policy, sequence, tombstones and pending digest. Block affected playback immediately and require the future player to acknowledge Stop/Close. If durability fails, block playback and require recovery.
3. **Policy committed → Staging.** Download bounded artifacts into staging. Old LKG bytes can remain, but playback requires both valid leases, current complete denies and a fresh per-use eligibility decision. Missing revocation information locks playback.
4. **Staging → Active.** Verify exact sizes, signatures where applicable, digests, canonical schemas, provider bindings and eligibility before the activation transaction. Inside the transaction recheck expected policy digest/sequence and single-writer ownership. Publish active pointer, grant tombstones and completion marker together. A superseded operation must abort. Recheck trust/time before exposing the snapshot.
5. **Restart → Locked.** Independently bootstrap again, compare local data against authoritative policy, verify pointed-to bytes, and recover exact pending transfers or discard orphan staging. A pointer to missing/corrupt data cannot authorize playback. Never reduce the verified floor, clear denies, or fall back to an older trusted state because a write failed. Reload a current authenticated checkpoint if reconciliation fails.

No offline playback on cold startup; the user approved this rule on 2026-11-06. During a running session, bounded LKG use is conditional on known current policy, trusted elapsed time and still-valid leases. A failed activation or stale offline cache can show an unavailable state. Discovery metadata cannot be promoted to playable data by recovery.

## I–J. Target compatibility and migration

Retain the approved constraints as targets: 2 MiB shard, 256 KiB control, 20 MiB active cache and bounded totals for staging, LKG, artwork and policy. Measure peak memory including concurrent decoding, parser allocations, digest buffers and activation. Define total quota and a tombstone overflow policy before release. On pressure reject the update or lock playback when security state cannot be durably committed.

On Samsung UE50M70HAUXXH / Tizen 10.0, verify WebCrypto secure context and algorithm/encoding support in the actual widget, nonce entropy, TLS and CORS, storage origin continuity on app upgrades, IndexedDB transactions and durability under power loss, quota/eviction, writer coordination, and clock behavior through standby/resume. Measure verification time and memory on target. Validate revocation-driven playback release separately. Existing browser or diagnostic results cannot establish these properties.

Retain the existing fixture paths and security guards. Introduce approved verifier, policy and storage ports behind fixture tests first. A new production trust epoch bootstraps exclusively from the approved root and checkpoint. Do not migrate test signatures, fixture sequences or cached test evidence into production. Future storage migrations must preserve security state atomically and refuse unknown versions. Reverify dependent artifacts before making migrated data playable.

## Security invariants and test matrix

| Threat or fault | Expected invariant and test |
|---|---|
| Older signed catalog or whole-database replay | Lower sequence/conflicting digest rejected. Restore a formerly valid disk snapshot after revocation; a fresh authority checkpoint denies it. Replay an old checkpoint with a different nonce. |
| Revocation rollback | Source/provider/grant denies survive intentional rollback, exact transfer resume and restart. Test a grant revocation with unavailable shards and an incomplete deny checkpoint. |
| Interrupted writes or concurrent activation | Inject crash before/after policy commit, during staging, before/after pointer switch, and during migration. Only complete committed generations load. A newer policy defeats an older in-flight writer. |
| Corruption or deletion | Corrupt bytes, pointers or high-watermark; delete stores or simulate eviction/quota failure. No positive decision until authenticated reconciliation succeeds. |
| Clock rollback or stale offline startup | Roll back wall clock, expire time proof, simulate suspend/restart and remove network. Unknown time denies. Test exact validity boundaries. |
| Key compromise and rotation | Reject wrong algorithm/key, old key-policy generation and retired keys. Test overlapping approved rotation windows and root recovery separately. |
| Cross-provider substitution | Swap shards, namespace, rights/provider provenance or source fingerprint. Verification and eligibility reject the substitution. |
| Unauthorized activation | Mutate signed bytes, signature, encoding or pointers. Inject fixture envelopes and registry entries into production input. Deny without advancing trusted state. |
| Resource exhaustion | Test exact and excess envelope/shard/catalog budgets, duplicate keys, pathological JSON and tombstone growth. No unbounded allocation or eviction of security state. |
| Territory and playback | Unknown country, intersecting exclusions or expired evidence deny. Revocation stops an affected active session. |

## Recommended implementation order and approval gates

1. Approve the threat model and cold-start policy. The online freshness authority direction is allowed as of 2026-11-06. Free-first compatibility, host and cost remain separate approvals. Any offline replacement still requires hardware-backed evidence.
2. Approve a narrow target capability probe for crypto, trusted time inputs and IndexedDB durability. Establish measured limits and an algorithm choice. Device access requires separate approval.
3. Freeze the exact signed wire formats, namespace/epoch rules, key-policy rotation/recovery, checkpoint completeness and trusted territory contract. Approve independent key custody and any authority/hosting costs.
4. Build fixture-only verifier and persistence ports with negative vectors, deterministic crash injection and concurrency tests. Exercise full-database replay against a separate simulated authority. Keep production blocked.
5. Implement the approved storage adapter and authenticated bootstrap; validate restart/recovery and resource limits on target. Approve any real publisher, signer and origin changes separately.
6. Connect the current verified projection to playback authorization and release, then require separate device acceptance before production enablement.

The freshness anchor after a whole-storage rollback or reset is now a minimal online authority by user direction on 2026-11-06, because static hosting alone cannot meet the proposed cold-start guarantee. Its host, cost, key custody and wire format remain unresolved. Algorithm support, trust-root recovery, territory evidence, total storage limits, target durability and publication authorization are also open. No executable acceptance was performed in this design milestone.
