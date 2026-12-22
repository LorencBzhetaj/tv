// Package 3B / B5: the starter catalog as package files. Pack → read back through the TV's own parsers: nothing is
// lost (every episode), nothing becomes playable, memory is bounded, and bad files never break a screen.
import test from 'node:test';
import assert from 'node:assert/strict';
import { loadTs } from './ts-load.mjs';
import { packPublication, packedImages, starterWorks, PACK_LIMITS, PACK_FILE } from '../../../services/catalog-publisher/src/pack.mjs';
const P = await loadTs('src/content/packaged-catalog.ts'), C = await loadTs('src/app/catalog-service.ts');

const NOW = Date.parse('2026-12-19T00:00:00Z');
const eps = (n, size = 20) => Array.from({ length: n }, (_, i) => ({ number: i + 1, title: `Part ${i + 1}`, overview: 'x'.repeat(size), airDate: '2020-01-01', runtimeMin: 20 }));
const film = (id, extra = {}) => ({ workKey: `m:tmdb:${id}`, tmdb: id, kind: 'movie', title: `Film ${id}`, year: 2000 + (id % 20), genres: ['Drama'], overview: `Plot ${id}`, posterUrl: `media/tmdb/w342-p${id}.jpg`, backdropUrl: `media/tmdb/w780-b${id}.jpg`, cast: [{ name: `Actor ${id}`, character: 'Lead' }], playable: false, ...extra });
const doc = (films = 100) => ({ schema: 1, source: 'tmdb', generatedAt: '2026-12-18T00:00:00.000Z', attribution: 'TMDB', rows: [{ id: 'trending-movies', keys: ['m:tmdb:90', 'm:tmdb:2'] }],
  works: [...Array.from({ length: films }, (_, i) => film(i + 1)), { workKey: 's:tmdb:7', tmdb: 7, kind: 'series', title: 'Long Show', genres: ['Drama'], overview: 'S', cast: [], playable: false,
    seasons: [{ number: 1, name: 'One', episodeCount: 2500, airDate: null }, { number: 2, name: 'Two', episodeCount: 3, airDate: null }, { number: 3, name: 'Announced', episodeCount: 4, airDate: null }],
    seasonDetails: [{ number: 1, episodes: eps(2500, 280) }, { number: 2, episodes: eps(3) }] }] });
function app(files, o = {}) {
  const log = [], read = async f => { log.push(f); if (!files.has(f)) throw new Error('missing'); return files.get(f); };
  const r = P.parsePackagedIndex(files.get('index.json'), NOW); assert.equal(r.ok, true, r.reason);
  const catalog = C.createCatalogService([r.index.part]);
  return { log, catalog, index: r.index, feed: P.createPackagedFeed({ read, catalog, index: r.index, ...o }) };
}

test('packed long series preserves high season numbers and rejects overflow or duplicate summaries', async () => {
  const d = doc(0), w = d.works[0];
  w.seasons = Array.from({ length: 556 }, (_, i) => ({ number: i + 1, episodeCount: 1 }));
  w.seasonDetails = [{ number: 556, episodes: eps(1) }];
  const x = app(packPublication(d));
  assert.equal(await x.feed.season(w.workKey, 556), true);
  const list = x.catalog.extras(w.workKey).seasons;
  assert.equal(list.length, 556);
  assert.equal(list.at(-1).episodes.length, 1);
  w.seasons.push({ number: 556 });
  assert.throws(() => packPublication(d), /PACK_SEASON_LIMIT/);
  w.seasons[556].number = 2026;
  const year = app(packPublication(d));
  assert.ok(await year.feed.details(w.workKey));
  assert.equal(year.catalog.extras(w.workKey).seasons.at(-1).number, 2026);
  w.seasons[556].number = 10000;
  assert.throws(() => packPublication(d), /PACK_SEASON_LIMIT/);
  w.seasons = Array.from({ length: 601 }, (_, number) => ({ number }));
  assert.throws(() => packPublication(d), /PACK_SEASON_LIMIT/);
});

test('pack rejects overflow and a missing season part cannot expose a prefix', async () => {
  const huge = doc(0);
  huge.works[0].seasonDetails[0].episodes = eps(PACK_LIMITS.episodes + 1);
  assert.throws(() => packPublication(huge), /PACK_EPISODE_LIMIT/);
  const files = packPublication(doc());
  const name = [...files.keys()].find(n => n.startsWith('seasons/7-'));
  files.set(name, JSON.stringify({ workKey: 's:tmdb:7', parts: [] }));
  const x = app(files);
  assert.equal(await x.feed.season('s:tmdb:7', 1), false);
  assert.equal(x.catalog.extras('s:tmdb:7').seasons[0].episodes.length, 0);
});

test('pack: small index without episodes, fixed names, bounded files, rows first, images listed', () => {
  const files = packPublication(doc());
  assert.ok([...files.keys()].every(n => PACK_FILE.test(n)));
  const index = JSON.parse(files.get('index.json'));
  assert.ok(!files.get('index.json').includes('Plot 1') && !files.get('index.json').includes('Part 1'));
  assert.deepEqual(index.works.slice(0, 2).map(w => w.workKey).sort(), ['m:tmdb:2', 'm:tmdb:90']);
  for (const [n, t] of files) if (n.startsWith('seasons/')) assert.ok(t.length < PACK_LIMITS.seasonBytes * 1.2, n);
  assert.equal(packedImages(files).length, 200);
  assert.equal(starterWorks(doc(), 10).length, 10);
  const cut = packPublication(doc(), { max: 1 }); assert.deepEqual(JSON.parse(cut.get('index.json')).rows, [{ id: 'trending-movies', keys: ['m:tmdb:2'] }]);
});

test('index only at start; details on opening; a season of 2,500 episodes arrives complete across files', async () => {
  const x = app(packPublication(doc()));
  assert.equal(x.catalog.entries.length, 101); assert.deepEqual(x.log, [], 'nothing but the index is read at start');
  assert.equal(x.catalog.index.search('actor 12').hits.length + x.catalog.index.search('actor 12').people.length > 0, true, 'people are searchable from the index');
  assert.equal(await x.feed.details('m:tmdb:5'), true);
  assert.equal(x.catalog.get('m:tmdb:5').description, 'Plot 5'); assert.equal(x.catalog.get('m:tmdb:5').availability, 'unavailable', 'metadata never becomes playable');
  assert.equal(await x.feed.season('s:tmdb:7', 1), true);
  const s = x.catalog.extras('s:tmdb:7').seasons;
  assert.equal(s[0].episodes.length, 2500); assert.deepEqual(s[0].episodes.map(e => e.number), eps(2500).map(e => e.number));
  assert.ok(x.log.filter(f => f.startsWith('seasons/')).length > 1);
  assert.equal(await x.feed.season('s:tmdb:7', 2), true);
  assert.deepEqual(x.catalog.extras('s:tmdb:7').seasons.map(z => z.episodes.length), [0, 3, 0], 'only the open season stays in memory');
  assert.equal(await x.feed.season('s:tmdb:7', 3), false, 'an announced season has no episodes to show');
  assert.equal(await x.feed.details('m:tmdb:999'), false);
});

test('memory is bounded: the oldest opened title goes back to its index fields and can be opened again', async () => {
  const x = app(packPublication(doc()), { maxDetails: 3 });
  for (const n of [1, 2, 3, 4]) await x.feed.details(`m:tmdb:${n}`);
  assert.equal(x.feed.open(), 3); assert.equal(x.feed.stats.evicted, 1);
  assert.equal(x.catalog.extras('m:tmdb:1').backdropUrl, null); assert.ok(x.catalog.extras('m:tmdb:4').backdropUrl);
  assert.equal(await x.feed.details('m:tmdb:1'), true); assert.ok(x.catalog.extras('m:tmdb:1').backdropUrl);
});

test('opening a title does not rebuild the search index or the sorted list', async () => {
  const x = app(packPublication(doc())), list = x.catalog.entries, index = x.catalog.index, v = x.catalog.version;
  await x.feed.details('m:tmdb:5');
  assert.equal(x.catalog.index, index); assert.equal(x.catalog.entries, list); assert.ok(x.catalog.version > v);
});

test('untrusted files: wrong names, sizes, shapes, a missing file and a hang are refused without breaking', async () => {
  const get = async () => ({ ok: true, status: 200, text: async () => '{}' }), read = P.packagedReader(get);
  for (const f of ['../config.xml', 'titles/../index.json', 'https://x.example/index.json', 'titles/1.json?x', 'seasons/0-1.json']) await assert.rejects(read(f), /PACKAGED_NAME/, f);
  await assert.rejects(P.packagedReader(async () => ({ ok: true, status: 200, text: async () => 'x'.repeat(3 * 1024 * 1024) }))('titles/1.json'), /PACKAGED_SIZE/);
  for (const t of ['nope', '[]', '{"schema":1,"works":[]}']) assert.equal(P.parsePackagedIndex(t, NOW).ok, false, t);
  const files = packPublication(doc()); files.delete('titles/0.json'); files.set('titles/1.json', 'broken');
  const x = app(files); assert.equal(await x.feed.details([...x.index.shard].find(([, d]) => d === 0)[0]), false); assert.equal(await x.feed.details([...x.index.shard].find(([, d]) => d === 1)[0]), false);
  assert.equal(x.feed.stats.errors, 2);
  const hang = P.createPackagedFeed({ read: () => new Promise(() => {}), catalog: x.catalog, index: x.index, timeoutMs: 20 });
  assert.equal(await hang.details('m:tmdb:5'), false);
  const evil = packPublication(doc()); evil.set('titles/0.json', evil.get('titles/0.json').replaceAll('"playable":false', '"playable":true'));
  const e = app(evil), key = [...e.index.shard].find(([, d]) => d === 0)[0]; await e.feed.details(key); assert.equal(e.catalog.get(key).availability, 'unavailable');
});

test('combined with the catalog service: packaged titles answer at once and refresh behind; others and search go to the service', async () => {
  const x = app(packPublication(doc())), asked = [];
  const remote = { details: async k => { asked.push(`d ${k}`); return true; }, season: async (k, n) => { asked.push(`s ${k} ${n}`); return true; }, search: async q => { asked.push(`q ${q}`); return true; } };
  const f = P.combineFeeds(x.feed, remote);
  assert.equal(f.remote, true); assert.equal(P.combineFeeds(x.feed, null).remote, false); assert.equal(P.combineFeeds(null, null), null);
  await f.details('m:tmdb:5'); await f.details('m:tmdb:999'); await f.search('zz'); await f.season('s:tmdb:7', 2); await f.season('s:tmdb:7', 3);
  assert.deepEqual(asked, ['d m:tmdb:5', 'd m:tmdb:999', 'q zz', 's s:tmdb:7 3']);
});
