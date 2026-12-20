// LORI catalog API: discovery, pagination, search, details, image proxy, stale-while-error, input
// validation (no open proxy / SSRF), signed update feed in the TV's format, background refresh and the
// node:http wrapper. Fake TMDB only; ephemeral signing keys only.
import test from 'node:test';
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { createCatalogApi, clientLimiter, fitEpisodes, normalizeQuery, ADDON_ID } from '../src/api.mjs';
import { openBoundedCache } from '../src/bounded-cache.mjs';
import { createSigner, loadSigner } from '../src/signer.mjs';
import { serve, loadConfig } from '../src/server.mjs';
import { fakeTmdb, fakeImages, clock, JPEG, TOKEN } from './fake-tmdb.mjs';
import { loadTs } from '../../../apps/tv/tests/ts-load.mjs';

const tmp = () => fs.mkdtempSync(path.join(os.tmpdir(), 'lori-catalog-api-'));
const ephemeral = (id = 'test-ephemeral') => { const { privateKey, publicKey } = crypto.generateKeyPairSync('ec', { namedCurve: 'prime256v1' }); return { signer: createSigner(privateKey, id), publicKey }; };
async function setup(o = {}) {
  const dir = o.dir ?? tmp(), c = o.clock ?? clock(), t = o.tmdb ?? fakeTmdb(o.tmdbState ?? {}), im = o.images ?? fakeImages(o.imageState ?? {});
  const cache = await openBoundedCache({ dir: path.join(dir, 'lru'), now: c.now, ...(o.cacheOpts ?? {}) });
  const api = createCatalogApi({ tmdb: t.client, imageFetch: im.fetch, cache, now: c.now, signer: o.signer ?? null, stateDir: path.join(dir, 'state'),
    revokedWorkKeys: o.revoked, limiter: o.limiter ?? (() => 0), ...(o.extra ?? {}) });
  const get = async (url, method = 'GET') => { const r = await api.handle({ method, url, client: 'test' }); return { ...r, json: r.headers['content-type']?.startsWith('application/json') && r.body.length ? JSON.parse(r.body.toString('utf8')) : null }; };
  return { api, get, tmdb: t, images: im, clock: c, dir, cache };
}

test('rows: discovery index pages, each row with its first page; genre rows only for TMDB genres', async () => {
  const { get } = await setup();
  const p1 = await get('/v1/rows');
  assert.equal(p1.status, 200);
  assert.deepEqual(p1.json.rows.map(r => r.id), ['trending-movies', 'trending-series', 'popular-movies', 'popular-series']);
  assert.equal(p1.json.next, '4'); assert.equal(p1.json.total, 16, '12 standard (3B: upcoming, now playing, on the air, airing today, anime) + 4 genre rows');
  const first = p1.json.rows[0];
  assert.equal(first.items.length, 20); assert.equal(first.next, '2');
  assert.deepEqual(first.items[0], { workKey: 'm:tmdb:1100', kind: 'movie', title: 'Movie 1100', year: 2020, overview: 'Overview 1100', genres: ['Action'], posterUrl: 'w342/p1100.jpg', backdropUrl: 'w780/b1100.jpg', rating: { value: 7.1, votes: 10 }, playable: false });
  assert.ok(p1.json.rows.flatMap(r => r.items).every(i => i.playable === false), 'metadata only');
  const last = await get('/v1/rows?cursor=14');
  assert.deepEqual(last.json.rows.map(r => [r.id, r.title]), [['genre-series-18', 'Drama series'], ['genre-series-10765', 'Sci-Fi & Fantasy series']]);
  assert.equal(last.json.next, null);
  assert.equal((await get('/v1/rows?cursor=17')).status, 400);
  const mid = await get('/v1/rows?cursor=8');
  assert.deepEqual(mid.json.rows.map(r => r.id), ['on_the_air-series', 'airing_today-series', 'anime-series', 'anime-movies']);
  assert.ok(mid.json.rows.every(r => r.items.every(i => i.playable === false)), '3B rows are metadata only');
  assert.equal((await get('/v1/rows?cursor=-1')).json.error, 'BAD_CURSOR');
});

test('row pagination: cursor pages until TMDB total_pages; bounded; unknown genre refused', async () => {
  const { get, tmdb } = await setup();
  const p2 = await get('/v1/rows/genre-movies-28?cursor=2');
  assert.equal(p2.status, 200); assert.equal(p2.json.items[0].workKey, 'm:tmdb:1200'); assert.equal(p2.json.next, '3');
  assert.ok(tmdb.calls.some(c => c.path === '/3/discover/movie' && c.search.includes('with_genres=28') && c.search.includes('include_adult=false')));
  assert.equal((await get('/v1/rows/genre-movies-28?cursor=3')).json.next, null, 'last TMDB page');
  assert.equal((await get('/v1/rows/genre-movies-99')).json.error, 'ROW_NOT_FOUND', 'only genres TMDB lists');
  assert.equal((await get('/v1/rows/trending-movies?cursor=21')).json.error, 'BAD_CURSOR', 'max pages');
  assert.equal((await get('/v1/rows/trending-movies?cursor=abc')).status, 400);
  assert.equal((await get('/v1/rows/evil-row')).status, 404);
});

test('search: normalized, paginated, people and adult titles dropped; strict query validation', async () => {
  const { get, tmdb } = await setup();
  const r = await get('/v1/search?q=%20Matrix%0A%20%20Reloaded%20&cursor=1');
  assert.equal(r.status, 200); assert.equal(r.json.query, 'Matrix Reloaded');
  assert.deepEqual(r.json.items.map(i => i.workKey), ['m:tmdb:77', 's:tmdb:88']); assert.equal(r.json.next, '2');
  assert.ok(tmdb.calls.find(c => c.path === '/3/search/multi').search.includes('include_adult=false'));
  for (const bad of ['/v1/search', '/v1/search?q=', '/v1/search?q=%20%20', `/v1/search?q=${'a'.repeat(101)}`, '/v1/search?q=a&q=b', '/v1/search?q=a&page=2', '/v1/search?q=a&cursor=0'])
    assert.equal((await get(bad)).status, 400, bad);
  assert.equal(normalizeQuery('a\u0000b'), 'a b');
});

test('long seasons: every episode stays while the answer fits; synopses shrink first', () => {
  const list = Array.from({ length: 2868 }, (_, i) => ({ number: i + 1, title: `Episode ${i + 1}`, overview: 'o'.repeat(900) }));
  const out = fitEpisodes(list, 460 * 1024);
  assert.equal(out.length, 2868); assert.ok(Buffer.byteLength(JSON.stringify(out)) <= 460 * 1024);
  assert.equal(fitEpisodes(list.slice(0, 20), 460 * 1024)[0].overview.length, 900);
  assert.ok(Buffer.byteLength(JSON.stringify(fitEpisodes(list, 10 * 1024))) <= 10 * 1024);
});

test('details on demand: movie, series, season (bounded episodes); 404; revoked titles hidden everywhere', async () => {
  const { get } = await setup({ revoked: ['m:tmdb:1101', 's:tmdb:42'] });
  const m = await get('/v1/title/m:tmdb:7');
  assert.equal(m.status, 200);
  assert.equal(m.json.work.workKey, 'm:tmdb:7'); assert.equal(m.json.work.playable, false); assert.equal(m.json.work.posterUrl, 'w342/p7.jpg');
  assert.equal(m.json.work.cast[0].profileUrl, 'w185/a1.jpg'); assert.equal(m.json.work.trailers[0].key, 'abcDEF123_-'); assert.equal(m.json.work.certification.rating, '12A');
  assert.equal((await get('/v1/title/m%3Atmdb%3A7')).status, 200, 'encoded colons accepted');
  const s = await get('/v1/title/s:tmdb:5');
  assert.deepEqual(s.json.work.seasons.map(x => [x.number, x.posterUrl]), [[0, null], [1, 'w342/s1.jpg']]);
  const season = await get('/v1/title/s:tmdb:5/season/1');
  assert.deepEqual(season.json.season.episodes.map(e => [e.workKey, e.stillUrl, e.playable, e.overview.length]), [['e:tmdb:5:1:1', 'w300/e0.jpg', false, 1000], ['e:tmdb:5:1:2', 'w300/e1.jpg', false, 1000]]);
  assert.equal((await get('/v1/title/s:tmdb:5/season/9')).json.season.episodes.length, 150, 'a season is complete (B5)');
  assert.equal((await get('/v1/title/m:tmdb:404')).status, 404);
  assert.equal((await get('/v1/title/s:tmdb:42')).status, 410);
  assert.equal((await get('/v1/title/m:tmdb:7/season/1')).status, 404, 'seasons only for series');
  const row = await get('/v1/rows/trending-movies');
  assert.ok(!row.json.items.some(i => i.workKey === 'm:tmdb:1101') && row.json.items.length === 19, 'revoked key hidden from rows');
});

test('stale-while-error: TMDB outage or rate limit serves the cached copy marked stale; 404 is never papered over; coalescing', async () => {
  const s = await setup();
  assert.equal((await s.get('/v1/rows/popular-movies')).json.stale, false);
  s.clock.advance(2 * 3600e3);
  s.tmdb.state.fail = 500;
  const stale = await s.get('/v1/rows/popular-movies');
  assert.equal(stale.status, 200); assert.equal(stale.json.stale, true); assert.equal(stale.json.items.length, 20);
  s.tmdb.state.fail = 429;
  assert.equal((await s.get('/v1/rows/popular-movies')).json.stale, true);
  const none = await s.get('/v1/rows/top_rated-movies');
  assert.equal(none.status, 503); assert.equal(none.json.error, 'UPSTREAM_RATE_LIMITED'); assert.equal(none.headers['retry-after'], '30');
  s.tmdb.state.fail = 'network';
  assert.equal((await s.get('/v1/rows/top_rated-movies')).json.error, 'UPSTREAM_UNAVAILABLE');
  s.clock.advance(8 * 86400e3);
  assert.equal((await s.get('/v1/rows/popular-movies')).status, 502, 'older than maxStale: not served');
  s.tmdb.state.fail = undefined;
  // Coalescing: concurrent identical requests make one upstream call.
  let release; s.tmdb.state.delay = new Promise(r => { release = r; });
  const before = s.tmdb.calls.filter(c => c.path === '/3/movie/55').length;
  const all = Promise.all([1, 2, 3].map(() => s.get('/v1/title/m:tmdb:55')));
  await new Promise(r => setTimeout(r, 10)); release(); s.tmdb.state.delay = null;
  assert.ok((await all).every(r => r.status === 200));
  assert.equal(s.tmdb.calls.filter(c => c.path === '/3/movie/55').length - before, 1);
  assert.equal(s.tmdb.calls.every(c => c.auth === `Bearer ${TOKEN}` && c.redirect === 'error'), true);
});

test('image proxy: allow-listed sizes, fixed upstream, no redirects, type/size checks, bounded cache, stale on error', async () => {
  const big = Buffer.concat([JPEG, Buffer.alloc(1024 * 1024)]);
  const s = await setup({ imageState: { images: { 'big.jpg': { bytes: big }, 'liar.jpg': { type: 'image/png' }, 'html.jpg': { bytes: Buffer.from('<html>'), type: 'image/jpeg' }, 'gone.jpg': { status: 404 } } } });
  const r = await s.get('/v1/image/w342/p1.jpg');
  assert.equal(r.status, 200); assert.equal(r.headers['content-type'], 'image/jpeg'); assert.match(r.headers['cache-control'], /immutable/); assert.equal(r.headers['x-content-type-options'], 'nosniff');
  assert.deepEqual(s.images.calls[0], { url: 'https://image.tmdb.org/t/p/w342/p1.jpg', redirect: 'error', credentials: 'omit' });
  await s.get('/v1/image/w342/p1.jpg'); assert.equal(s.images.calls.length, 1, 'served from cache');
  assert.equal((await s.get('/v1/image/w342/big.jpg')).json.error, 'IMAGE_TOO_LARGE');
  assert.equal((await s.get('/v1/image/w342/liar.jpg')).json.error, 'IMAGE_INVALID');
  assert.equal((await s.get('/v1/image/w342/html.jpg')).json.error, 'IMAGE_INVALID');
  assert.equal((await s.get('/v1/image/w342/gone.jpg')).status, 404);
  for (const bad of ['/v1/image/original/p1.jpg', '/v1/image/w9999/p1.jpg', '/v1/image/w342/../../etc/passwd', '/v1/image/w342/p1.svg', '/v1/image/w342/a.b.jpg', '/v1/image/w342/http:%2F%2Fevil.example%2Fx.jpg', '/v1/image/w342/p1.jpg?u=https://evil.example/'])
    assert.ok([400, 404].includes((await s.get(bad)).status), bad);
  assert.ok(s.images.calls.every(c => c.url.startsWith('https://image.tmdb.org/t/p/')), 'no other upstream ever');
  s.clock.advance(31 * 86400e3); s.images.state.fail = 'network';
  assert.equal((await s.get('/v1/image/w342/p1.jpg')).status, 200, 'stale image on CDN failure');
});

test('request hygiene: methods, URL shape and length, unknown parameters, per-client rate limit, size cap', async () => {
  const s = await setup({ limiter: clientLimiter({ rps: 1, burst: 2, now: () => 0 }) });
  assert.equal((await s.get('/v1/health')).status, 200);
  assert.equal((await s.get('/v1/health', 'HEAD')).body.length, 0);
  const limited = await s.get('/v1/health');
  assert.equal(limited.status, 429); assert.equal(limited.headers['retry-after'], '1');
  const t = await setup({ extra: { limits: { jsonBytes: 2000 } } });
  assert.equal((await t.get('/v1/health', 'POST')).status, 405);
  for (const bad of ['//evil.example/v1/rows', 'http://evil.example/v1/rows', `/v1/rows?cursor=${'1'.repeat(2000)}`, '/v1/title/m:tmdb:1?x=1', '/v1/title/m:tmdb:0', '/v1/title/x:tmdb:1', '/v1/title/m:tmdb:12345678901'])
    assert.ok([400, 404].includes((await t.get(bad)).status), bad);
  const big = await t.get('/v1/rows/trending-movies');
  assert.equal(big.status, 502); assert.equal(big.json.error, 'RESPONSE_TOO_LARGE');
});

test('signed update feed: TV verifyPublication accepts it; sequence persists and increases; revocations signed; no key → 503', async () => {
  const trustTs = await loadTs('src/content/catalog-trust.ts');
  const { MemoryStore } = await loadTs('src/storage/kv.ts');
  assert.equal((await (await setup()).get('/v1/manifest')).json.error, 'SIGNING_UNCONFIGURED');
  const { signer, publicKey } = ephemeral(), dir = tmp(), c = clock();
  const s = await setup({ signer, dir, clock: c, revoked: ['m:tmdb:1101'] });
  const r = await s.get('/v1/manifest');
  assert.equal(r.status, 200); assert.equal(r.headers['cache-control'], 'no-store');
  const files = r.json.files;
  assert.deepEqual(Object.keys(files).sort(), ['catalog.json', 'control.json']);
  const sha = x => crypto.createHash('sha256').update(x, 'utf8').digest('hex');
  const anchors = new Map([[signer.keyId, await trustTs.importAnchor(publicKey.export({ format: 'jwk' }))]]);
  const v = await trustTs.verifyPublication(files, { allowTestSignature: false, anchors, sha256: sha });
  assert.equal(v.ok, true, v.reason);
  assert.equal(v.control.addonId, ADDON_ID); assert.equal(v.control.sequence, 1); assert.deepEqual(v.control.revokedSourceIds, ['m:tmdb:1101']);
  assert.equal(v.control.attribution[0], 'This application uses TMDB and the TMDB APIs but is not endorsed, certified, or otherwise approved by TMDB.');
  const cache = trustTs.createCatalogCache({ kv: new MemoryStore(), addonId: ADDON_ID, nowMs: c.now });
  assert.equal((await cache.accept(files, v.control)).ok, true);
  assert.deepEqual(JSON.parse(files['catalog.json']).imageSizes, ['w185', 'w300', 'w342', 'w780']);
  // Unchanged content: same publication. Changed content: new sequence. Restart: the sequence persists.
  assert.deepEqual((await s.get('/v1/manifest')).json.files, files);
  c.advance(2 * 3600e3); s.tmdb.state.version = 1;
  const f2 = (await s.get('/v1/manifest')).json.files;
  const v2 = await trustTs.verifyPublication(f2, { allowTestSignature: false, anchors, sha256: sha });
  assert.equal(v2.control.sequence, 2); assert.notEqual(JSON.parse(f2['catalog.json']).contentVersion, JSON.parse(files['catalog.json']).contentVersion);
  assert.equal((await cache.accept(f2, v2.control)).ok, true);
  const restarted = await setup({ signer, dir, clock: c, revoked: ['m:tmdb:1101'], tmdbState: { version: 1 } });
  c.advance(13 * 3600e3); // past half the validity: re-signed with a fresh expiry and the next sequence
  const f3 = (await restarted.get('/v1/manifest')).json.files;
  assert.equal((await trustTs.verifyPublication(f3, { allowTestSignature: false, anchors, sha256: sha })).control.sequence, 3);
  // A different key is not accepted by the TV.
  const other = ephemeral('test-other');
  const s4 = await setup({ signer: other.signer });
  assert.equal((await trustTs.verifyPublication((await s4.get('/v1/manifest')).json.files, { allowTestSignature: false, anchors, sha256: sha })).reason, 'SIGNATURE_UNVERIFIED');
});

test('background refresh: forces upstream refetch, keeps stale data when TMDB fails, re-signs when lists change', async () => {
  const { signer } = ephemeral();
  const s = await setup({ signer });
  await s.api.refresh();
  const seq1 = JSON.parse(JSON.parse((await s.get('/v1/manifest')).json.files['control.json']).payload).sequence;
  const calls = s.tmdb.calls.length;
  await s.api.refresh();
  assert.ok(s.tmdb.calls.length > calls, 'refresh bypasses freshness');
  assert.equal(s.api.stats.refreshFailures, 0);
  s.tmdb.state.fail = 500;
  await s.api.refresh();
  assert.ok(s.api.stats.refreshFailures > 0);
  assert.equal((await s.get('/v1/rows/trending-movies')).json.items.length, 20, 'cached rows still served');
  s.tmdb.state.fail = undefined; s.tmdb.state.version = 2;
  await s.api.refresh();
  const seq2 = JSON.parse(JSON.parse((await s.get('/v1/manifest')).json.files['control.json']).payload).sequence;
  assert.ok(seq2 > seq1);
});

test('bounded cache: LRU eviction by entries and bytes, survives restart, drops corrupt entries', async () => {
  const dir = tmp();
  const c = await openBoundedCache({ dir, maxEntries: 3, maxBytes: 10_000 });
  for (const k of ['a', 'b', 'c']) await c.put(k, 'json', Buffer.from(`"${k}"`));
  await c.get('a');
  await c.put('d', 'json', Buffer.from('"d"'));
  assert.equal(await c.get('b'), null, 'least recently used evicted');
  assert.ok(await c.get('a')); assert.equal(c.stats().entries, 3);
  assert.equal(await c.put('huge', 'json', Buffer.alloc(5000)), false, 'single entry over a quarter of the budget refused');
  await c.put('e', 'json', Buffer.alloc(2000)); await c.put('f', 'json', Buffer.alloc(2000));
  assert.ok(c.stats().bytes <= 10_000);
  const again = await openBoundedCache({ dir, maxEntries: 3, maxBytes: 10_000 });
  assert.equal(again.stats().entries, 3);
  const victim = fs.readdirSync(dir).find(f => f.endsWith('.bin'));
  fs.writeFileSync(path.join(dir, victim), 'garbage');
  fs.writeFileSync(path.join(dir, 'notes.txt'), 'foreign file ignored');
  const third = await openBoundedCache({ dir, maxEntries: 3, maxBytes: 10_000 });
  for (const k of ['a', 'd', 'e', 'f']) await third.get(k);
  assert.ok(third.stats().entries < 3, 'corrupt entry removed');
  assert.ok(fs.existsSync(path.join(dir, 'notes.txt')));
});

test('signer and config: P-256 only, no key path default, keys and cache outside the repo, loopback bind only', async () => {
  const rsa = crypto.generateKeyPairSync('rsa', { modulusLength: 1024 }).privateKey;
  assert.throws(() => createSigner(rsa, 'k'), /SIGNING_KEY_INVALID/);
  assert.throws(() => createSigner(crypto.generateKeyPairSync('ec', { namedCurve: 'secp384r1' }).privateKey, 'k'), /SIGNING_KEY_INVALID/);
  assert.throws(() => createSigner(crypto.generateKeyPairSync('ec', { namedCurve: 'prime256v1' }).privateKey, 'bad id!'), /SIGNING_KEY_ID_INVALID/);
  const dir = tmp(), keyFile = path.join(dir, 'k.pem');
  const { privateKey } = crypto.generateKeyPairSync('ec', { namedCurve: 'prime256v1' });
  fs.writeFileSync(keyFile, privateKey.export({ format: 'pem', type: 'pkcs8' }));
  const sgn = await loadSigner(keyFile, 'test-file');
  assert.equal(sgn.sign('x').scheme, 'ecdsa-p256-sha256'); assert.equal('d' in sgn.publicJwk(), false);
  fs.writeFileSync(keyFile, JSON.stringify(privateKey.export({ format: 'jwk' })));
  assert.equal((await loadSigner(keyFile, 'test-jwk')).keyId, 'test-jwk');
  await assert.rejects(loadSigner(path.join(dir, 'missing.pem'), 'k'), e => e.code === 'SIGNING_KEY_UNREADABLE' && !e.message.includes(dir));
  await assert.rejects(loadSigner(null, 'k'), e => e.code === 'SIGNING_KEY_UNCONFIGURED');
  const env = { LORI_CATALOG_CACHE_DIR: dir };
  assert.equal(loadConfig([], env).signingKeyFile, null, 'no default key path');
  assert.equal(loadConfig([], env).host, '127.0.0.1');
  assert.throws(() => loadConfig(['--host', '0.0.0.0'], env), /CONFIG_PUBLIC_BIND_REFUSED/);
  assert.throws(() => loadConfig(['--signing-key', path.resolve('k.pem'), '--key-id', 'x'], env), /CONFIG_KEY_INSIDE_REPO/);
  assert.throws(() => loadConfig(['--cache-dir', path.resolve('cache')]), /CONFIG_CACHE_INSIDE_REPO/);
  assert.throws(() => loadConfig(['--signing-key', keyFile], env), /CONFIG_KEY_ID_MISSING/);
});

test('node:http: serves on loopback, refuses request bodies, never exposes the token', async () => {
  const s = await setup();
  assert.throws(() => serve(s.api, { host: '0.0.0.0', port: 0 }), /CONFIG_PUBLIC_BIND_REFUSED/);
  const server = serve(s.api, { host: '127.0.0.1', port: 0 });
  await new Promise(r => server.once('listening', r));
  try {
    const base = `http://127.0.0.1:${server.address().port}`;
    const rows = await fetch(`${base}/v1/rows`);
    assert.equal(rows.status, 200); assert.equal(rows.headers.get('x-content-type-options'), 'nosniff');
    const text = await rows.text();
    assert.ok(!text.includes(TOKEN) && !text.includes('image.tmdb.org') && !text.includes('api.themoviedb.org'));
    const img = await fetch(`${base}/v1/image/w342/p1.jpg`);
    assert.equal(img.headers.get('content-type'), 'image/jpeg'); assert.equal(Buffer.from(await img.arrayBuffer()).length, JPEG.length);
    const post = await fetch(`${base}/v1/rows`, { method: 'POST', body: 'x' });
    assert.ok([400, 405].includes(post.status));
  } finally { await new Promise(r => server.close(r)); }
});

test('3B rows: new releases and anime use fixed TMDB queries; ids outside the grammar are refused', async () => {
  const { get, tmdb } = await setup();
  for (const id of ['upcoming-movies', 'now_playing-movies', 'on_the_air-series', 'airing_today-series', 'anime-series', 'anime-movies']) assert.equal((await get(`/v1/rows/${id}`)).status, 200, id);
  const anime = tmdb.calls.find(c => c.path === '/3/discover/tv' && c.search.includes('with_original_language=ja'));
  assert.ok(anime && anime.search.includes('with_genres=16') && anime.search.includes('include_adult=false'));
  for (const id of ['upcoming-series', 'airing_today-movies', 'anime-music', 'collection-10', 'service-movies-8']) assert.equal((await get(`/v1/rows/${id}`)).status, 404, id);
});

test('season offsets preserve specials and reject out-of-range requests', async () => {
  const { get } = await setup();
  const path = '/v1/title/s:tmdb:5/season/9?offset=';
  const { episodes: full, revision, total } = (await get(path + '0')).json.season;
  assert.equal(total, 150);
  assert.deepEqual((await get(path + '149&revision=' + revision)).json.season.episodes, full.slice(149));
  assert.equal((await get(path + '149')).status, 400);
  assert.equal((await get(path + '149&revision=' + 'f'.repeat(64))).status, 409);
  for (const value of ['150', '-1', '01', '1&offset=2']) assert.equal((await get(path + value)).status, 400);
});
