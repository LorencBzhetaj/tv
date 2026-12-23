// Package 3B: the signed provider registry on the TV narrows what may run and nothing else. Simulated providers only.
import test from 'node:test';
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import { loadTs } from './ts-load.mjs';
const C = await loadTs('src/providers/provider-control.ts'), { MemoryStore } = await loadTs('src/storage/kv.ts');
const sha256 = t => crypto.createHash('sha256').update(t, 'utf8').digest('hex'), AT = '2026-12-19T00:00:00.000Z';
const p = (id, extra = {}) => ({ id, kind: 'xtream', name: id, status: 'active', basis: 'owner-entitled', basisRef: 'Simulated', apiOrigins: [`https://${id}.example`], mediaOrigins: ['https://cdn.example'], contentTypes: ['movie'], updatedAt: AT, ...extra });
const pub = (sequence, providers, o = {}) => Object.fromEntries(C.buildRegistryPublication(JSON.stringify({ schemaVersion: 1, kind: 'lori-provider-registry', sequence, generatedAt: AT, providers }), { generatedAt: AT, sha256, sign: x => ({ scheme: 'test-only', keyId: 't', value: 'TEST-NOT-A-SIGNATURE:' + sha256(x) }), ...o }));
const make = (kv = new MemoryStore(), allowTestSignature = true) => C.createProviderControl({ kv, nowMs: () => Date.parse(AT), trust: { allowTestSignature, anchors: new Map(), sha256 }, build: { apiOrigins: new Set(['https://aaa.example']), mediaOrigins: new Set(['https://cdn.example', 'https://films.example']) } });

// Changed 2026-12-22 (stabilization, permanent lockout): these two tests used to assert that a failed write locked every
// provider for good. The lock itself and every denial are still asserted; what changed is that the same signed
// publication, offered again, releases it.
test('failed commit keeps deny policy in memory, stays locked across a restart, and only a publication that is not older releases it', async () => {
  for (const failAt of [1, 2, 3]) {
    const kv = new MemoryStore(), c = await make(kv);
    await c.accept(pub(1, [p('aaa')]));
    const write = kv.put.bind(kv);
    let writes = 0, full = true;
    kv.put = async (...args) => { if (full && ++writes >= failAt) throw Error('quota'); await write(...args); };
    const deny = pub(2, [p('aaa', { status: 'revoked' })]);
    assert.equal(await c.accept(deny), 'rejected:STORAGE_FAILURE');
    assert.equal(c.blocked('https://aaa.example', 'api'), 'revoked');
    assert.equal(await c.accept(deny), 'rejected:STORAGE_FAILURE');
    assert.equal(c.locked, true);
    const again = await make(kv);
    // Only the last, confirming write failed: the announced record is complete, so the restart finishes the commit.
    if (failAt === 3) { assert.equal(again.status, 'kept'); assert.equal(again.blocked('https://aaa.example', 'api'), 'revoked'); continue; }
    assert.equal(again.status, 'rejected:STORAGE_INVALID');
    assert.equal(again.blocked('https://aaa.example', 'api'), 'disabled');
    assert.equal(again.mediaAllowed(new Set(['https://films.example'])).size, 0);
    assert.equal(await again.accept(pub(1, [])), 'rejected:STORAGE_INVALID', 'older than what was already accepted');
    assert.equal(again.mediaAllowed(new Set(['https://films.example'])).size, 0);
    full = false;
    assert.equal(await again.accept(deny), 'applied'); assert.equal(again.locked, false);
    assert.equal(again.blocked('https://aaa.example', 'api'), 'revoked'); assert.equal(again.blocked('https://films.example', 'media'), null);
    assert.equal((await make(kv)).status, 'kept');
  }
});

test('restart rechecks all signatures, preserves historical revocations and rejects older and divergent registries', async () => {
  const kv = new MemoryStore(), c = await make(kv);
  assert.deepEqual(await Promise.all([c.accept(pub(4, [p('aaa', { status: 'revoked' })])), c.accept(pub(5, []))]), ['applied', 'applied']);
  const again = await make(kv);
  assert.equal(again.blocked('https://aaa.example', 'api'), 'revoked');
  assert.equal(await again.accept(pub(4, [])), 'rejected:ROLLBACK');
  assert.equal(await again.accept(pub(5, [p('aaa')])), 'rejected:REPLAY_CONFLICT');
  assert.equal((await make(kv, false)).status, 'rejected:STORAGE_INVALID');
  const record = await kv.get('providers/registry/record'), history = JSON.parse(record.text);
  history[0]['provider-registry.json'] += ' ';
  const tampered = JSON.stringify(history);
  await kv.put('providers/registry/record', { text: tampered, hash: sha256(tampered) });
  await kv.put('providers/registry/floor', { ...(await kv.get('providers/registry/floor')), hash: sha256(tampered) });
  const bad = await make(kv);
  assert.equal(bad.status, 'rejected:STORAGE_INVALID');
  assert.equal(await bad.accept(pub(6, [p('aaa')])), 'applied', 'a newer signed registry repairs it');
  assert.equal(bad.blocked('https://aaa.example', 'api'), 'revoked', 'and the revocation recorded before stays');
});

test('restart rejects a replaced older snapshot even when its signatures are valid', async () => {
  const kv = new MemoryStore(), c = await make(kv);
  await c.accept(pub(1, [p('aaa')]));
  const old = await kv.get('providers/registry/record');
  await c.accept(pub(2, [p('aaa', { status: 'revoked' })]));
  await kv.put('providers/registry/record', old);
  const again = await make(kv);
  assert.equal(again.status, 'rejected:STORAGE_INVALID');
  assert.equal(again.blocked('https://aaa.example', 'api'), 'disabled');
  assert.equal(await again.accept(pub(1, [p('aaa')])), 'rejected:STORAGE_INVALID');
});

test('quota rejecting all puts withdraws the previous registry, keeps its evidence, and a newer publication repairs it', async () => {
  const kv = new MemoryStore(), c = await make(kv);
  await c.accept(pub(1, [p('aaa')]));
  const evidence = await kv.get('providers/registry/record'), write = kv.put.bind(kv);
  kv.put = async () => { throw Error('quota'); };
  assert.equal(await c.accept(pub(2, [p('aaa', { status: 'revoked' })])), 'rejected:STORAGE_FAILURE');
  assert.deepEqual(await kv.get('providers/registry/record'), evidence);
  assert.equal((await make(kv)).blocked('https://aaa.example', 'api'), 'disabled');
  kv.put = write;
  const again = await make(kv);
  assert.equal(await again.accept(pub(1, [p('aaa')])), 'rejected:STORAGE_INVALID', 'the registry known to be outdated is not enough');
  assert.equal(await again.accept(pub(2, [p('aaa', { status: 'revoked' })])), 'applied');
  assert.equal(again.blocked('https://aaa.example', 'api'), 'revoked');
});

test('startup verifies the original ECDSA signature under current anchors and enforces expiry', async () => {
  const kv = new MemoryStore(), pair = crypto.generateKeyPairSync('ec', { namedCurve: 'prime256v1' });
  const anchors = new Map([['fixture', pair.publicKey.toCryptoKey({ name: 'ECDSA', namedCurve: 'P-256' }, true, ['verify'])]]);
  const expiry = '2026-12-20T00:00:00.000Z';
  const open = now => C.createProviderControl({ kv, nowMs: () => Date.parse(now), trust: { allowTestSignature: false, anchors, sha256 },
    build: { apiOrigins: new Set(['https://aaa.example']), mediaOrigins: new Set() } });
  const signed = pub(7, [p('aaa')], { validUntil: expiry, sign: text => ({
    scheme: 'ecdsa-p256-sha256', keyId: 'fixture',
    value: crypto.sign('sha256', Buffer.from(text), { key: pair.privateKey, dsaEncoding: 'ieee-p1363' }).toString('base64'),
  }) });
  assert.equal(await (await open(AT)).accept(signed), 'applied');
  assert.equal((await open(AT)).status, 'kept');
  const expired = await open(expiry);
  assert.equal(expired.status, 'rejected:EXPIRED');
  assert.equal(expired.blocked('https://aaa.example', 'api'), 'disabled');
  anchors.clear();
  assert.equal((await open(AT)).status, 'rejected:STORAGE_INVALID');
});

test('legacy unsigned data and unavailable storage cannot enable providers', async () => {
  const kv = new MemoryStore();
  await kv.put('providers/registry', { registry: JSON.parse(pub(3, [])['provider-registry.json']), scheme: 'test-only', revoked: [] });
  const legacy = await make(kv);
  assert.equal(legacy.status, 'rejected:STORAGE_INVALID');
  assert.equal(await legacy.accept(pub(9, [])), 'rejected:STORAGE_INVALID', 'nothing authentic to continue from');
  kv.get = async () => { throw Error('unavailable'); };
  const c = await make(kv);
  assert.equal(c.blocked('https://aaa.example', 'api'), 'disabled');
  assert.equal(await c.accept(pub(9, [])), 'rejected:STORAGE_INVALID', 'unreadable is not empty');
});

test('switching off and revoking block the server; the last registry survives a restart; unknown servers are untouched', async () => {
  const kv = new MemoryStore(), c = await make(kv);
  assert.equal(c.blocked('https://aaa.example', 'api'), null);
  assert.equal(await c.accept(pub(1, [p('aaa'), p('bbb')])), 'applied');
  assert.deepEqual(c.rows().map(r => [r.id, r.decision]), [['aaa', 'run'], ['bbb', 'not-in-build']]);
  assert.equal(await c.accept(pub(2, [p('aaa', { status: 'disabled' }), p('bbb', { status: 'revoked' })])), 'applied');
  assert.equal(c.blocked('https://aaa.example', 'api'), 'disabled'); assert.equal(c.blocked('https://bbb.example', 'api'), 'revoked');
  assert.equal(c.blocked('https://other.example', 'api'), null);
  const again = await make(kv); assert.equal(again.status, 'kept'); assert.equal(again.blocked('https://aaa.example', 'api'), 'disabled');
});
test('no rollback, no replay with other content, and a revocation is never undone', async () => {
  const kv = new MemoryStore(), c = await make(kv);
  await c.accept(pub(5, [p('aaa', { status: 'revoked' })]));
  assert.equal(await c.accept(pub(4, [p('aaa')])), 'rejected:ROLLBACK');
  assert.equal(await c.accept(pub(5, [p('aaa')])), 'rejected:REPLAY_CONFLICT');
  assert.equal(await c.accept(pub(6, [p('aaa')])), 'applied');
  assert.equal(c.blocked('https://aaa.example', 'api'), 'revoked'); assert.deepEqual(c.rows().map(r => r.decision), ['revoked']);
  assert.equal(await c.accept(pub(7, [])), 'applied'); assert.equal(c.blocked('https://aaa.example', 'api'), 'revoked');
});
test('a bad signature, another publication, an expired or altered file keep what is in force; test signatures need a Dev build', async () => {
  const c = await make(); await c.accept(pub(1, [p('aaa', { status: 'disabled' })]));
  const bad = pub(2, [p('aaa')]); bad['provider-registry.json'] += ' ';
  assert.match(await c.accept(bad), /^rejected:DIGEST_MISMATCH/);
  assert.equal(await c.accept(pub(2, [p('aaa')], { generatedAt: '2026-12-01T00:00:00.000Z', validUntil: '2026-12-02T00:00:00.000Z' })), 'rejected:EXPIRED');
  assert.equal(c.blocked('https://aaa.example', 'api'), 'disabled'); assert.equal(c.sequence, 1);
  const prod = await make(new MemoryStore(), false); assert.equal(await prod.accept(pub(1, [p('aaa')])), 'rejected:TEST_SIGNATURE_REJECTED');
});
test('media: a catalog provider that is off loses its media servers; an owner source never blocks a shared CDN; nothing is added', async () => {
  const c = await make(), build = new Set(['https://cdn.example', 'https://films.example']);
  await c.accept(pub(1, [p('films', { kind: 'catalog', status: 'disabled', apiOrigins: [], mediaOrigins: ['https://films.example'] }), p('aaa', { status: 'revoked' }), p('extra', { mediaOrigins: ['https://new.example'] })]));
  assert.deepEqual([...c.mediaAllowed(build)], ['https://cdn.example']);
});
