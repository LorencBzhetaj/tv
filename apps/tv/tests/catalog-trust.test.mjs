// M8 / DEC-10 prerequisite: ECDSA P-256 catalog signatures (TV probe 2026-12-03: ECDSA works, Ed25519
// NotSupported), expiry, anti-rollback, sticky revocation and last-known-good. Production has no
// anchor, so a production signature is refused until a key is approved; a test key is never an anchor.
import test from 'node:test';
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { loadTs } from './ts-load.mjs';
const t = await loadTs('src/content/catalog-trust.ts');
const svc = await loadTs('src/app/catalog-service.ts');
const { MemoryStore } = await loadTs('src/storage/kv.ts');
const { buildStaticAddon } = await loadTs('src/publisher/static-addon.ts');
const sha = s => crypto.createHash('sha256').update(s, 'utf8').digest('hex');
const seed = JSON.parse(fs.readFileSync(new URL('../publisher/seeds/lori-archive.seed.json', import.meta.url), 'utf8'));
const approvedSeed = { ...seed, items: seed.items.map((it, i) => (i === 0 ? { ...it, rights: { ...it.rights, status: 'approved', evidenceRef: 'test-fixture' } } : it)) };
const { privateKey, publicKey } = crypto.generateKeyPairSync('ec', { namedCurve: 'prime256v1' });
const other = crypto.generateKeyPairSync('ec', { namedCurve: 'prime256v1' });
const ecSign = (key, id = 'lori-2026-a') => p => ({ scheme: 'ecdsa-p256-sha256', keyId: id, value: crypto.sign('sha256', Buffer.from(p), { key, dsaEncoding: 'ieee-p1363' }).toString('base64') });
const pub = (o = {}) => Object.fromEntries(buildStaticAddon(o.seed ?? approvedSeed, { policySequence: o.seq ?? 2, generatedAt: o.gen ?? '2026-12-03T00:00:00Z', validUntil: 'validUntil' in o ? o.validUntil : '2026-12-17T00:00:00Z',
  revokedSourceIds: o.revoke ?? [], userAddonsAllowed: true, includePending: false, sha256: sha, sign: o.sign ?? ecSign(privateKey) }).files);
const anchors = async (k = publicKey) => new Map([['lori-2026-a', await t.importAnchor(k.export({ format: 'jwk' }))]]);
const trust = async (o = {}) => ({ allowTestSignature: false, anchors: o.anchors ?? await anchors(), sha256: sha });

test('ECDSA P-256: valid signature accepted; wrong key, unknown keyId, tampered payload or file refused', async () => {
  const ok = await t.verifyPublication(pub(), await trust());
  assert.equal(ok.ok, true); assert.equal(ok.control.scheme, 'ecdsa-p256-sha256'); assert.equal(ok.control.sequence, 2);
  assert.equal((await t.verifyPublication(pub(), await trust({ anchors: await anchors(other.publicKey) }))).reason, 'SIGNATURE_MISMATCH');
  assert.equal((await t.verifyPublication(pub({ sign: ecSign(privateKey, 'unknown') }), await trust())).reason, 'SIGNATURE_UNVERIFIED');
  assert.equal((await t.verifyPublication(pub(), { ...(await trust()), anchors: new Map() })).reason, 'SIGNATURE_UNVERIFIED', 'production without an approved anchor');
  const files = pub(), c = JSON.parse(files['control.json']);
  const forged = { ...files, 'control.json': JSON.stringify({ ...c, payload: c.payload.replace('"policySequence":2', '"policySequence":9') }) };
  assert.equal((await t.verifyPublication(forged, await trust())).reason, 'SIGNATURE_MISMATCH');
  const meta = Object.keys(files).find(k => k.startsWith('meta/'));
  assert.match((await t.verifyPublication({ ...files, [meta]: files[meta] + ' ' }, await trust())).reason, /^DIGEST_MISMATCH/);
});

test('policy: production signature needs an expiry; test signature refused without dev trust; anchors are public keys only', async () => {
  assert.equal((await t.verifyPublication(pub({ validUntil: undefined }), await trust())).reason, 'EXPIRY_REQUIRED');
  const testSigned = pub({ sign: p => ({ scheme: 'test-only', keyId: 'test:unsigned-stub', value: 'TEST-NOT-A-SIGNATURE:' + sha(p) }) });
  assert.equal((await t.verifyPublication(testSigned, await trust())).reason, 'TEST_SIGNATURE_REJECTED');
  await assert.rejects(t.importAnchor(privateKey.export({ format: 'jwk' })), /ANCHOR_INVALID/);
  await assert.rejects(t.importAnchor({ kty: 'EC', crv: 'P-384', x: 'a', y: 'b' }), /ANCHOR_INVALID/);
});

test('cache: expiry, not-yet-valid, rollback, replay conflict, sticky revocation, last-known-good', async () => {
  let now = Date.parse('2026-12-05T00:00:00Z');
  const cache = t.createCatalogCache({ kv: new MemoryStore(), addonId: approvedSeed.addonId, nowMs: () => now });
  const v = async o => (await t.verifyPublication(pub(o), await trust())).control;
  const first = await cache.accept(pub({ revoke: ['lori-archive:a'] }), await v({ revoke: ['lori-archive:a'] }));
  assert.equal(first.ok, true);
  assert.equal((await cache.accept(pub({ seq: 1 }), await v({ seq: 1 }))).reason, 'ROLLBACK');
  assert.equal((await cache.accept(pub({ revoke: ['x'] }), await v({ revoke: ['x'] }))).reason, 'REPLAY_CONFLICT');
  assert.equal((await cache.accept(pub(), await v({ revoke: ['lori-archive:a'] }))).ok, true, 'same publication again is fine');
  assert.equal((await cache.accept(pub({ seq: 3, gen: '2026-12-09T00:00:00Z' }), await v({ seq: 3, gen: '2026-12-09T00:00:00Z' }))).reason, 'NOT_YET_VALID');
  const newer = await cache.accept(pub({ seq: 3 }), await v({ seq: 3 }));
  assert.deepEqual([...newer.revoked], ['lori-archive:a'], 'a later publication cannot un-revoke');
  assert.equal((await cache.lastKnownGood()).sequence, 3);
  now = Date.parse('2026-12-17T00:00:00Z');
  assert.equal(await cache.lastKnownGood(), null, 'expired LKG is not served');
  assert.equal((await cache.accept(pub({ seq: 4 }), await v({ seq: 4 }))).reason, 'EXPIRED');
  assert.deepEqual([...await cache.revoked()], ['lori-archive:a']);
});

test('loader: revoked sources are dropped (title becomes metadata-only); production anchors load real signatures', async () => {
  const origins = new Set(approvedSeed.mediaOrigins);
  const files = pub();
  const ok = await svc.loadBundledCatalog({ files }, { allowTestSignature: false, approvedMediaOrigins: origins, sha256: sha, anchors: await anchors() });
  assert.equal(ok.ok, true);
  const [workKey, list] = [...ok.part.candidates][0];
  const revokedId = list[0].stableSourceId;
  const r = await svc.loadBundledCatalog({ files }, { allowTestSignature: false, approvedMediaOrigins: origins, sha256: sha, anchors: await anchors(), revoked: new Set([revokedId]) });
  assert.equal(r.part.candidates.has(workKey) && r.part.candidates.get(workKey).some(c => c.stableSourceId === revokedId), false);
  assert.ok(r.part.report.some(l => /REVOKED/.test(l)));
});

test('publish-addon CLI: signs with an external key, refuses keys in the repo and pending items', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'lori-sign-'));
  try {
    const keyFile = path.join(dir, 'k.pem'); fs.writeFileSync(keyFile, privateKey.export({ format: 'pem', type: 'pkcs8' }));
    const run = (...a) => spawnSync(process.execPath, ['scripts/publish-addon.mjs', '--seed', 'publisher/seeds/lori-archive.seed.json', ...a], { encoding: 'utf8' });
    const good = run('--out', path.join(dir, 'out'), '--sequence', '2', '--valid-days', '14', '--sign-key', keyFile, '--key-id', 'lori-2026-a');
    assert.equal(good.status, 0, good.stderr);
    const control = JSON.parse(fs.readFileSync(path.join(dir, 'out', 'control.json'), 'utf8'));
    assert.equal(control.signature.scheme, 'ecdsa-p256-sha256');
    assert.ok(crypto.verify('sha256', Buffer.from(control.payload), { key: publicKey, dsaEncoding: 'ieee-p1363' }, Buffer.from(control.signature.value, 'base64')));
    assert.match(JSON.parse(control.payload).validUntil, /Z$/);
    assert.notEqual(run('--out', path.join(dir, 'o2'), '--valid-days', '14', '--sign-key', keyFile, '--key-id', 'k', '--include-pending').status, 0);
    assert.notEqual(run('--out', path.join(dir, 'o3'), '--sign-key', keyFile, '--key-id', 'k').status, 0, 'expiry required');
    assert.match(run('--out', path.join(dir, 'o4'), '--valid-days', '1', '--sign-key', 'package.json', '--key-id', 'k').stderr, /inside the repository/);
  } finally { fs.rmSync(dir, { recursive: true, force: true }); }
});

test('DEC-10 candidate anchor: public part only, imports as P-256, not wired into any build until final approval', async () => {
  const a = JSON.parse(fs.readFileSync(new URL('../trust/catalog-anchor-candidate.json', import.meta.url), 'utf8'));
  assert.deepEqual(Object.keys(a.jwk).sort(), ['crv', 'kty', 'x', 'y']);
  assert.match(a.status, /NOT a production trust anchor/);
  await t.importAnchor(a.jwk);
  const walk = d => fs.readdirSync(d, { withFileTypes: true }).flatMap(e => e.isDirectory() ? walk(path.join(d, e.name)) : [path.join(d, e.name)]);
  for (const f of [...walk(path.resolve('src')), ...walk(path.resolve('scripts'))]) assert.ok(!fs.readFileSync(f, 'utf8').includes(a.jwk.x), f);
  for (const stageJs of ['Build/package/app.js', 'Build/dev/app.js']) if (fs.existsSync(stageJs)) assert.ok(!fs.readFileSync(stageJs, 'utf8').includes(a.jwk.x), stageJs);
});

test('attribution: carried in the signed control and exposed by the catalog service; malformed refused', async () => {
  const notice = 'This product uses the TMDB API but is not endorsed or certified by TMDB.';
  const files = Object.fromEntries(buildStaticAddon(approvedSeed, { policySequence: 2, generatedAt: '2026-12-03T00:00:00Z', validUntil: '2026-12-17T00:00:00Z', attribution: [notice], userAddonsAllowed: true, includePending: false, sha256: sha, sign: ecSign(privateKey) }).files);
  const r = await svc.loadBundledCatalog({ files }, { allowTestSignature: false, approvedMediaOrigins: new Set(approvedSeed.mediaOrigins), sha256: sha, anchors: await anchors() });
  assert.deepEqual(r.part.attribution, [notice]);
  assert.deepEqual(svc.createCatalogService([r.part]).attributions, [notice]);
  const bad = Object.fromEntries(buildStaticAddon(approvedSeed, { policySequence: 2, generatedAt: '2026-12-03T00:00:00Z', validUntil: '2026-12-17T00:00:00Z', attribution: ['<script>'], userAddonsAllowed: true, includePending: false, sha256: sha, sign: ecSign(privateKey) }).files);
  assert.equal((await t.verifyPublication(bad, await trust())).reason, 'CONTROL_INVALID');
});
