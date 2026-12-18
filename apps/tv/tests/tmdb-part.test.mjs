// DEC-09 TMDB metadata on the TV: untrusted packaged file, bounded parse, package-local images only,
// metadata never makes a title playable, trailers hand off to the YouTube app. Synthetic fixtures only.
import test from 'node:test';
import assert from 'node:assert/strict';
import { loadTs } from './ts-load.mjs';
const { parseTmdbPart, TMDB_LIMITS } = await loadTs('src/content/tmdb-part.ts');
const { createCatalogService, localClips } = await loadTs('src/app/catalog-service.ts');
const { createHandoff, YOUTUBE_APP_ID } = await loadTs('src/home/handoff.ts');

const movie = (id, extra = {}) => ({ workKey: `m:tmdb:${id}`, kind: 'movie', title: `Film ${id}`, year: 2001, overview: 'A film.', genres: ['Drama'], posterUrl: `media/tmdb/w342-p${id}.jpg`, backdropUrl: `media/tmdb/w780-b${id}.jpg`,
  cast: [{ name: 'Actor', character: 'Hero', profileUrl: null }], directors: [{ name: 'Dir' }], certification: { country: 'GB', rating: 'U' }, rating: { value: 7.5, votes: 100 },
  trailers: [{ site: 'youtube', key: 'abcDEF123_-', name: 'Trailer', type: 'trailer', official: true }], runtimeMin: 100, playable: false, source: 'tmdb', ...extra });
const series = { workKey: 's:tmdb:9', kind: 'series', title: 'Show', overview: '', genres: [], posterUrl: null, cast: [], trailers: [], playable: false,
  seasons: [{ number: 0, name: 'Specials' }, { number: 1, name: 'Season 1', episodeCount: 2 }], seasonDetails: [{ number: 1, episodes: [{ number: 1, title: 'Pilot' }, { number: 2, title: 'Two' }] }] };
const doc = (works, rows = [{ id: 'trending-movies', keys: works.map(w => w.workKey) }]) => ({ schema: 1, source: 'tmdb', attribution: ['This product uses the TMDB API but is not endorsed or certified by TMDB.'], rows, works });

test('parse: entries are metadata only (unavailable, no sources); extras, seasons and rows kept', () => {
  const r = parseTmdbPart(doc([movie(1), series], [{ id: 'trending-movies', keys: ['m:tmdb:1', 'm:tmdb:404'] }, { id: 'evil-row', keys: ['m:tmdb:1'] }]));
  assert.equal(r.ok, true);
  assert.deepEqual(r.part.entries.map(e => [e.workKey, e.availability, e.sourceCount]), [['m:tmdb:1', 'unavailable', 0], ['s:tmdb:9', 'unavailable', 0]]);
  assert.equal(r.part.candidates.size, 0);
  assert.deepEqual(r.part.rows, [{ id: 'trending-movies', keys: ['m:tmdb:1'] }], 'unknown rows and keys dropped');
  const x = r.part.extras.get('m:tmdb:1');
  assert.equal(x.trailers[0].key, 'abcDEF123_-'); assert.equal(x.certification.rating, 'U'); assert.deepEqual(x.directors, ['Dir']);
  assert.deepEqual(r.part.extras.get('s:tmdb:9').seasons.map(s => [s.number, s.episodes.map(e => e.title)]), [[0, []], [1, ['Pilot', 'Two']]], 'specials (season 0) kept since 3B');
});

test('parse: hostile input — remote/odd images dropped, playable or wrong kind refused, oversize refused, text bounded', () => {
  const r = parseTmdbPart(doc([
    movie(2, { posterUrl: 'https://image.tmdb.org/t/p/w342/x.jpg', backdropUrl: 'media/tmdb/../../config.xml' }),
    movie(3, { playable: true }), movie(4, { kind: 'series' }), { workKey: 'x:1', kind: 'movie', title: 'x', playable: false },
    movie(5, { title: 'T'.repeat(5000), overview: 'a\u0000b', trailers: [{ site: 'vimeo', key: '123456' }, { site: 'youtube', key: 'bad key!' }] }),
  ]));
  assert.equal(r.ok, true);
  assert.deepEqual(r.part.entries.map(e => e.workKey), ['m:tmdb:2', 'm:tmdb:5']);
  assert.equal(r.part.entries[0].posterUrl, null); assert.equal(r.part.extras.get('m:tmdb:2').backdropUrl, null);
  assert.equal(r.part.entries[1].title.length, TMDB_LIMITS.title); assert.equal(r.part.entries[1].description, 'a b');
  assert.deepEqual(r.part.extras.get('m:tmdb:5').trailers, []);
  assert.equal(parseTmdbPart({ ...doc([]), schema: 2 }).ok, false);
  assert.equal(parseTmdbPart(doc(Array.from({ length: TMDB_LIMITS.works + 1 }, (_, i) => movie(i + 1)))).ok, false);
});

test('merge: metadata fills gaps but never makes a title playable; a playable source keeps its title and sources', () => {
  const tm = parseTmdbPart(doc([movie(7, { title: 'TMDB Title' })])).part;
  const clip = localClips([{ id: 'c', title: 'Clip', description: '', year: 2020, genres: [], uri: 'media/c.mp4' }]);
  const svc = createCatalogService([clip, tm]);
  assert.equal(svc.get('m:tmdb:7').availability, 'unavailable');
  assert.deepEqual(svc.candidates('m:tmdb:7'), []);
  assert.equal(svc.laneA('local:c').eligible, true);
  assert.equal(svc.discovery[0].keys[0], 'm:tmdb:7'); assert.equal(svc.certification('m:tmdb:7'), 'U');
  assert.match(svc.attributions.join(' '), /TMDB/);
  // Same work from a verified source part first: availability and title from the source, artwork/rating filled from TMDB.
  const sourcePart = { id: 'lane-a', entries: [{ ...tm.entries[0], title: 'Source Title', availability: 'playable', sourceCount: 1, lanes: ['catalog'], posterUrl: null, rating: null, people: [], genres: [] }], candidates: new Map([['m:tmdb:7', [{ stableSourceId: 's1', catalogSourceId: 's1' }]]]), report: [] };
  const merged = createCatalogService([sourcePart, tm]).get('m:tmdb:7');
  assert.equal(merged.availability, 'playable'); assert.equal(merged.title, 'Source Title');
  assert.equal(merged.posterUrl, 'media/tmdb/w342-p7.jpg'); assert.deepEqual(merged.rating, { value: 7.5, votes: 100 });
});

test('trailer: YouTube app via appControl view (deep link), plain launch fallback, refusals reported', async () => {
  const calls = [];
  const port = (deepOk, installed = [{ id: YOUTUBE_APP_ID, name: 'YouTube', show: true, iconPath: null }]) => ({ list: async () => installed,
    launch: async id => { calls.push(['launch', id]); return true; }, launchAppControl: async (id, op, uri, data) => { calls.push(['control', id, op, uri, data]); return deepOk; } });
  assert.deepEqual(await createHandoff(port(true)).trailer('abcDEF123_-'), { ok: true, deepLink: true });
  assert.deepEqual(calls.shift(), ['control', YOUTUBE_APP_ID, 'http://tizen.org/appcontrol/operation/view', 'https://www.youtube.com/watch?v=abcDEF123_-', [{ key: 'PAYLOAD', value: ['{"values":"v=abcDEF123_-"}'] }]], 'default B: exact video by URL and Smart Hub PAYLOAD');
  calls.length = 0;
  await createHandoff(port(true)).trailer('abcDEF123_-', 'A');
  assert.deepEqual(calls.shift().slice(2), ['http://tizen.org/appcontrol/operation/default', null, [{ key: 'PAYLOAD', value: ['{"values":"v=abcDEF123_-"}'] }]]);
  await createHandoff(port(true)).trailer('abcDEF123_-', 'C');
  assert.deepEqual(calls.shift().slice(2), ['http://tizen.org/appcontrol/operation/view', 'https://www.youtube.com/tv#/watch?v=abcDEF123_-', []]);
  calls.length = 0;
  assert.deepEqual(await createHandoff(port(false)).trailer('abcDEF123_-'), { ok: true, deepLink: false });
  assert.deepEqual(calls.map(c => c[0]), ['control', 'launch']);
  assert.deepEqual(await createHandoff(port(true, [{ id: 'x.Other', name: 'Other', show: true, iconPath: null }])).trailer('abcDEF123_-'), { ok: false, reason: 'NOT_INSTALLED' });
  assert.deepEqual(await createHandoff(port(true)).trailer('bad key"'), { ok: false, reason: 'INVALID' });
  assert.deepEqual(await createHandoff(null).trailer('abcDEF123_-'), { ok: false, reason: 'NO_PLATFORM' });
});

test('launcher: appControl extra data is allow-listed (PAYLOAD only, one bounded value)', async () => {
  const { launchApp } = await loadTs('src/home/launcher.ts');
  const installed = [{ id: 'a.App', name: 'App', show: true, iconPath: null }];
  const port = { list: async () => installed, launch: async () => true, launchAppControl: async () => true };
  const op = 'http://tizen.org/appcontrol/operation/view';
  assert.deepEqual(await launchApp(port, installed, { appId: 'a.App', appControl: { operation: op, uri: null, data: [{ key: 'PAYLOAD', value: ['x'] }] } }), { ok: true, via: 'appControl' });
  for (const data of [[{ key: 'EVIL', value: ['x'] }], [{ key: 'PAYLOAD', value: ['x', 'y'] }], [{ key: 'PAYLOAD', value: ['x'.repeat(301)] }]])
    assert.deepEqual(await launchApp(port, installed, { appId: 'a.App', appControl: { operation: op, uri: null, data } }), { ok: false, reason: 'NOT_ALLOWED' });
});

test('where to watch: offers parsed strictly per region, region order AL→GB→US, metadata only', async () => {
  const { watchFor } = await loadTs('src/content/tmdb-part.ts');
  const r = parseTmdbPart(doc([movie(31, { watch: {
    GB: [{ providerId: 8, provider: 'Netflix', type: 'flatrate' }, { providerId: 2, provider: 'Apple TV', type: 'buy' }, { providerId: 3, provider: 'Bad', type: 'steal' }, { providerId: 0, provider: 'Zero', type: 'free' }],
    US: [{ providerId: 9, provider: 'Prime Video', type: 'rent' }], gb: [{ providerId: 1, provider: 'lower', type: 'free' }], XX1: [] } })]));
  assert.equal(r.ok, true);
  const x = r.part.extras.get('m:tmdb:31');
  assert.deepEqual(Object.keys(x.watch).sort(), ['GB', 'US'], 'bad region codes dropped');
  assert.deepEqual(x.watch.GB.map(o => o.provider), ['Netflix', 'Apple TV'], 'unknown offer type / id 0 dropped');
  assert.deepEqual(watchFor(x), { region: 'GB', offers: x.watch.GB });
  assert.equal(watchFor(x, ['US']).region, 'US');
  assert.equal(watchFor(null), null);
  assert.equal(r.part.entries[0].availability, 'unavailable', 'an offer never makes a title playable');
});

test('TMDB terms: packaged data older than 6 months, undated or from a bad date is refused; the notice is the exact one', async () => {
  const { TMDB_NOTICE } = await loadTs('src/content/tmdb-part.ts');
  const now = Date.parse('2026-12-10T00:00:00Z'), at = d => parseTmdbPart({ ...doc([movie(1)]), generatedAt: d }, now);
  assert.equal(at('2026-12-03T23:28:09.081Z').ok, true);
  assert.equal(at('2026-06-20T00:00:00Z').ok, true);
  for (const d of ['2026-06-01T00:00:00Z', undefined, 'x']) assert.deepEqual(at(d), { ok: false, reason: 'TMDB_DATA_EXPIRED' }, String(d));
  assert.match(TMDB_NOTICE, /uses TMDB and the TMDB APIs but is not endorsed, certified, or otherwise approved by TMDB\.$/);
});
