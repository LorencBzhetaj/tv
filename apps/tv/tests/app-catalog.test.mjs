// Integrated catalog service: bundled catalog trust (AC-ADD-5, refinement 7: test keys are never a
// production trust anchor), rights gating (metadata never playable) and the pure SHA-256.
import test from 'node:test';
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import fs from 'node:fs';
import { loadTs } from './ts-load.mjs';
const svc = await loadTs('src/app/catalog-service.ts');
const { sha256Text } = await loadTs('src/util/sha256.ts');
const { buildStaticAddon } = await loadTs('src/publisher/static-addon.ts');
const nodeSha = t => crypto.createHash('sha256').update(t, 'utf8').digest('hex');
const seed = JSON.parse(fs.readFileSync(new URL('../publisher/seeds/lori-archive.seed.json', import.meta.url), 'utf8'));
const publish = (s = seed) => Object.fromEntries(buildStaticAddon(s, { policySequence: 1, generatedAt: '2026-12-03T00:00:00Z', userAddonsAllowed: true, includePending: false, sha256: nodeSha,
  sign: p => ({ scheme: 'test-only', keyId: 'test:unsigned-stub', value: 'TEST-NOT-A-SIGNATURE:' + nodeSha(p) }) }).files);
const trust = (allowTestSignature, origins = ['https://archive.org']) => ({ allowTestSignature, approvedMediaOrigins: new Set(origins), sha256: sha256Text });

test('pure SHA-256 matches node:crypto, including multi-block and non-ASCII input', () => {
  for (const t of ['', 'abc', 'a'.repeat(55), 'a'.repeat(56), 'a'.repeat(64), 'a'.repeat(1000), 'Shqipëri – Amélie ✓']) assert.equal(sha256Text(t), nodeSha(t), JSON.stringify(t.slice(0, 10)));
});

test('production trust rejects the test-only signature; development accepts it', async () => {
  const files = publish();
  assert.deepEqual(await svc.loadBundledCatalog({ files }, trust(false)), { ok: false, reason: 'TEST_SIGNATURE_REJECTED' });
  const dev = await svc.loadBundledCatalog({ files }, trust(true));
  assert.equal(dev.ok, true);
  const control = JSON.parse(files['control.json']);
  const forged = { ...files, 'control.json': JSON.stringify({ ...control, signature: { scheme: 'rsa', keyId: 'x', value: 'y' } }) };
  assert.deepEqual(await svc.loadBundledCatalog({ files: forged }, trust(true)), { ok: false, reason: 'SIGNATURE_UNVERIFIED' }, 'no production verifier yet (DEC-10)');
});

test('tampered, missing or extra files reject the whole catalog', async () => {
  const files = publish();
  const meta = Object.keys(files).find(p => p.startsWith('meta/'));
  assert.match((await svc.loadBundledCatalog({ files: { ...files, [meta]: files[meta].replace('Night', 'Nite') } }, trust(true))).reason, /^DIGEST_MISMATCH/);
  const { [meta]: _, ...missing } = files;
  assert.equal((await svc.loadBundledCatalog({ files: missing }, trust(true))).reason, 'FILE_SET_MISMATCH');
  assert.equal((await svc.loadBundledCatalog({ files: { ...files, 'stream/movie/x.json': '{}' } }, trust(true))).reason, 'FILE_SET_MISMATCH');
  const control = JSON.parse(files['control.json']);
  assert.equal((await svc.loadBundledCatalog({ files: { ...files, 'control.json': JSON.stringify({ ...control, signature: { ...control.signature, value: 'TEST-NOT-A-SIGNATURE:00' } }) } }, trust(true))).reason, 'SIGNATURE_MISMATCH');
});

test('rights-pending titles load as metadata only; approved items play only from approved origins', async () => {
  const pending = await svc.loadBundledCatalog({ files: publish() }, trust(true));
  assert.deepEqual(pending.part.entries.map(e => [e.title, e.availability]).sort(), [['Night of the Living Dead', 'unavailable'], ['Tears of Steel', 'unavailable']]);
  assert.equal(pending.part.entries.find(e => e.title.startsWith('Night')).workKey, 'm:tmdb:10331');
  const approved = structuredClone(seed);
  approved.items[0].rights = { status: 'approved', evidenceRef: 'TEST-FIXTURE-ONLY', license: 'test' };
  const ok = await svc.loadBundledCatalog({ files: publish(approved) }, trust(true));
  const night = ok.part.entries.find(e => e.title.startsWith('Night'));
  assert.equal(night.availability, 'playable');
  const service = svc.createCatalogService([ok.part]);
  const [c] = service.candidates(night.workKey);
  assert.deepEqual(service.laneA(c.catalogSourceId), { eligible: true, reasons: [] });
  assert.equal(service.laneA('addon:other:1').eligible, false);
  const blocked = await svc.loadBundledCatalog({ files: publish(approved) }, trust(true, ['https://example.org']));
  assert.equal(blocked.part.entries.find(e => e.title.startsWith('Night')).availability, 'unavailable', 'origin not in the build allow-list');
  assert.match(blocked.part.report.join(), /ORIGIN_NOT_APPROVED/);
});

test('local clips are playable Lane A entries; service merges parts and searches', () => {
  const part = svc.localClips([{ id: 'lori-test-clip', title: 'LORI Test Clip', description: 'd', year: 2026, genres: ['Test'], uri: 'media/lori-test-clip.mp4' }]);
  const s = svc.createCatalogService([part]);
  assert.equal(s.entries[0].availability, 'playable');
  assert.equal(s.index.search('lori test').hits[0].entry.title, 'LORI Test Clip');
  assert.equal(s.laneA('local:lori-test-clip').eligible, true);
});
