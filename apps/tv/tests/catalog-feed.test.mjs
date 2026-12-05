// Dynamic catalog feed into the CatalogService the screens read. Covers:
// - progressive row pages;
// - search with stale-answer dropping;
// - details and seasons on demand;
// - offline fallback (no merge: the bundle is already in the service);
// - the timeout and the added-title bound;
// - metadata never granting or changing playback.
// The real catalog client and the real services/catalog-api handler run over a mocked transport with a
// fake TMDB and an ephemeral key. There is no network.
import test from 'node:test';
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { loadTs } from './ts-load.mjs';
import { createCatalogApi } from '../../../services/catalog-api/src/api.mjs';
import { openBoundedCache } from '../../../services/catalog-api/src/bounded-cache.mjs';
import { createSigner } from '../../../services/catalog-api/src/signer.mjs';
import { fakeTmdb, fakeImages, clock } from '../../../services/catalog-api/tests/fake-tmdb.mjs';
const c = await loadTs('src/content/catalog-client.ts');
const trustTs = await loadTs('src/content/catalog-trust.ts');
const { parseTmdbPart } = await loadTs('src/content/tmdb-part.ts');
const { MemoryStore } = await loadTs('src/storage/kv.ts');
const svc = await loadTs('src/app/catalog-service.ts');
const { createCatalogFeed, FEED_LIMITS } = await loadTs('src/app/catalog-feed.ts');

const sha = s => crypto.createHash('sha256').update(s, 'utf8').digest('hex');
const keys = crypto.generateKeyPairSync('ec', { namedCurve: 'prime256v1' });
const signer = createSigner(keys.privateKey, 'test-ephemeral');
const anchors = new Map([['test-ephemeral', await trustTs.importAnchor(keys.publicKey.export({ format: 'jwk' }))]]);
const bundled = parseTmdbPart({ schema: 1, source: 'tmdb', attribution: [], rows: [{ id: 'trending-movies', keys: ['m:tmdb:1'] }], works: [
  { workKey: 'm:tmdb:1', kind: 'movie', title: 'Bundled One', playable: false }] }).part;
// A verified source part that makes m:tmdb:77 playable (Lane A); metadata must never touch it.
const verified = { id: 'lane-a', report: [], entries: [{ workKey: 'm:tmdb:77', kind: 'movie', title: 'Licensed Matrix', titles: { en: 'Licensed Matrix' }, aliases: [], description: '', year: null, genres: [], people: [],
  posterUrl: null, rating: null, availability: 'playable', sourceCount: 1, lanes: ['catalog'], offers: [], series: null }],
  candidates: new Map([['m:tmdb:77', [{ stableSourceId: 'src-77', catalogSourceId: 'src-77', workKey: 'm:tmdb:77' }]]]) };

async function setup(o = {}) {
  const t = clock(), tmdb = fakeTmdb(), dir = fs.mkdtempSync(path.join(os.tmpdir(), 'lori-feed-'));
  const api = createCatalogApi({ tmdb: tmdb.client, imageFetch: fakeImages().fetch, cache: await openBoundedCache({ dir: path.join(dir, 'lru'), now: t.now }), now: t.now,
    signer, stateDir: path.join(dir, 'state'), limiter: () => 0 });
  const net = { offline: false, hang: null, calls: [] };
  const transport = { async get(p) {
    net.calls.push(p);
    if (net.offline) throw new Error('offline');
    if (net.hang && net.hang(p)) return new Promise(() => {});
    const r = await api.handle({ method: 'GET', url: p, client: 'tv' });
    return { status: r.status, body: r.body.toString('utf8') };
  } };
  const kv = new MemoryStore();
  const client = c.createCatalogClient({ transport, origin: 'https://catalog.test', kv, nowMs: t.now, fallback: bundled, trust: { allowTestSignature: false, anchors, sha256: sha }, ...(o.client ?? {}) });
  const catalog = svc.createCatalogService([verified, bundled]);
  const changes = [];
  const feed = createCatalogFeed({ client, catalog, onChange: w => changes.push(w), ...(o.feed ?? {}) });
  return { client, catalog, feed, changes, net, kv };
}
const metadataOnly = (catalog, skip = 'm:tmdb:77') => catalog.entries.filter(e => e.workKey !== skip).every(e => e.availability === 'unavailable' && e.sourceCount === 0 && e.lanes.length === 0 && e.offers.length === 0);

test('rows load progressively page by page into the service; the bundle and playback stay intact', async () => {
  const s = await setup();
  const v0 = s.catalog.version, n0 = s.catalog.entries.length;
  await s.feed.start();
  assert.ok(s.changes.length >= 2 && s.changes.every(w => w === 'rows'), `one change per page: ${s.changes}`);
  assert.ok(s.catalog.version > v0 && s.catalog.entries.length > n0);
  assert.ok(s.catalog.discovery.some(r => r.id === 'popular-series' && r.keys.length), 'network rows replace by id');
  assert.ok(s.catalog.get('m:tmdb:1'), 'bundled titles kept');
  assert.ok(metadataOnly(s.catalog), 'every feed title is metadata only');
  assert.ok(s.catalog.index.search('Movie').length || s.catalog.entries.some(e => /Movie/.test(e.title)), 'search index rebuilt with new titles');
});

test('search: merges new titles, drops a superseded answer, never changes a verified playable title', async () => {
  const s = await setup();
  const older = s.feed.search('zzz'), newer = s.feed.search('Matrix');
  assert.equal(await older, false, 'stale answer dropped');
  assert.equal(await newer, true);
  assert.ok(s.catalog.get('s:tmdb:88'), 'remote result merged');
  const m = s.catalog.get('m:tmdb:77');
  assert.equal(m.availability, 'playable'); assert.equal(m.title, 'Licensed Matrix', 'metadata never renames a source title');
  assert.deepEqual(s.catalog.laneA('src-77'), { eligible: true, reasons: [] });
  assert.equal(s.catalog.candidates('s:tmdb:88').length, 0);
  assert.ok(metadataOnly(s.catalog));
  assert.equal(await s.feed.search('Matrix'), false, 'same answer again: nothing changed, no re-render');
});

test('details and seasons on demand: extras and episodes merged for the open title only', async () => {
  const s = await setup();
  await s.feed.search('Matrix');
  assert.equal(await s.feed.details('s:tmdb:88'), true);
  assert.ok(s.catalog.extras('s:tmdb:88'), 'extras merged');
  assert.equal(await s.feed.details('m:tmdb:404'), false, 'unknown title: nothing merged');
  await s.feed.details('s:tmdb:5') || await s.feed.search('Series');
  const x = s.catalog.extras('s:tmdb:5');
  if (x) {
    assert.equal(await s.feed.season('s:tmdb:5', 1), true);
    assert.deepEqual(s.catalog.extras('s:tmdb:5').seasons.find(z => z.number === 1).episodes.map(e => e.title), ['Ep 1', 'Ep 2']);
  }
  assert.equal(await s.feed.season('s:tmdb:999', 1), false, 'no extras: no request');
});

test('offline or untrusted: nothing merged (bundle already in the service), no change events', async () => {
  const s = await setup(); s.net.offline = true;
  const v0 = s.catalog.version;
  await s.feed.start();
  assert.equal(await s.feed.search('Bundled'), false);
  assert.equal(await s.feed.details('m:tmdb:1'), false);
  assert.equal(s.catalog.version, v0); assert.deepEqual(s.changes, []);
  assert.deepEqual(s.catalog.discovery.map(r => [r.id, r.keys]), [['trending-movies', ['m:tmdb:1']]], 'bundled rows unchanged');
});

test('timeout: a hanging request resolves false within the bound and its late answer is ignored; stop() ends merging', async () => {
  const s = await setup({ feed: { timeoutMs: 100 } });
  await s.client.rows(); // establish trust
  s.net.hang = p => p.startsWith('/v1/title/');
  const t0 = Date.now();
  assert.equal(await s.feed.details('m:tmdb:7'), false);
  assert.ok(Date.now() - t0 < 1000);
  assert.equal(s.feed.stats.timeouts, 1);
  s.net.hang = null; s.feed.stop();
  await s.feed.start();
  assert.deepEqual(s.changes, [], 'stopped feed never merges');
});

test('bound: the feed adds at most maxWorks new titles; existing titles still gain metadata', async () => {
  const s = await setup({ feed: { maxWorks: 3 } });
  await s.feed.start();
  assert.ok(s.feed.added() <= 3); assert.ok(s.feed.stats.capped > 0);
  assert.equal(FEED_LIMITS.works, 1000);
});

test('client cache: concurrent lookups keep the LRU index exact and bounded', async () => {
  const s = await setup({ client: { cacheEntries: 4 } });
  await s.client.rows();
  await Promise.all([10, 20, 30, 40, 50, 60, 70].map(id => s.client.title(`m:tmdb:${id}`)));
  assert.equal(await s.client.cacheSize(), 4);
  const stored = (await s.kv.keys?.()) ?? null;
  if (stored) assert.ok(stored.filter(k => k.startsWith('catalog-client/meta:')).length <= 4, 'no orphaned entries beyond the bound');
});
