import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { createTmdbClient, loadTmdbToken, memoryCache, fileCache, TmdbError, TMDB_ATTRIBUTION } from '../src/tmdb-client.mjs';
import { imageBase, genreMap, mapMovie, mapSeries, mapSeason, mapSearch } from '../src/tmdb-map.mjs';

const TOKEN = 'eyJ0ZXN0IjoiMSJ9.eyJzdWIiOiJ0ZXN0In0.c2lnbmF0dXJl';
function clock() { let t = 1_000_000; return { now: () => t, sleep: async ms => { t += ms; }, advance: ms => { t += ms; } }; }
function server(handler) {
  const calls = [];
  const fetch = async (url, init) => { calls.push({ url, auth: init.headers.Authorization, redirect: init.redirect }); const r = await handler(new URL(url), calls.length);
    return { status: r.status ?? 200, ok: (r.status ?? 200) < 300, headers: { get: n => (r.headers ?? {})[n.toLowerCase()] ?? null }, text: async () => (typeof r.body === 'string' ? r.body : JSON.stringify(r.body ?? {})) }; };
  return { fetch, calls };
}
const client = (s, c = clock(), extra = {}) => createTmdbClient({ token: TOKEN, fetch: s.fetch, cache: memoryCache(), now: c.now, sleep: c.sleep, ...extra });

test('token: read from the env file only; missing/invalid are coded errors that never contain the token', async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'lori-tmdb-'));
  try {
    const f = path.join(dir, 'tmdb.env');
    fs.writeFileSync(f, '# x\nTMDB_READ_ACCESS_TOKEN=\n'); await assert.rejects(loadTmdbToken(f), e => e.code === 'TMDB_TOKEN_MISSING');
    fs.writeFileSync(f, 'TMDB_READ_ACCESS_TOKEN=not a token\n'); await assert.rejects(loadTmdbToken(f), e => e.code === 'TMDB_TOKEN_INVALID' && !e.message.includes('not a token'));
    fs.writeFileSync(f, `TMDB_READ_ACCESS_TOKEN=${TOKEN}\n`); assert.equal(await loadTmdbToken(f), TOKEN);
    await assert.rejects(loadTmdbToken(path.join(dir, 'none.env')), e => e.code === 'TMDB_TOKEN_MISSING');
  } finally { fs.rmSync(dir, { recursive: true, force: true }); }
});

test('requests: Bearer header, https API, no redirects, language set; authCheck', async () => {
  const s = server(u => (u.pathname === '/3/authentication' ? { body: { success: true } } : { body: {} }));
  const c = client(s);
  assert.equal(await c.authCheck(), true);
  assert.equal(s.calls[0].auth, `Bearer ${TOKEN}`); assert.equal(s.calls[0].redirect, 'error');
  assert.match(s.calls[0].url, /^https:\/\/api\.themoviedb\.org\/3\/authentication\?language=en-US$/);
  const bad = client(server(() => ({ status: 401, body: { status_message: 'Invalid API key' } })));
  await assert.rejects(bad.authCheck(), e => e instanceof TmdbError && e.code === 'TMDB_UNAUTHORIZED' && !String(e.stack).includes(TOKEN));
});

test('rate limit: token bucket spaces requests; 429 honours Retry-After; 5xx retried; bounded attempts', async () => {
  const c = clock(); const s = server(() => ({ body: { ok: 1 } }));
  const cl = client(s, c, { rps: 5, burst: 2 });
  const t0 = c.now(); for (let i = 0; i < 6; i++) await cl.get(`/movie/${i + 1}`);
  assert.ok(c.now() - t0 >= 800, `6 requests at 5/s with burst 2 take >= 0.8 s (took ${c.now() - t0})`);
  const c2 = clock(); let n = 0;
  const s2 = server(() => (++n === 1 ? { status: 429, headers: { 'retry-after': '3' } } : n === 2 ? { status: 503 } : { body: { id: 1 } }));
  const r = await client(s2, c2).get('/movie/1');
  assert.deepEqual(r, { id: 1 }); assert.ok(c2.now() - 1_000_000 >= 3000);
  const always = client(server(() => ({ status: 429 })), clock(), { maxAttempts: 2 });
  await assert.rejects(always.get('/movie/2'), e => e.code === 'TMDB_RATE_LIMITED');
});

test('cache: hits within TTL, refetch after TTL, stale served only when TMDB is unreachable; token never cached', async () => {
  const c = clock(); let up = true, n = 0;
  const s = server(() => { if (!up) throw new Error('down'); return { body: { n: ++n } }; });
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'lori-tmdb-cache-'));
  try {
    const cl = createTmdbClient({ token: TOKEN, fetch: s.fetch, cache: fileCache(dir), now: c.now, sleep: c.sleep, maxAttempts: 2 });
    assert.deepEqual(await cl.get('/movie/7'), { n: 1 }); assert.deepEqual(await cl.get('/movie/7'), { n: 1 }); assert.equal(cl.stats.cacheHits, 1);
    c.advance(25 * 3600e3); assert.deepEqual(await cl.get('/movie/7'), { n: 2 });
    c.advance(25 * 3600e3); up = false; assert.deepEqual(await cl.get('/movie/7'), { n: 2, _stale: true });
    for (const f of fs.readdirSync(dir)) assert.ok(!fs.readFileSync(path.join(dir, f), 'utf8').includes(TOKEN));
    await assert.rejects(createTmdbClient({ token: TOKEN, fetch: server(() => ({ status: 404 })).fetch, cache: fileCache(dir), now: c.now, sleep: c.sleep }).get('/movie/999'), e => e.code === 'TMDB_NOT_FOUND', 'a refused request is never served from stale cache');
  } finally { fs.rmSync(dir, { recursive: true, force: true }); }
  await assert.rejects(client(server(() => ({ body: {} }))).get('/movie/1?x=1'), e => e.code === 'TMDB_PATH');
});

const cfg = { images: { secure_base_url: 'https://image.tmdb.org/t/p/' } };
test('mapping: movie (genres, images, cast, director, certification AL→GB→US, official trailer first), metadata-only', () => {
  const base = imageBase(cfg), genres = genreMap({ genres: [{ id: 18, name: 'Drama' }] });
  const m = mapMovie({ id: 194, imdb_id: 'tt0211915', title: 'Amélie', original_title: 'Le Fabuleux Destin d\'Amélie Poulain', release_date: '2001-04-25', runtime: 122, overview: 'x\u0000y',
    genres: [{ id: 18, name: 'Drama' }], poster_path: '/a.jpg', backdrop_path: '/b.jpg',
    credits: { cast: [{ id: 2, name: 'B', order: 1 }, { id: 1, name: 'A', character: 'Amélie', order: 0, profile_path: '/p.jpg' }], crew: [{ id: 9, name: 'Jeunet', job: 'Director' }] },
    release_dates: { results: [{ iso_3166_1: 'US', release_dates: [{ certification: 'R' }] }, { iso_3166_1: 'GB', release_dates: [{ certification: '15' }] }] },
    videos: { results: [{ site: 'YouTube', key: 'teaserKEY1', type: 'Teaser', official: true }, { site: 'YouTube', key: 'trailerKEY', type: 'Trailer', official: true }, { site: 'Vimeo', key: 'x', type: 'Trailer' }] } }, base, genres);
  assert.equal(m.workKey, 'm:tmdb:194'); assert.equal(m.posterUrl, 'https://image.tmdb.org/t/p/w342/a.jpg'); assert.equal(m.overview, 'x y');
  assert.deepEqual(m.cast.map(c => c.name), ['A', 'B']); assert.equal(m.cast[0].profileUrl, 'https://image.tmdb.org/t/p/w185/p.jpg');
  assert.deepEqual(m.certification, { country: 'GB', rating: '15' }); assert.deepEqual(m.trailers.map(t => t.key), ['trailerKEY', 'teaserKEY1']);
  assert.equal(m.playable, false); assert.deepEqual(m.directors, [{ tmdb: 9, name: 'Jeunet' }]);
  assert.equal(mapMovie({ id: 1, title: 't', poster_path: '/../x.jpg' }, base, genres).posterUrl, null, 'path traversal rejected');
  assert.throws(() => imageBase({ images: { secure_base_url: 'http://image.tmdb.org/t/p/' } }), /TMDB_CONFIGURATION/);
});

test('mapping: series with seasons, season episodes, search (people dropped), attribution text', () => {
  const base = imageBase(cfg), g = genreMap();
  const s = mapSeries({ id: 1396, name: 'Breaking Bad', first_air_date: '2008-01-20', seasons: [{ season_number: 0, name: 'Specials', episode_count: 9 }, { season_number: 1, name: 'Season 1', episode_count: 7, air_date: '2008-01-20' }],
    content_ratings: { results: [{ iso_3166_1: 'US', rating: 'TV-MA' }] } }, base, g);
  assert.equal(s.workKey, 's:tmdb:1396'); assert.equal(s.seasons.length, 2); assert.deepEqual(s.certification, { country: 'US', rating: 'TV-MA' });
  const se = mapSeason(1396, { season_number: 1, episodes: [{ episode_number: 1, name: 'Pilot', still_path: '/s.jpg', runtime: 58 }, { episode_number: 0 }] }, base);
  assert.deepEqual(se.episodes.map(e => e.workKey), ['e:tmdb:1396:1:1']); assert.equal(se.episodes[0].stillUrl, 'https://image.tmdb.org/t/p/w300/s.jpg');
  assert.deepEqual(mapSearch({ results: [{ media_type: 'person', id: 5, name: 'P' }, { media_type: 'tv', id: 1396, name: 'Breaking Bad' }, { media_type: 'movie', id: 194, title: 'Amélie', release_date: '2001-04-25' }] }, base).map(x => x.workKey), ['s:tmdb:1396', 'm:tmdb:194']);
  assert.match(TMDB_ATTRIBUTION.notice, /not endorsed, certified, or otherwise approved by TMDB/);
});

test('isolation: TV source, scripts and built stages never reference TMDB, the token variable or this service', () => {
  const tv = path.resolve(import.meta.dirname, '../../../apps/tv');
  const walk = d => fs.readdirSync(d, { withFileTypes: true }).flatMap(e => (e.isDirectory() ? walk(path.join(d, e.name)) : [path.join(d, e.name)]));
  const files = [...walk(path.join(tv, 'src')), ...walk(path.join(tv, 'scripts')), ...['Build/package', 'Build/dev'].flatMap(d => (fs.existsSync(path.join(tv, d)) ? walk(path.join(tv, d)) : []))].filter(f => /\.(ts|mjs|js|html|xml|json)$/.test(f));
  for (const f of files) assert.doesNotMatch(fs.readFileSync(f, 'utf8'), /api\.themoviedb\.org|TMDB_READ_ACCESS_TOKEN|catalog-publisher/, f);
});

test('enrich: movie + series with season episodes, attribution included, failures reported per key', async () => {
  const { enrich } = await import('../src/enrich.mjs');
  const routes = {
    '/3/configuration': cfg, '/3/genre/movie/list': { genres: [{ id: 18, name: 'Drama' }] }, '/3/genre/tv/list': { genres: [] },
    '/3/movie/194': { id: 194, title: 'Amélie', genres: [{ id: 18 }] },
    '/3/tv/1396': { id: 1396, name: 'Breaking Bad', seasons: [{ season_number: 0 }, { season_number: 1, episode_count: 1 }] },
    '/3/tv/1396/season/1': { season_number: 1, episodes: [{ episode_number: 1, name: 'Pilot' }] },
  };
  const s = server(u => (routes[u.pathname] ? { body: routes[u.pathname] } : { status: 404 }));
  const r = await enrich(client(s), ['m:tmdb:194', 's:tmdb:1396', 'm:tmdb:5', 'bad']);
  assert.deepEqual(r.works.map(w => w.workKey), ['m:tmdb:194', 's:tmdb:1396']);
  assert.deepEqual(r.works[0].genres, ['Drama']);
  assert.deepEqual(r.works[1].seasonDetails[0].episodes.map(e => e.title), ['Pilot']);
  assert.deepEqual(r.failures, [{ key: 's:tmdb:1396#0', code: 'TMDB_NOT_FOUND' }, { key: 'm:tmdb:5', code: 'TMDB_NOT_FOUND' }, { key: 'bad', code: 'WORK_KEY' }], 'a missing specials season is reported; the series stays');
  assert.match(r.attribution[0], /TMDB/);
});

test('discover: six lists, enriched union, rows keep order; images localized (CDN only, bounded, typed); token never sent to the CDN', async () => {
  const { discover, localizeImages, writePublication, fetchImage } = await import('../src/discover.mjs');
  const routes = {
    '/3/configuration': cfg, '/3/genre/movie/list': { genres: [{ id: 18, name: 'Drama' }] }, '/3/genre/tv/list': { genres: [] },
    '/3/trending/movie/week': { results: [{ id: 194 }, { id: 5 }] }, '/3/trending/tv/week': { results: [{ id: 1396 }] },
    '/3/movie/popular': { results: [{ id: 194 }] }, '/3/tv/popular': { results: [] }, '/3/movie/top_rated': { results: [{ id: 194 }] }, '/3/tv/top_rated': { results: [{ id: 1396 }] },
    '/3/movie/194': { id: 194, title: 'Amélie', vote_average: 7.9, vote_count: 11000, poster_path: '/p.jpg', backdrop_path: '/b.jpg', genres: [{ id: 18 }], videos: { results: [{ site: 'YouTube', key: 'HUECWi5pX7o', type: 'Trailer', official: true }] } },
    '/3/tv/1396': { id: 1396, name: 'Breaking Bad', poster_path: '/evil.svg', seasons: [{ season_number: 1, episode_count: 1 }] },
    '/3/tv/1396/season/1': { season_number: 1, episodes: [{ episode_number: 1, name: 'Pilot', still_path: '/s.jpg' }] },
  };
  const s = server(u => (routes[u.pathname] ? { body: routes[u.pathname] } : { status: 404 }));
  const meta = await discover(client(s));
  assert.deepEqual(meta.rows.map(r => [r.id, r.keys]), [['trending-movies', ['m:tmdb:194']], ['trending-series', ['s:tmdb:1396']], ['popular-movies', ['m:tmdb:194']], ['popular-series', []], ['top_rated-movies', ['m:tmdb:194']], ['top_rated-series', ['s:tmdb:1396']]]);
  assert.deepEqual(meta.works[0].rating, { value: 7.9, votes: 11000 });
  assert.equal(meta.works[0].trailers[0].key, 'HUECWi5pX7o');
  const cdn = [];
  const imgFetch = async (url, init) => { cdn.push({ url, init }); const big = url.includes('/b.jpg');
    return { ok: true, headers: { get: () => (url.endsWith('.jpg') ? 'image/jpeg' : 'text/html') }, arrayBuffer: async () => new Uint8Array(big ? 2 * 1024 * 1024 : 10).buffer }; };
  const { meta: local, images } = await localizeImages(meta, { fetch: imgFetch });
  assert.equal(local.works[0].posterUrl, 'media/tmdb/w342-p.jpg');
  assert.equal(local.works[0].backdropUrl, null, 'oversized image dropped');
  assert.equal(local.works[1].posterUrl, null, 'non-raster path never fetched');
  assert.equal(local.works[1].seasonDetails[0].episodes[0].stillUrl, null, 'remote-only images dropped');
  assert.ok(cdn.every(c => c.url.startsWith('https://image.tmdb.org/t/p/') && !c.init?.headers && c.init.redirect === 'error'), 'no token, no redirects');
  assert.equal(await fetchImage('https://evil.example/t/p/w342/p.jpg', imgFetch), null);
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'lori-tmdb-pub-'));
  try {
    const doc = await writePublication(dir, local, images, '2026-12-04T00:00:00.000Z');
    assert.deepEqual(fs.readdirSync(path.join(dir, 'images')), ['w342-p.jpg']);
    assert.equal(JSON.parse(fs.readFileSync(path.join(dir, 'tmdb.json'), 'utf8')).works.length, 2);
    assert.ok(!JSON.stringify(doc).includes(TOKEN) && doc.works.every(w => w.playable === false));
  } finally { fs.rmSync(dir, { recursive: true, force: true }); }
});

test('watch providers: only AL/GB/US, known offer types, deduplicated, bounded; empty → null', async () => {
  const { watchProviders } = await import('../src/tmdb-map.mjs');
  const wp = { results: {
    GB: { link: 'https://example.invalid', flatrate: [{ provider_id: 8, provider_name: 'Netflix' }, { provider_id: 8, provider_name: 'Netflix' }], buy: [{ provider_id: 2, provider_name: 'Apple TV' }], weird: [{ provider_id: 5, provider_name: 'X' }] },
    DE: { flatrate: [{ provider_id: 8, provider_name: 'Netflix' }] },
    US: { rent: [{ provider_id: 'x', provider_name: 'Bad id' }, { provider_id: 10, provider_name: '' }] } } };
  assert.deepEqual(watchProviders(wp), { GB: [{ providerId: 8, provider: 'Netflix', type: 'flatrate' }, { providerId: 2, provider: 'Apple TV', type: 'buy' }] });
  assert.equal(watchProviders(null), null);
  assert.equal(watchProviders({ results: {} }), null);
});
