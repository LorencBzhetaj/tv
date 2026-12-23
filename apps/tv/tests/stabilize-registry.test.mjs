// Interruption at every persistence boundary of the provider registry (stabilization 2026-12-22, permanent playback
// lockout). A "cut" loses that write and everything after it, as a power cut does; the next start sees only what was
// committed. Real signatures; simulated providers.
import test from 'node:test';
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import { loadTs } from './ts-load.mjs';
import { fakeIdb } from './fake-idb.mjs';
const C = await loadTs('src/providers/provider-control.ts'), { IndexedDbStore, MemoryStore } = await loadTs('src/storage/kv.ts');
const sha256 = t => crypto.createHash('sha256').update(t, 'utf8').digest('hex'), AT = '2026-12-19T00:00:00.000Z', KEY = 'providers/registry';
const pair = crypto.generateKeyPairSync('ec', { namedCurve: 'prime256v1' }), stranger = crypto.generateKeyPairSync('ec', { namedCurve: 'prime256v1' });
const anchors = new Map([['fixture', pair.publicKey.toCryptoKey({ name: 'ECDSA', namedCurve: 'P-256' }, true, ['verify'])]]);
const p = (id, extra = {}) => ({ id, kind: 'xtream', name: id, status: 'active', basis: 'owner-entitled', basisRef: 'Simulated', apiOrigins: [`https://${id}.example`], mediaOrigins: ['https://cdn.example'], contentTypes: ['movie'], updatedAt: AT, ...extra });
const pub = (sequence, providers, key = pair.privateKey, more = {}) => Object.fromEntries(C.buildRegistryPublication(JSON.stringify({ schemaVersion: 1, kind: 'lori-provider-registry', sequence, generatedAt: AT, providers }), { generatedAt: AT, validUntil: '2027-06-01T00:00:00.000Z', sha256, ...more,
  sign: x => ({ scheme: 'ecdsa-p256-sha256', keyId: 'fixture', value: crypto.sign('sha256', Buffer.from(x), { key, dsaEncoding: 'ieee-p1363' }).toString('base64') }) }));
const make = kv => C.createProviderControl({ kv, nowMs: () => Date.parse(AT), trust: { allowTestSignature: false, anchors, sha256 }, build: { apiOrigins: new Set(['https://aaa.example', 'https://bbb.example']), mediaOrigins: new Set(['https://cdn.example']) } });
const V1 = pub(1, [p('aaa'), p('bbb')]), V2 = pub(2, [p('aaa', { status: 'revoked' }), p('bbb')]), V3 = pub(3, [p('bbb')]);
const user = { 'profiles:list': [{ id: 'default', name: 'LORI', kids: false }], 'profiles:active': 'default', 'progress/default/m:tmdb:1': { positionMs: 5 } };
const kept = idb => { for (const [k, v] of Object.entries(user)) assert.deepEqual(idb.data.get(k), v, k); };
/** Accepts `files` and cuts the power at write number `at` (0-based). Returns how many writes were committed. */
async function cutAt(idb, files, at) {
  const c = await make(new IndexedDbStore(idb)); let n = 0; idb.writes = [];
  idb.fault = mode => (mode === 'readwrite' && n++ === at ? 'cut' : undefined);
  await Promise.race([c.accept(files), new Promise(r => setTimeout(r, 60))]);
  return idb.writes.length;
}

test('power cut at every write of a first registry and of an update: the next start plays again, and the revocation holds', async () => {
  let boundaries = 0;
  for (const [before, next] of [[null, V1], [V1, V2], [V2, V3]]) {
    for (let at = 0; ; at++) {
      const idb = fakeIdb(user);
      if (before) for (const f of before === V2 ? [V1, V2] : [before]) assert.equal(await (await make(new IndexedDbStore(idb))).accept(f), 'applied');
      const done = await cutAt(idb, next, at);
      if (!idb.dead) { assert.equal(done, at, 'every write was tried'); break; }
      boundaries++; idb.restart();
      const again = await make(new IndexedDbStore(idb));
      const revokedBefore = before === V2, held = again.blocked('https://aaa.example', 'api');
      if (revokedBefore) assert.notEqual(held, null, `cut ${at}: a revoked provider is never open, not even before the repair`);
      const status = await again.accept(next);
      assert.equal(status, 'applied', `cut ${at}`); assert.equal(again.locked, false);
      assert.equal(again.blocked('https://bbb.example', 'api'), null, 'other providers play again');
      assert.equal(again.blocked('https://aaa.example', 'api'), next === V1 ? null : 'revoked');
      const third = await make(new IndexedDbStore(idb)); assert.equal(third.status, 'kept'); assert.equal(third.sequence, JSON.parse(next['provider-registry.json']).sequence);
      assert.equal(await third.accept(V1), next === V1 ? 'applied' : 'rejected:ROLLBACK');
      kept(idb);
    }
  }
  assert.equal(boundaries, 9, 'three writes for each of three commits');
});

test('power cut during the repair itself, repeatedly: still repairable', async () => {
  const idb = fakeIdb(user);
  await (await make(new IndexedDbStore(idb))).accept(V1);
  for (const at of [0, 1, 2, 1, 0, 2]) { await cutAt(idb, V2, at); idb.restart(); assert.notEqual((await make(new IndexedDbStore(idb))).status, 'none'); }
  const c = await make(new IndexedDbStore(idb)); assert.equal(await c.accept(V2), 'applied'); assert.equal(c.blocked('https://aaa.example', 'api'), 'revoked'); assert.equal(c.blocked('https://bbb.example', 'api'), null); kept(idb);
});

/** Exactly the two writes the app made before 2026-12-22. */
const legacy = async (kv, chain, marker) => { if (chain) await kv.put(KEY, JSON.stringify(chain)); if (marker) await kv.put(`${KEY}/commit`, marker); };
test('a TV already locked by the earlier version is released by the publication that was being written, or by a newer one it had noted', async () => {
  for (const [name, chain, marker, offer, result] of [
    ['cut between marker and text', [V1], sha256(JSON.stringify([V2])), V2, 'applied'],
    ['cut before any text existed', null, sha256(JSON.stringify([V1])), V1, 'applied'],
    ['another publication cannot prove it', [V1], sha256(JSON.stringify([V2])), V3, 'rejected:STORAGE_INVALID'],
    ['the older one again', [V1], sha256(JSON.stringify([V2])), V1, 'rejected:STORAGE_INVALID'],
    ['noted as incomplete, newer offered', [V1], 'INCOMPLETE', V2, 'applied'],
    ['noted as incomplete, same offered', [V1], 'INCOMPLETE', V1, 'rejected:STORAGE_INVALID'],
    ['not authentic', [{ ...V1, 'provider-registry.json': V1['provider-registry.json'] + ' ' }], sha256('x'), V3, 'rejected:STORAGE_INVALID'],
  ]) {
    const kv = new MemoryStore(); await legacy(kv, chain, marker);
    const c = await make(kv); assert.equal(c.locked, true, name); assert.equal(c.blocked('https://bbb.example', 'api'), 'disabled', name);
    assert.equal(await c.accept(offer), result, name);
    assert.equal(c.blocked('https://bbb.example', 'api'), result === 'applied' ? null : 'disabled', name);
  }
});

test('a healthy registry of the earlier version is carried over, also when the power goes while doing so', async () => {
  for (const at of [0, 1, 2, 9]) {
    const idb = fakeIdb(), kv = new IndexedDbStore(idb), chain = [V2, V3];
    await legacy(kv, chain, sha256(JSON.stringify(chain)));
    let n = 0; idb.fault = mode => (mode === 'readwrite' && n++ === at ? 'cut' : undefined);
    await Promise.race([make(new IndexedDbStore(idb)), new Promise(r => setTimeout(r, 60))]);
    idb.restart();
    const c = await make(new IndexedDbStore(idb)); assert.equal(c.status, 'kept', `cut ${at}`); assert.equal(c.sequence, 3);
    assert.equal(c.blocked('https://aaa.example', 'api'), 'revoked'); assert.equal(c.blocked('https://bbb.example', 'api'), null);
  }
});

test('damage to either stored part: denials survive, a forged or expired or older publication does not release the lock', async () => {
  for (const damage of [idb => idb.data.delete(`${KEY}/record`), idb => { idb.data.get(`${KEY}/record`).text = 'x'; }, idb => { idb.data.set(`${KEY}/record`, null); }, idb => { idb.data.set(`${KEY}/record`, 7); }]) {
    const idb = fakeIdb(), c = await make(new IndexedDbStore(idb)); await c.accept(V1); await c.accept(V2); damage(idb);
    const again = await make(new IndexedDbStore(idb)); assert.equal(again.locked, true);
    for (const bad of [V1, pub(9, [p('aaa')], stranger.privateKey), pub(9, [p('aaa')], pair.privateKey, { validUntil: '2026-12-01T00:00:00.000Z' }), {}]) assert.equal(await again.accept(bad), 'rejected:STORAGE_INVALID');
    assert.equal(again.blocked('https://bbb.example', 'api'), 'disabled');
    assert.equal(await again.accept(V3), 'applied');
    assert.equal(again.blocked('https://aaa.example', 'api'), 'revoked', 'V3 no longer names the provider; the stored denial still counts');
    assert.equal((await make(new IndexedDbStore(idb))).blocked('https://aaa.example', 'api'), 'revoked');
  }
  const idb = fakeIdb(), c = await make(new IndexedDbStore(idb)); await c.accept(V2); idb.data.set(`${KEY}/floor`, { sequence: 'x' });
  const again = await make(new IndexedDbStore(idb)); assert.equal(await again.accept(V3), 'rejected:STORAGE_INVALID', 'a damaged floor cannot say what is missing'); assert.equal(again.locked, true);
});

test('a database that fails to answer is not treated as empty, and works again in the same session once it answers', async () => {
  const idb = fakeIdb(), first = await make(new IndexedDbStore(idb)); await first.accept(V2);
  idb.fault = () => 'fail';
  const c = await make(new IndexedDbStore(idb)); assert.equal(c.locked, true); assert.equal(await c.accept(V2), 'rejected:STORAGE_INVALID');
  idb.fault = () => undefined;
  assert.equal(await c.accept(V2), 'applied'); assert.equal(c.blocked('https://aaa.example', 'api'), 'revoked'); assert.equal(c.blocked('https://bbb.example', 'api'), null);
});
