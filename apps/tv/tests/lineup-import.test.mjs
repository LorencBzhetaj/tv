// Signed live lineup on the TV: verification (DEC-10 format, same anchors as catalogs), strict parsing,
// anti-rollback/expiry, join with the TV's own streams, Manager merge decisions applied by the live
// service. Also: series/episode support in the static add-on publisher. Host-only, no network.
import test from 'node:test';
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import { loadTs } from './ts-load.mjs';
const L = await loadTs('src/live/lineup.ts');
const trustTs = await loadTs('src/content/catalog-trust.ts');
const ls = await loadTs('src/live/live-service.ts');
const { buildStaticAddon } = await loadTs('src/publisher/static-addon.ts');

const sha = s => crypto.createHash('sha256').update(s, 'utf8').digest('hex');
const keys = crypto.generateKeyPairSync('ec', { namedCurve: 'prime256v1' });
const sign = payload => ({ scheme: 'ecdsa-p256-sha256', keyId: 'lineup-test', value: crypto.sign('sha256', Buffer.from(payload, 'utf8'), { key: keys.privateKey, dsaEncoding: 'ieee-p1363' }).toString('base64') });
const testSign = payload => ({ scheme: 'test-only', keyId: 'test:unsigned-stub', value: 'TEST-NOT-A-SIGNATURE:' + sha(payload) });
const anchors = new Map([['lineup-test', await trustTs.importAnchor(keys.publicKey.export({ format: 'jwk' }))]]);
const prod = { allowTestSignature: false, anchors, sha256: sha }, dev = { allowTestSignature: true, anchors: new Map(), sha256: sha };
const NOW = Date.parse('2026-12-05T12:00:00Z');
const GEN = '2026-12-05T11:00:00.000Z', UNTIL = '2026-12-19T11:00:00.000Z';

const LINEUP = JSON.stringify({ schemaVersion: 2, kind: 'lori-live-lineup', generatedAt: GEN, note: 'Metadata only.',
  merges: [{ head: 'ch_s1hd', members: ['ch_s1fhd', 'ch_s1p1', 'ch_ghost'] }], unmerged: ['ch_news'],
  sources: [{ id: 'src_1', name: 'My list', kind: 'm3u-file' }], categories: [{ id: 'cat_sport', names: { en: 'Sport', sq: 'Sport' }, order: 1 }],
  channels: [
    { id: 'ch_news', sourceId: 'src_1', number: 1, name: 'News 24', group: 'News', categoryId: null, epgId: 'news24.x', logo: 'https://logos.example/n.png' },
    { id: 'ch_s1hd', sourceId: 'src_1', number: 2, name: 'Sport 1 HD', group: 'Sport', categoryId: 'cat_sport', epgId: null, logo: null },
    { id: 'ch_s1fhd', sourceId: 'src_1', number: null, name: 'Sport 1 FHD', group: 'Sport', categoryId: 'cat_sport', epgId: null, logo: null },
    { id: 'ch_s1p1', sourceId: 'src_1', number: 3, name: 'Sport 1 +1', group: 'Sport', categoryId: 'cat_sport', epgId: null, logo: null },
    { id: 'ch_nostream', sourceId: 'src_1', number: 4, name: 'Removed', group: null, categoryId: null, epgId: null, logo: null },
  ] });
const files = (text = LINEUP, o = {}) => Object.fromEntries(L.buildLineupPublication(text, { sequence: o.sequence ?? 5, generatedAt: GEN, validUntil: o.validUntil ?? UNTIL, sha256: sha, sign: o.sign ?? sign }));

test('signed lineup verifies, parses and joins with TV-held streams; Manager merges applied by the live service', async () => {
  const r = await L.importLineup(files(), prod, { nowMs: NOW });
  assert.ok(r.ok, r.reason); assert.equal(r.control.sequence, 5);
  assert.deepEqual([...r.lineup.manual.merges], [{ head: 'ch_s1hd', members: ['ch_s1fhd', 'ch_s1p1'] }], 'unknown member dropped, never guessed');
  const streams = { ch_news: 'https://ok.test/news', ch_s1hd: 'https://ok.test/s1hd', ch_s1fhd: 'https://ok.test/s1fhd', ch_s1p1: 'https://ok.test/s1p1' };
  const j = L.joinLineup(r.lineup, c => streams[c.id] ?? null);
  assert.deepEqual(j.channels.map(c => c.id), ['ch_news', 'ch_s1hd', 'ch_s1p1', 'ch_s1fhd'], 'by number, unnumbered last; no stream → left out');
  assert.equal(j.channels[0].tvgId, 'news24.x', 'Manager guide id becomes the tvg-id');
  assert.equal(j.channels[1].group, 'Sport');
  const svc = ls.createLiveService({ channels: j.channels, playable: u => u.startsWith('https://ok.test/'), origin: 'user', merge: { manual: j.manual }, nowMs: NOW });
  assert.deepEqual(svc.channels().map(c => [c.id, c.variants.length, c.manual]), [['ch_news', 1, false], ['ch_s1hd', 3, true]]);
});

test('lineup trust: test-only refused in production, accepted in dev; tamper, wrong addon, expiry and rollback refused', async () => {
  assert.equal((await L.importLineup(files(LINEUP, { sign: testSign }), prod, { nowMs: NOW })).reason, 'TEST_SIGNATURE_REJECTED');
  assert.ok((await L.importLineup(files(LINEUP, { sign: testSign }), dev, { nowMs: NOW })).ok);
  const t = files(); t['live-lineup.json'] = t['live-lineup.json'].replace('News 24', 'News 25');
  assert.match((await L.importLineup(t, prod, { nowMs: NOW })).reason, /^DIGEST_MISMATCH/);
  assert.equal((await L.importLineup(files(), prod, { nowMs: Date.parse(UNTIL) + 1 })).reason, 'EXPIRED');
  assert.equal((await L.importLineup(files(), prod, { nowMs: NOW, lastSequence: 6 })).reason, 'ROLLBACK');
  assert.ok((await L.importLineup(files(), prod, { nowMs: NOW, lastSequence: 5 })).ok, 'same sequence is fine');
  // A catalog publication signed with the same key is not a lineup.
  const cat = buildStaticAddon({ addonId: 'lori-archive', name: 'A', version: '1.0.0', description: '', mediaOrigins: ['https://archive.example'], items: [] },
    { policySequence: 1, generatedAt: GEN, validUntil: UNTIL, userAddonsAllowed: false, includePending: false, sha256: sha, sign });
  assert.equal((await L.importLineup(Object.fromEntries(cat.files), prod, { nowMs: NOW })).reason, 'ADDON_MISMATCH');
});

test('lineup parsing is strict and bounded; the signer refuses stream URLs', () => {
  for (const bad of ['nope', JSON.stringify({ kind: 'x' }), JSON.stringify({ kind: 'lori-live-lineup', schemaVersion: 2, channels: [{ id: '../x', sourceId: 's', name: 'A' }] }),
    JSON.stringify({ kind: 'lori-live-lineup', schemaVersion: 2, channels: [{ id: 'a', sourceId: 's', name: 'A\u0000' }] })]) assert.equal(L.parseLineup(bad).ok, false, bad);
  const withUrl = LINEUP.replace('"note":"Metadata only."', '"note":"https://cdn.example/live.m3u8"');
  assert.throws(() => files(withUrl), /LINEUP_CONTAINS_URL/);
});

test('publisher: series with episodes; streams only for approved episodes with a profiled source; movies unchanged', () => {
  const seed = { addonId: 'lori-archive', name: 'Archive', version: '1.0.0', description: '', mediaOrigins: ['https://archive.example'], items: [
    { providerRecordId: 'show-1', tmdb: null, imdb: null, type: 'series', title: 'Old Show', year: 1955, description: '', genres: [], poster: null, sources: [],
      episodes: [{ season: 1, episode: 1, title: 'Pilot', sources: [{ url: 'https://archive.example/s1e1.mp4', quality: null }] }, { season: 1, episode: 2, title: '', sources: [{ url: 'https://evil.example/e.mp4', quality: null }] }, { season: 1, episode: 3, title: 'Later', sources: [] }],
      rights: { status: 'approved', evidenceRef: 'lori-manager:x:y', license: 'Public domain' } },
    { providerRecordId: 'film-1', tmdb: null, imdb: null, type: 'movie', title: 'Old Film', year: 1950, description: '', genres: [], poster: null, sources: [{ url: 'https://archive.example/f.mp4', quality: null }],
      rights: { status: 'approved', evidenceRef: 'lori-manager:x:y', license: 'Public domain' } },
  ] };
  const r = buildStaticAddon(seed, { policySequence: 1, generatedAt: GEN, userAddonsAllowed: false, includePending: false, sha256: sha, sign: testSign });
  const meta = JSON.parse(r.files.get('meta/series/lori%3Ashow-1.json')).meta;
  assert.deepEqual(meta.videos.map(v => [v.id, v.title]), [['lori:show-1:1:1', 'Pilot'], ['lori:show-1:1:2', 'S1E2'], ['lori:show-1:1:3', 'Later']]);
  assert.ok(r.files.has('stream/series/lori%3Ashow-1%3A1%3A1.json'));
  assert.ok(!r.files.has('stream/series/lori%3Ashow-1%3A1%3A2.json'), 'foreign origin never published');
  assert.deepEqual(r.report.metadataOnly.map(x => x.reason), ['ORIGIN', 'NO_SOURCES']);
  assert.deepEqual(r.report.published, ['lori:show-1:1:1', 'lori:film-1']);
  const manifest = JSON.parse(r.files.get('manifest.json'));
  assert.deepEqual(manifest.types, ['movie', 'series']); assert.equal(manifest.catalogs.length, 2);
  assert.ok(r.files.has('catalog/series/lori-archive.json'));
  const movieOnly = buildStaticAddon({ ...seed, items: [seed.items[1]] }, { policySequence: 1, generatedAt: GEN, userAddonsAllowed: false, includePending: false, sha256: sha, sign: testSign });
  assert.deepEqual(JSON.parse(movieOnly.files.get('manifest.json')).types, ['movie'], 'movie-only publications are unchanged');
});
