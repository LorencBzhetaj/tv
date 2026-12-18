// Package 3B / B1+B2: series IMDb ids, upcoming and airing lists, genre, anime, collection and service
// rows, specials, episode marks and the coverage report. Synthetic TMDB answers only.
import test from 'node:test';
import assert from 'node:assert/strict';
import { createTmdbClient, memoryCache } from '../src/tmdb-client.mjs';
import { mapMovie, mapSeries } from '../src/tmdb-map.mjs';
import { discoverAll, coverageReport, FULL_LISTS } from '../src/rows.mjs';

const TOKEN = 'eyJ0ZXN0IjoiMSJ9.eyJzdWIiOiJ0ZXN0In0.c2lnbmF0dXJl';
const cfg = { images: { secure_base_url: 'https://image.tmdb.org/t/p/' } };
function server(handler) {
  const calls = [];
  const fetch = async url => { const u = new URL(url); calls.push(u); const r = handler(u);
    return { status: r.status ?? 200, ok: (r.status ?? 200) < 300, headers: { get: () => null }, text: async () => JSON.stringify(r.body ?? {}) }; };
  return { fetch, calls };
}
const client = s => { let t = 1; return createTmdbClient({ token: TOKEN, fetch: s.fetch, cache: memoryCache(), now: () => t, sleep: async ms => { t += ms; } }); };

test('B1: series carry their IMDb id from external_ids; malformed ids are dropped; movies keep theirs', () => {
  const g = new Map();
  assert.equal(mapSeries({ id: 1, name: 'S', external_ids: { imdb_id: 'tt0903747' } }, 'https://x/', g).imdb, 'tt0903747');
  assert.equal(mapSeries({ id: 1, name: 'S', external_ids: { imdb_id: 'nm123' } }, 'https://x/', g).imdb, null);
  assert.equal(mapSeries({ id: 1, name: 'S' }, 'https://x/', g).imdb, null);
  assert.equal(mapMovie({ id: 2, title: 'M', imdb_id: 'tt0211915' }, 'https://x/', g).imdb, 'tt0211915');
});

test('B2: anime flag, collection, status and last/next episode marks', () => {
  const g = new Map();
  const anime = mapSeries({ id: 3, name: 'A', original_language: 'ja', genres: [{ id: 16 }], status: 'Returning Series',
    last_episode_to_air: { season_number: 2, episode_number: 5, air_date: '2026-12-10' }, next_episode_to_air: { season_number: 2, episode_number: 6, air_date: '2026-12-24' } }, 'https://x/', g);
  assert.equal(anime.anime, true); assert.equal(anime.originalLanguage, 'ja'); assert.equal(anime.status, 'Returning Series');
  assert.deepEqual(anime.lastEpisode, { season: 2, number: 5, airDate: '2026-12-10' });
  assert.deepEqual(anime.nextEpisode, { season: 2, number: 6, airDate: '2026-12-24' });
  assert.equal(mapSeries({ id: 4, name: 'B', original_language: 'en', genres: [{ id: 16 }] }, 'https://x/', g).anime, false, 'western animation is not anime');
  const film = mapMovie({ id: 5, title: 'F', belongs_to_collection: { id: 10, name: 'F Collection' } }, 'https://x/', g);
  assert.deepEqual(film.collection, { id: 10, name: 'F Collection' });
});

test('client: new lists and discover filters are allow-listed; unknown lists and filters are refused', async () => {
  const s = server(() => ({ body: { results: [] } })), c = client(s);
  await c.list('movie', 'upcoming', 1, 'AL'); await c.list('tv', 'on_the_air');
  await c.discover('tv', { genre: 16, language: 'ja' }); await c.discover('movie', { provider: 8, region: 'AL' });
  assert.deepEqual(s.calls.map(u => u.pathname), ['/3/movie/upcoming', '/3/tv/on_the_air', '/3/discover/tv', '/3/discover/movie']);
  assert.equal(s.calls[0].searchParams.get('region'), 'AL');
  assert.equal(s.calls[3].searchParams.get('watch_region'), 'AL'); assert.equal(s.calls[3].searchParams.get('with_watch_providers'), '8');
  assert.throws(() => c.list('tv', 'upcoming'), /TMDB_LIST/);
  assert.throws(() => c.discover('movie', { genre: '16;drop' }), /TMDB_FILTER/);
  assert.throws(() => c.discover('movie', { provider: 8 }), /TMDB_FILTER/, 'a service needs a region');
  assert.throws(() => c.collection('x'), /TMDB_COLLECTION/);
});

test('discoverAll: standard + new lists, anime, genres, collections in release order, services by region, specials; one failing row is skipped', async () => {
  const film = (id, extra = {}) => ({ id, title: `Film ${id}`, imdb_id: `tt00000${id}`, genres: [{ id: 28 }], ...extra });
  const routes = {
    '/3/configuration': { body: cfg },
    '/3/genre/movie/list': { body: { genres: [{ id: 28, name: 'Action' }] } }, '/3/genre/tv/list': { body: { genres: [{ id: 18, name: 'Drama' }] } },
    '/3/trending/movie/week': { body: { results: [{ id: 11 }, { id: 12 }] } }, '/3/trending/tv/week': { body: { results: [{ id: 21 }] } },
    '/3/movie/popular': { body: { results: [{ id: 11 }] } }, '/3/tv/popular': { status: 500 }, '/3/movie/top_rated': { body: { results: [] } }, '/3/tv/top_rated': { body: { results: [] } },
    '/3/movie/upcoming': { body: { results: [{ id: 13 }] } }, '/3/movie/now_playing': { body: { results: [] } }, '/3/tv/on_the_air': { body: { results: [{ id: 21 }] } }, '/3/tv/airing_today': { body: { results: [] } },
    '/3/discover/tv': { body: { results: [{ id: 21 }] } }, '/3/discover/movie': { body: { results: [{ id: 12 }] } },
    '/3/movie/11': { body: film(11, { belongs_to_collection: { id: 900, name: 'Saga' }, 'watch/providers': { results: { AL: { flatrate: [{ provider_id: 8, provider_name: 'Netflix' }] } } } }) },
    '/3/movie/12': { body: film(12, { belongs_to_collection: { id: 900, name: 'Saga' } }) },
    '/3/movie/13': { body: film(13, { release_date: '2027-01-15' }) },
    '/3/movie/14': { body: film(14, { belongs_to_collection: { id: 900, name: 'Saga' } }) },
    '/3/collection/900': { body: { id: 900, name: 'The Saga', parts: [{ id: 14, release_date: '2010-01-01' }, { id: 11, release_date: '2001-01-01' }, { id: 12, release_date: '2005-01-01' }] } },
    '/3/tv/21': { body: { id: 21, name: 'Show', original_language: 'ja', genres: [{ id: 16 }], external_ids: { imdb_id: 'tt7654321' }, seasons: [{ season_number: 0, episode_count: 1 }, { season_number: 1, episode_count: 2 }] } },
    '/3/tv/21/season/1': { body: { season_number: 1, episodes: [{ episode_number: 1, name: 'One' }, { episode_number: 2, name: 'Two' }] } },
    '/3/tv/21/season/0': { body: { season_number: 0, episodes: [{ episode_number: 1, name: 'Special' }] } },
  };
  const s = server(u => routes[u.pathname] ?? { status: 404 });
  const meta = await discoverAll(client(s), { genreRows: 1, collections: 2, services: 1 });
  const ids = meta.rows.map(r => r.id);
  assert.ok(ids.includes('upcoming-movies') && ids.includes('on_the_air-series') && ids.includes('anime-series'), ids.join(','));
  assert.ok(!ids.includes('popular-series'), 'a failing list is skipped, not fatal');
  assert.deepEqual(meta.rowFailures.map(f => f.row), ['popular-series']);
  assert.deepEqual(meta.rows.find(r => r.id === 'genre-movies-28'), { id: 'genre-movies-28', title: 'Action', keys: ['m:tmdb:12'] });
  assert.deepEqual(meta.rows.find(r => r.id === 'collection-900'), { id: 'collection-900', title: 'The Saga', keys: ['m:tmdb:11', 'm:tmdb:12', 'm:tmdb:14'] }, 'release order; missing part fetched');
  const svc = meta.rows.find(r => r.id === 'service-movies-8');
  assert.equal(svc.title, 'Netflix'); assert.equal(svc.region, 'AL');
  const show = meta.works.find(w => w.workKey === 's:tmdb:21');
  assert.equal(show.imdb, 'tt7654321');
  assert.deepEqual(show.seasonDetails.map(d => d.number), [1, 0], 'regular seasons first, then specials');
  assert.ok(meta.works.every(w => w.playable === false));
  const rep = coverageReport({ ...meta, generatedAt: '2026-12-18T00:00:00Z' });
  assert.equal(rep.imdb.series, 1); assert.equal(rep.anime, 1); assert.equal(rep.collections, 1);
  assert.deepEqual(rep.seasons, { listed: 2, withEpisodes: 2, specials: 1 });
  assert.equal(rep.byRegion.AL.streaming, 1); assert.deepEqual(rep.byRegion.AL.services, { Netflix: 1 });
  assert.equal(FULL_LISTS.length, 10);
});
