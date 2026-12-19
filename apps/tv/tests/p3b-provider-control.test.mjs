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
