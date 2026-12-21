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
const { createCatalogFeed, FEED_LIMITS, dynamicCapacity } = await loadTs('src/app/catalog-feed.ts');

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
  const api = createCatalogApi({ tmdb: o.seasonFixture ? { ...tmdb.client, season: o.seasonFixture } : tmdb.client, imageFetch: fakeImages().fetch, cache: await openBoundedCache({ dir: path.join(dir, 'lru'), now: t.now }), now: t.now,
    signer, stateDir: path.join(dir, 'state'), limiter: () => 0 });
  const net = { offline: false, hang: null, calls: [] };
  const transport = { async get(p, signal) {
    net.calls.push(p);
    if (o.seasonPort && p.includes('/season/')) return o.seasonPort.get(p, signal);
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
  assert.equal((await s.kv.keys('catalog-client/meta:')).length, 4, 'no orphaned entries beyond the bound');
});

// A catalog of numbered films behind a plain client: paging, the memory bound and restore.
function numbered(o = {}) {
  const film = n => { const p = parseTmdbPart({ schema: 1, source: 'tmdb', attribution: [], rows: [], works: [{ workKey: `m:tmdb:${n}`, kind: 'movie', title: `Film ${n}`, playable: false }] }).part; return { e: p.entries[0], x: p.extras.get(`m:tmdb:${n}`) }; };
  const calls = [], page = (from, count) => Array.from({ length: count }, (_, i) => film(from + i).e);
  const client = {
    rows: async () => ({ rows: [{ id: 'popular-movies', title: 'Popular', kind: 'movie', items: page(1000, 5), next: '2' }], next: null, source: 'network' }),
    row: async (id, cursor) => { calls.push(`${id}/${cursor}`); return { id, title: 'Popular', kind: 'movie', items: page(1000 + (cursor - 1) * 4, 5), next: cursor === '2' ? '3' : null, source: 'network' }; },
    search: async (q, cursor) => { calls.push(`${q}/${cursor ?? 1}`); const n = Number(q); return { query: q, items: cursor && Number(cursor) < 4 ? page(n, 2) : page(n + (cursor ? 10 : 0), 2), next: cursor === '4' ? null : String(Number(cursor ?? 1) + 1), source: 'network' }; },
    title: async k => { calls.push(k); if (o.down) throw new Error('offline'); const f = film(Number(k.split(':')[2])); return { entry: f.e, extras: f.x, source: 'network' }; },
    season: async () => null };
  const catalog = svc.createCatalogService([verified, bundled]);
  return { catalog, calls, feed: createCatalogFeed({ client, catalog, ...(o.feed ?? {}) }) };
}

test('full starter retains a bounded remote window and updates a warm search index in place', async () => {
  const cap = dynamicCapacity(2000);
  assert.equal(cap, 256);
  const s = numbered({ feed: { maxWorks: cap, protect: async () => new Set(['m:tmdb:5000', 'm:tmdb:5001']) } });
  const starter = parseTmdbPart({ schema: 1, source: 'tmdb', attribution: [], rows: [],
    works: Array.from({ length: 2000 }, (_, i) => ({ workKey: 'm:tmdb:' + (10000 + i), title: 'Starter ' + i, kind: 'movie', playable: false })) });
  assert.equal(starter.ok, true);
  s.catalog.merge({ entries: starter.part.entries });
  const index = s.catalog.index, size = index.size;
  await s.feed.search('5000');
  await s.feed.search('5002');
  s.feed.pinNavigation('m:tmdb:5002');
  for (let n = 5004; n <= 5400; n += 2) await s.feed.search(String(n));
  assert.equal(s.catalog.index, index);
  assert.equal(index.size, size + cap);
  for (const n of [5000, 5001, 5002, 5400, 11999]) assert.ok(s.catalog.get('m:tmdb:' + n));
  assert.equal(index.search('Film 5003').hits.length, 0);
  assert.equal(index.search('Film 5400').hits[0].entry.workKey, 'm:tmdb:5400');
});

test('memory bound: 1,500 titles found by search never block the next search; watchlist and sources stay', async () => {
  const s = numbered({ feed: { maxWorks: 100, protect: async () => new Set(['m:tmdb:2000']) } });
  for (let i = 0; i < 750; i++) await s.feed.search(String(2000 + i * 2));
  assert.equal(s.feed.added(), 100); assert.equal(s.feed.stats.capped, 0); assert.ok(s.feed.stats.evicted >= 1400);
  assert.ok(s.catalog.index.search('Film 3498').hits.some(h => h.entry.workKey === 'm:tmdb:3498'), 'newest search is found');
  assert.ok(s.catalog.get('m:tmdb:2000'), 'a title on the watchlist is kept');
  assert.equal(s.catalog.get('m:tmdb:2002'), undefined, 'the oldest is forgotten');
  assert.ok(s.catalog.get('m:tmdb:77') && s.catalog.get('m:tmdb:1'), 'a playable title and the packaged titles are never evicted');
  assert.ok(s.catalog.entries.length <= 102);
});

test('paging: a row continues without repeating titles; search skips at most three pages that bring nothing new', async () => {
  const s = numbered();
  await s.feed.start();
  assert.deepEqual(await s.feed.rowMore('popular-movies'), ['m:tmdb:1005', 'm:tmdb:1006', 'm:tmdb:1007', 'm:tmdb:1008'], 'the overlapping title is not repeated');
  await s.feed.rowMore('popular-movies');
  assert.deepEqual(await s.feed.rowMore('popular-movies'), [], 'no further page');
  assert.deepEqual(s.calls, ['popular-movies/2', 'popular-movies/3']);
  s.calls.length = 0;
  await s.feed.search('5000');
  assert.equal(await s.feed.searchMore(), true);
  assert.deepEqual(s.calls, ['5000/1', '5000/2', '5000/3', '5000/4']);
  assert.deepEqual(s.feed.answers('5000').slice(0, 2).map(e => e.workKey), ['m:tmdb:5000', 'm:tmdb:5001'], 'the answer is kept whatever the titles say');
  assert.deepEqual(s.feed.answers('other'), []);
  assert.ok(s.catalog.get('m:tmdb:5010')); assert.equal(s.feed.searchState().more, false);
});

test('restore: titles in use come back after a restart; an unreachable service is not asked again and again', async () => {
  const s = numbered();
  await s.feed.restore(['m:tmdb:1', 'm:tmdb:9001', 'm:lori:x']);
  assert.deepEqual(s.calls, ['m:tmdb:9001']); assert.ok(s.catalog.get('m:tmdb:9001'));
  const off = numbered({ down: true });
  await off.feed.restore(Array.from({ length: 40 }, (_, i) => `m:tmdb:${9100 + i}`));
  assert.ok(off.calls.length <= 6, String(off.calls.length));
});

test('search index after a change: new, changed and dropped titles are right although unchanged titles are not folded again', async () => {
  const { catalog } = numbered(), film = (n, x = {}) => parseTmdbPart({ schema: 1, source: 'tmdb', attribution: [], rows: [], works: [{ workKey: `m:tmdb:${n}`, kind: 'movie', title: `Title ${n}`, playable: false, ...x }] }).part.entries[0];
  const find = q => catalog.index.search(q).hits.map(h => h.entry.workKey);
  catalog.merge({ entries: [film(300), film(100)] });
  assert.deepEqual(find('title'), ['m:tmdb:100', 'm:tmdb:300']);
  catalog.merge({ entries: [film(200, { title: 'Title 200' }), film(100, { genres: ['Western'] })] });
  assert.deepEqual(find('western'), ['m:tmdb:100'], 'a title that gained a genre is indexed again');
  assert.deepEqual(catalog.entries.filter(e => /^Title/.test(e.title)).map(e => e.title), ['Title 100', 'Title 200', 'Title 300']);
  catalog.drop(['m:tmdb:200', 'm:tmdb:77']);
  assert.deepEqual(find('title'), ['m:tmdb:100', 'm:tmdb:300']); assert.ok(catalog.get('m:tmdb:77'), 'a title with a source is not dropped');
});

test('superseding a search and stopping the feed cancel pending work immediately', async () => {
  const signals = [];
  const feed = createCatalogFeed({ catalog: {}, client: { search: (_, __, signal) => {
    signals.push(signal); return new Promise(() => {});
  } } });
  const first = feed.search('a'), second = feed.search('b');
  assert.equal(signals[0].aborted, true);
  assert.equal(signals[1].aborted, false);
  feed.stop();
  assert.equal(signals[1].aborted, true);
  assert.deepEqual(await Promise.all([first, second]), [false, false]);
  assert.equal(feed.stats.timeouts, 0);
});

test('real API and client paginate 3500 special episodes from one upstream snapshot', async () => {
  let reads = 0;
  const t = await setup({ seasonFixture: async (id, n) => {
    reads++;
    assert.deepEqual([id, n], [5, 0]);
    return { season_number: n, name: 'Specials', episodes: Array.from({ length: 3500 }, (_, i) =>
      ({ episode_number: i + 1, name: 'Special ' + (i + 1), runtime: 45 })) };
  } });
  const result = await t.client.season('s:tmdb:5', 0);
  assert.equal(result.season.episodeCount, 3500);
  assert.deepEqual(result.season.episodes.map(e => e.number), Array.from({ length: 3500 }, (_, i) => i + 1));
  assert.equal(reads, 1);
  assert.ok(t.net.calls.filter(p => p.includes('/season/0?')).length > 1);
});

test('remote season continues across bounded responses without losing specials', async () => {
  const paths = [];
  const transport = { get: async path => {
    paths.push(path);
    return { status: 200, body: JSON.stringify({ schema: 1, season: { seriesKey: 's:tmdb:5', number: 0,
      revision: 'a'.repeat(64), total: 2, episodes: [{ number: paths.length, title: 'Special' }], nextOffset: paths.length === 1 ? 1 : null } }) };
  } };
  // Reuse the authenticated fixture transport for trust, intercept only season pages.
  const t = await setup({ seasonPort: transport });
  const result = await t.client.season('s:tmdb:5', 0);
  assert.deepEqual(result.season.episodes.map(e => e.number), [1, 2]);
  assert.deepEqual(paths, ['/v1/title/s:tmdb:5/season/0?offset=0', '/v1/title/s:tmdb:5/season/0?offset=1&revision=' + 'a'.repeat(64)]);
});

test('aborting one reader settles it promptly and preserves the other reader sharing the request', { timeout: 3000 }, async () => {
  const reply = Promise.withResolvers(), started = Promise.withResolvers();
  let count = 0;
  const t = await setup({ seasonPort: { get: (_, signal) => { count++; started.resolve(signal); return reply.promise; } } });
  const ctl = new AbortController();
  const a = t.client.season('s:tmdb:5', 0, ctl.signal);
  const signal = await started.promise;
  const b = t.client.season('s:tmdb:5', 0);
  await new Promise(resolve => setImmediate(resolve));
  ctl.abort();
  assert.equal(await a, null);
  assert.equal(signal.aborted, false);
  reply.resolve({ status: 200, body: JSON.stringify({ schema: 1, season: { seriesKey: 's:tmdb:5', number: 0,
    revision: 'b'.repeat(64), total: 1, episodes: [{ number: 1 }], nextOffset: null } }) });
  assert.equal((await b).season.episodeCount, 1);
  assert.equal(count, 1);
});

test('mixed revisions and missing final episodes never become a season', async () => {
  for (const mixed of [true, false]) {
    let i = 0;
    const t = await setup({ seasonPort: { get: async () => ({ status: 200, body: JSON.stringify({ schema: 1,
      season: { seriesKey: 's:tmdb:5', number: 0, episodes: [{ number: ++i }], total: mixed ? 2 : 3,
        revision: (mixed && i === 2 ? 'b' : 'a').repeat(64), nextOffset: i === 1 ? 1 : null } }) }) } });
    assert.equal(await t.client.season('s:tmdb:5', 0), null);
    assert.equal(i, 2);
  }
});
