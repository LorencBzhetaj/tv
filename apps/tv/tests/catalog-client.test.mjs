// Dynamic catalog client (DEC-09/DEC-10): pagination, bounded LRU cache, offline fallback to the
// bundled TMDB part, signature rejection and rollback, refresh/polling, revocations, hostile responses.
// The transport calls the real services/catalog-api handler (fake TMDB, ephemeral key): no network.
import test from 'node:test';
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { loadTs, fakeClock } from './ts-load.mjs';
import { createCatalogApi } from '../../../services/catalog-api/src/api.mjs';
import { openBoundedCache } from '../../../services/catalog-api/src/bounded-cache.mjs';
import { createSigner } from '../../../services/catalog-api/src/signer.mjs';
import { fakeTmdb, fakeImages, clock } from '../../../services/catalog-api/tests/fake-tmdb.mjs';
const c = await loadTs('src/content/catalog-client.ts');
const trustTs = await loadTs('src/content/catalog-trust.ts');
const { parseTmdbPart } = await loadTs('src/content/tmdb-part.ts');
const { MemoryStore } = await loadTs('src/storage/kv.ts');

const ORIGIN = 'https://catalog.test';
const sha = s => crypto.createHash('sha256').update(s, 'utf8').digest('hex');
const keys = crypto.generateKeyPairSync('ec', { namedCurve: 'prime256v1' });
const signer = createSigner(keys.privateKey, 'test-ephemeral');
const anchors = new Map([['test-ephemeral', await trustTs.importAnchor(keys.publicKey.export({ format: 'jwk' }))]]);
const bundled = parseTmdbPart({ schema: 1, source: 'tmdb', attribution: [], rows: [{ id: 'trending-movies', keys: ['m:tmdb:1', 'm:tmdb:2'] }, { id: 'popular-series', keys: ['s:tmdb:3'] }], works: [
  { workKey: 'm:tmdb:1', kind: 'movie', title: 'Bundled One', posterUrl: 'media/tmdb/w342-p1.jpg', playable: false },
  { workKey: 'm:tmdb:2', kind: 'movie', title: 'Bundled Two', playable: false },
  { workKey: 's:tmdb:3', kind: 'series', title: 'Bundled Show', playable: false, seasons: [{ number: 1, name: 'S1', episodeCount: 1 }], seasonDetails: [{ number: 1, episodes: [{ number: 1, title: 'Pilot' }] }] }] }).part;

async function setup(o = {}) {
  const t = clock(), tmdb = fakeTmdb(), dir = fs.mkdtempSync(path.join(os.tmpdir(), 'lori-cc-'));
  const api = createCatalogApi({ tmdb: tmdb.client, imageFetch: fakeImages().fetch, cache: await openBoundedCache({ dir: path.join(dir, 'lru'), now: t.now }), now: t.now,
    signer: o.signer === undefined ? signer : o.signer, stateDir: path.join(dir, 'state'), revokedWorkKeys: o.revoked, limiter: () => 0 });
  const net = { offline: false, calls: [], override: null };
  const transport = { async get(p) {
    net.calls.push(p);
    if (net.offline) throw new Error('offline');
    if (net.override) { const r = await net.override(p); if (r) return r; }
    const r = await api.handle({ method: 'GET', url: p, client: 'tv' });
    return { status: r.status, body: r.body.toString('utf8') };
  } };
  const kv = o.kv ?? new MemoryStore();
  const client = c.createCatalogClient({ transport, origin: ORIGIN, kv, nowMs: t.now, fallback: bundled, trust: { allowTestSignature: false, anchors: o.anchors ?? anchors, sha256: sha }, ...(o.client ?? {}) });
  return { client, api, tmdb, net, t, kv, transport };
}
const metadataOnly = entries => entries.every(e => e.availability === 'unavailable' && e.sourceCount === 0 && e.lanes.length === 0 && e.offers.length === 0);

test('pagination: rows, row pages, search, details and seasons from the catalog origin; metadata only', async () => {
  const { client } = await setup();
  const p1 = await client.rows();
  assert.equal(p1.source, 'network'); assert.equal(p1.next, '4');
  assert.deepEqual(p1.rows.map(r => r.id), ['trending-movies', 'trending-series', 'popular-movies', 'popular-series']);
  assert.equal(p1.rows[0].items[0].posterUrl, `${ORIGIN}/v1/image/w342/p1100.jpg`);
  assert.equal((await client.rows('8')).next, '12', '3B rows: 12 standard + 4 genre');
  assert.equal((await client.rows('12')).next, null);
  const page2 = await client.row('trending-movies', '2');
  assert.equal(page2.items[0].workKey, 'm:tmdb:1200'); assert.equal(page2.next, '3');
  assert.equal((await client.row('trending-movies', '3')).next, null);
  const s = await client.search('  Matrix ');
  assert.deepEqual(s.items.map(i => i.workKey), ['m:tmdb:77', 's:tmdb:88']); assert.equal(s.next, '2');
  const m = await client.title('m:tmdb:7');
  assert.equal(m.entry.title, 'Movie 7'); assert.equal(m.extras.trailers[0].key, 'abcDEF123_-'); assert.equal(m.extras.backdropUrl, `${ORIGIN}/v1/image/w780/b7.jpg`);
  const season = await client.season('s:tmdb:5', 1);
  assert.deepEqual(season.season.episodes.map(e => e.title), ['Ep 1', 'Ep 2']); assert.equal(season.source, 'network');
  assert.ok(metadataOnly([...p1.rows.flatMap(r => r.items), ...page2.items, ...s.items, m.entry]), 'metadata never grants playback');
  assert.equal(await client.title('m:tmdb:404'), null);
  assert.equal(c.normalizeQuery(1), null);
  await assert.rejects(client.rows('x'), /BAD_CURSOR/); await assert.rejects(client.row('evil', null), /BAD_ROW/);
  await assert.rejects(client.search('   '), /BAD_QUERY/); await assert.rejects(client.title('m:tmdb:0'), /BAD_KEY/);
});

test('cache: fresh hits avoid the network; bounded LRU evicts the oldest entry; oversize entries are not cached', async () => {
  const { client, net } = await setup({ client: { cacheEntries: 3 } });
  for (const id of [1, 2, 3, 4]) await client.title(`m:tmdb:${id}0`);
  assert.equal(await client.cacheSize(), 3);
  const before = net.calls.length;
  await client.title('m:tmdb:40'); await client.title('m:tmdb:30');
  assert.equal(net.calls.length, before, 'cached titles served locally');
  await client.title('m:tmdb:10');
  assert.equal(net.calls.at(-1), '/v1/title/m:tmdb:10', 'evicted entry refetched');
  assert.equal(await client.cacheSize(), 3);
  const tiny = await setup({ client: { cacheBytes: 4000 } });
  await tiny.client.rows();
  assert.equal(await tiny.client.cacheSize(), 0, 'a rows page larger than a quarter of the budget is not cached');
});

test('offline: stale copies while the network fails, then the bundled TMDB part; network never needed to start', async () => {
  const s = await setup();
  await s.client.title('m:tmdb:7'); await s.client.rows();
  s.t.advance(2 * 86400e3); s.net.offline = true;
  assert.equal((await s.client.title('m:tmdb:7')).source, 'stale');
  assert.equal((await s.client.rows()).source, 'stale');
  s.t.advance(8 * 86400e3);
  const r = await s.client.rows();
  assert.equal(r.source, 'bundled', 'too old (and the control expired): bundle');
  assert.deepEqual(r.rows.map(x => [x.id, x.items.map(i => i.workKey)]), [['trending-movies', ['m:tmdb:1', 'm:tmdb:2']], ['popular-series', ['s:tmdb:3']]]);
  assert.equal((await s.client.title('m:tmdb:1')).source, 'bundled');
  assert.equal(await s.client.title('m:tmdb:7'), null, 'not in the bundle');
  assert.deepEqual((await s.client.season('s:tmdb:3', 1)).season.episodes.map(e => e.title), ['Pilot']);
  assert.deepEqual((await s.client.search('bundled two')).items.map(i => i.workKey), ['m:tmdb:2']);
  const cold = await setup(); cold.net.offline = true;
  assert.equal((await cold.client.rows()).source, 'bundled', 'first start offline');
  assert.equal((await cold.client.checkForUpdate()).status, 'unreachable');
});

test('signatures: unverified, tampered, wrong-key or unsigned feeds are rejected and never unlock network metadata', async () => {
  const noAnchor = await setup({ anchors: new Map() });
  assert.deepEqual(await noAnchor.client.checkForUpdate(), { status: 'rejected', reason: 'SIGNATURE_UNVERIFIED' });
  const r = await noAnchor.client.rows();
  assert.equal(r.source, 'bundled'); assert.ok(!noAnchor.net.calls.some(p => p.startsWith('/v1/rows')), 'no metadata requests without trust');
  const tampered = await setup();
  tampered.net.override = async p => {
    if (p !== '/v1/manifest') return null;
    const real = JSON.parse((await tampered.api.handle({ method: 'GET', url: p })).body.toString('utf8'));
    real.files['catalog.json'] = real.files['catalog.json'].replace(/"contentVersion":"[0-9a-f]+"/, '"contentVersion":"deadbeefdeadbeef"');
    return { status: 200, body: JSON.stringify(real) };
  };
  assert.deepEqual(await tampered.client.checkForUpdate(), { status: 'rejected', reason: 'DIGEST_MISMATCH:catalog.json' });
  const unsigned = await setup({ signer: null });
  assert.equal((await unsigned.client.checkForUpdate()).status, 'unreachable');
  assert.equal((await unsigned.client.rows()).source, 'bundled');
  const junk = await setup();
  junk.net.override = async p => (p === '/v1/manifest' ? { status: 200, body: '{"schema":1,"files":{"control.json":5}}' } : null);
  assert.deepEqual(await junk.client.checkForUpdate(), { status: 'rejected', reason: 'MANIFEST_INVALID' });
});

test('anti-rollback: an older signed feed is refused and the newer verified state is kept; replay is unchanged', async () => {
  const s = await setup();
  const old = (await s.api.handle({ method: 'GET', url: '/v1/manifest' })).body.toString('utf8');
  s.t.advance(2 * 3600e3); s.tmdb.state.version = 1;
  assert.equal((await s.client.checkForUpdate()).status, 'updated');
  assert.equal((await s.client.checkForUpdate()).status, 'unchanged');
  s.net.override = async p => (p === '/v1/manifest' ? { status: 200, body: old } : null);
  assert.deepEqual(await s.client.checkForUpdate(), { status: 'rejected', reason: 'ROLLBACK' });
  s.net.override = null;
  assert.equal((await s.client.rows()).source, 'network', 'still trusted (newer control kept)');
});

test('refresh: a new content version purges cached rows and search; titles stay; polling backs off and recovers', async () => {
  const s = await setup();
  await s.client.rows(); await s.client.title('m:tmdb:7');
  assert.equal((await s.client.rows()).source, 'cache');
  s.t.advance(2 * 3600e3); s.tmdb.state.version = 1;
  await s.api.refresh();
  assert.equal((await s.client.checkForUpdate()).status, 'updated');
  const after = await s.client.rows();
  assert.equal(after.source, 'network'); assert.equal(after.rows[0].items[0].workKey, 'm:tmdb:11100', 'new TMDB lists without a reinstall');
  assert.equal((await s.client.title('m:tmdb:7')).source, 'cache');
  // Polling: fake scheduler. Success waits refreshAfterSec (1800 s); failures back off from 1 min.
  // Real crypto and fs work completes outside the fake clock: let each tick settle before advancing.
  const fc = fakeClock(), p = await setup();
  const settle = async () => { for (let i = 0; i < 100; i++) await new Promise(r => setTimeout(r, 5)); };
  const advance = async ms => { await fc.advance(ms); await settle(); };
  const stop = p.client.startPolling(fc);
  await advance(0);
  const n = () => p.net.calls.filter(x => x === '/v1/manifest').length;
  assert.equal(n(), 1);
  await advance(1799_000); assert.equal(n(), 1);
  p.net.offline = true;
  await advance(1_000); assert.equal(n(), 2);
  await advance(60_000); assert.equal(n(), 3, 'first retry after 1 min');
  await advance(119_000); assert.equal(n(), 3); await advance(1_000); assert.equal(n(), 4, 'then 2 min');
  p.net.offline = false;
  await advance(240_000); assert.equal(n(), 5);
  await advance(1800_000); assert.equal(n(), 6, 'back to the normal interval');
  stop(); await advance(3600_000); assert.equal(n(), 6, 'stopped');
});

test('revocations: signed revoked keys are hidden from rows, titles, seasons and the bundle', async () => {
  const s = await setup({ revoked: ['m:tmdb:1100', 's:tmdb:3', 'm:tmdb:7'] });
  assert.ok(!(await s.client.rows()).rows[0].items.some(i => i.workKey === 'm:tmdb:1100'));
  assert.equal(await s.client.title('m:tmdb:7'), null);
  s.net.offline = true; s.t.advance(30 * 86400e3);
  assert.equal(await s.client.season('s:tmdb:3', 1), null, 'revocation is sticky in the bundle too');
  const b = await s.client.rows();
  assert.equal(b.source, 'bundled'); assert.deepEqual(b.rows.map(r => r.items.map(i => i.workKey)), [['m:tmdb:1', 'm:tmdb:2'], []]);
});

test('hostile catalog responses: playable claims, foreign images, wrong keys, oversize and junk are dropped', async () => {
  const s = await setup();
  const evil = { workKey: 'm:tmdb:9', kind: 'movie', title: 'Evil', playable: true };
  const odd = { workKey: 'm:tmdb:10', kind: 'movie', title: 'Odd\u0000Title', playable: false, posterUrl: 'https://evil.example/x.jpg', backdropUrl: 'w780/../../x.jpg' };
  s.net.override = async p => {
    if (p === '/v1/rows/popular-movies') return { status: 200, body: JSON.stringify({ schema: 1, id: 'popular-movies', title: '<b>x</b>', items: [evil, odd, odd, { workKey: 'x:1' }], next: '../../' }) };
    if (p === '/v1/title/m:tmdb:11') return { status: 200, body: JSON.stringify({ schema: 1, work: { ...odd, workKey: 'm:tmdb:12' } }) };
    if (p === '/v1/title/m:tmdb:13') return { status: 200, body: 'x'.repeat(600 * 1024) };
    if (p === '/v1/title/m:tmdb:14') return { status: 200, body: '<html>' };
    if (p === '/v1/title/s:tmdb:15/season/1?offset=0') return { status: 200, body: JSON.stringify({ schema: 1, season: { seriesKey: 's:tmdb:99', number: 1, revision: 'a'.repeat(64), total: 0, nextOffset: null, episodes: [] } }) };
    return null;
  };
  const row = await s.client.row('popular-movies');
  assert.deepEqual(row.items.map(i => [i.workKey, i.title, i.posterUrl]), [['m:tmdb:10', 'Odd Title', null]]);
  assert.equal(row.next, null); assert.ok(metadataOnly(row.items));
  for (const k of ['m:tmdb:11', 'm:tmdb:13', 'm:tmdb:14']) assert.equal(await s.client.title(k), null, k);
  assert.equal(await s.client.season('s:tmdb:15', 1), null);
  assert.ok(s.client.stats.rejected >= 2);
});

test('images: one origin, allow-listed sizes, bounded prefetch; constructor refuses foreign origins', async () => {
  const { client } = await setup();
  assert.equal(client.imageUrl('w342/abc.jpg'), `${ORIGIN}/v1/image/w342/abc.jpg`);
  assert.equal(client.imageUrl('/abc.jpg', 'w780'), `${ORIGIN}/v1/image/w780/abc.jpg`);
  for (const bad of [['abc.jpg', 'original'], ['../x.jpg'], ['https://image.tmdb.org/t/p/w342/a.jpg'], ['a.svg'], [null]]) assert.equal(client.imageUrl(...bad), null, String(bad));
  const rows = await client.rows();
  const pre = client.prefetchList(rows.rows.flatMap(r => r.items), 100);
  assert.equal(pre.length, c.IMAGE_POLICY.maxPrefetch); assert.ok(pre.every(u => u.startsWith(`${ORIGIN}/v1/image/w342/`)));
  for (const origin of ['http://catalog.test', 'https://catalog.test/path', 'javascript:alert(1)', 'https://*.test'])
    assert.throws(() => c.createCatalogClient({ transport: {}, origin, kv: new MemoryStore(), nowMs: () => 0, trust: { allowTestSignature: false, anchors, sha256: sha } }), /CATALOG_ORIGIN_INVALID/, origin);
});

test('network stays closed: only a loopback PC preview can use the catalog client, and it holds no fetch of its own', () => {
  const src = path.resolve('src');
  const client = fs.readFileSync(path.join(src, 'content/catalog-client.ts'), 'utf8');
  assert.ok(!/\bfetch\s*\(|XMLHttpRequest|WebSocket/.test(client));
  for (const entry of ['main.ts', 'main-home.ts']) assert.ok(!fs.readFileSync(path.join(src, entry), 'utf8').includes('catalog-client'), entry);
  // main-dev.ts creates it only behind the preview define; packaging has no option for it, and a default stage has no trace of it.
  assert.match(fs.readFileSync(path.join(src, 'main-dev.ts'), 'utf8'), /__LORI_CATALOG_SERVICE__ \? createCatalogClient\(/);
  assert.ok(!/catalogService|catalog-service/.test(fs.readFileSync('scripts/package-dev.mjs', 'utf8')));
  assert.match(fs.readFileSync('scripts/build-dev-stage.mjs', 'utf8'), /v\.origin !== PREVIEW_ORIGIN/);
  assert.ok(!fs.readFileSync('Build/dev/app.js', 'utf8').includes('CATALOG_ORIGIN_INVALID'));
});
