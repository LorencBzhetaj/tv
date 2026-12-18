// Package 3B / B1+B2 on the TV: IMDb ids survive the packaged TMDB file and reach add-ons (films and
// episodes); a title without an id is never sent; new row grammar; extras for upcoming, collections,
// anime, specials and episode marks. Metadata never changes availability. Synthetic fixtures only.
import test from 'node:test';
import assert from 'node:assert/strict';
import { loadTs } from './ts-load.mjs';
const { parseTmdbPart, ROW_ID, rowKind } = await loadTs('src/content/tmdb-part.ts');
const { createCatalogService } = await loadTs('src/app/catalog-service.ts');
const { stremioId } = await loadTs('src/addons/user-addons.ts');

const film = (id, extra = {}) => ({ workKey: `m:tmdb:${id}`, kind: 'movie', title: `Film ${id}`, year: 2024, overview: '', genres: [], posterUrl: null, cast: [], trailers: [], playable: false, ...extra });
const show = (id, extra = {}) => ({ workKey: `s:tmdb:${id}`, kind: 'series', title: `Show ${id}`, overview: '', genres: [], posterUrl: null, cast: [], trailers: [], playable: false,
  seasons: [{ number: 0, name: 'Specials', episodeCount: 1 }, { number: 1, name: 'Season 1', episodeCount: 1 }], seasonDetails: [{ number: 0, episodes: [{ number: 1, title: 'Special' }] }, { number: 1, episodes: [{ number: 1, title: 'Pilot' }] }], ...extra });
const doc = (works, rows = []) => ({ schema: 1, source: 'tmdb', attribution: ['x'], rows, works });

test('B1: IMDb ids for films and series reach imdbOf; add-ons are asked by tt id and tt:season:episode', () => {
  const r = parseTmdbPart(doc([film(1, { imdb: 'tt0111161' }), film(2), show(3, { imdb: 'tt0903747' }), film(4, { imdb: 'nm0000001' })]));
  assert.equal(r.ok, true);
  const c = createCatalogService([r.part]);
  assert.equal(c.imdbOf('m:tmdb:1'), 'tt0111161');
  assert.equal(c.imdbOf('m:tmdb:2'), null, 'no id, nothing to send');
  assert.equal(c.imdbOf('m:tmdb:4'), null, 'malformed id dropped');
  assert.equal(c.byImdb('tt0903747'), 's:tmdb:3');
  assert.deepEqual(stremioId('m:tmdb:1', c.imdbOf), { type: 'movie', id: 'tt0111161' });
  assert.deepEqual(stremioId('e:tmdb:3:1:1', c.imdbOf), { type: 'series', id: 'tt0903747:1:1' });
  assert.deepEqual(stremioId('e:tmdb:3:0:1', c.imdbOf), { type: 'series', id: 'tt0903747:0:1' }, 'specials are season 0');
  assert.equal(stremioId('m:tmdb:2', c.imdbOf), null);
  assert.ok(c.entries.every(e => e.availability === 'unavailable' && e.sourceCount === 0), 'ids never make a title playable');
});

test('B1: a source publication keeps its own IMDb mapping; a TMDB alias resolves to the LORI title', () => {
  const tmdb = parseTmdbPart(doc([film(7, { imdb: 'tt0000007' })])).part;
  const lori = { id: 'lori', entries: [{ workKey: 'm:lori:abc', kind: 'movie', title: 'Seed', titles: { en: 'Seed' }, aliases: [], description: '', year: 2006, genres: [], people: [], posterUrl: null, rating: null, availability: 'playable', sourceCount: 1, lanes: ['catalog'], offers: [], series: null }],
    candidates: new Map(), report: [], tmdbAlias: new Map([['m:tmdb:7', 'm:lori:abc']]) };
  const c = createCatalogService([lori, tmdb]);
  assert.equal(c.imdbOf('m:lori:abc'), 'tt0000007');
  assert.equal(c.imdbOf('m:tmdb:7'), 'tt0000007');
  assert.equal(c.get('m:lori:abc').availability, 'playable');
});

test('B1: feed metadata adds ids later (merge), still metadata only', () => {
  const c = createCatalogService([parseTmdbPart(doc([film(8)])).part]);
  const late = parseTmdbPart(doc([film(9, { imdb: 'tt0000009' })])).part;
  assert.equal(c.merge({ entries: late.entries, extras: late.extras }), true);
  assert.equal(c.imdbOf('m:tmdb:9'), 'tt0000009');
  assert.equal(c.get('m:tmdb:9').availability, 'unavailable');
});

test('B2: row grammar — new standard rows, named genre/collection/service rows; kinds enforced; junk refused', () => {
  for (const id of ['upcoming-movies', 'on_the_air-series', 'anime-series', 'genre-movies-28', 'collection-10', 'service-series-8']) assert.ok(ROW_ID.test(id), id);
  for (const id of ['upcoming-series', 'genre-movies-0', 'collection-x', 'service-movies-8;', 'evil']) assert.ok(!ROW_ID.test(id), id);
  assert.equal(rowKind('collection-10'), 'movie'); assert.equal(rowKind('service-series-8'), 'series');
  const r = parseTmdbPart(doc([film(1), show(2)], [
    { id: 'upcoming-movies', title: 'ignored for standard rows', keys: ['m:tmdb:1', 's:tmdb:2'] },
    { id: 'genre-series-18', title: 'Drama\u0000', keys: ['s:tmdb:2'] },
    { id: 'collection-5', title: 'Saga', keys: ['m:tmdb:1'] },
    { id: 'collection-5', title: 'Duplicate', keys: [] },
    { id: 'evil', keys: ['m:tmdb:1'] }]));
  assert.deepEqual(r.part.rows, [{ id: 'upcoming-movies', keys: ['m:tmdb:1'] }, { id: 'genre-series-18', keys: ['s:tmdb:2'], title: 'Drama' }, { id: 'collection-5', keys: ['m:tmdb:1'], title: 'Saga' }]);
});

test('B2: extras — release date, collection, language, anime, status, episode marks, specials listed', () => {
  const r = parseTmdbPart(doc([film(1, { releaseDate: '2027-02-01', collection: { id: 5, name: 'Saga' }, originalLanguage: 'en' }),
    show(2, { firstAirDate: '2020-01-01', anime: true, originalLanguage: 'ja', status: 'Returning Series', lastEpisode: { season: 1, number: 1, airDate: '2026-12-15' }, nextEpisode: { season: 1, number: 2, airDate: 'soon' } })]));
  const f = r.part.extras.get('m:tmdb:1'), s = r.part.extras.get('s:tmdb:2');
  assert.equal(f.releaseDate, '2027-02-01'); assert.deepEqual(f.collection, { id: 5, name: 'Saga' }); assert.equal(f.anime, false);
  assert.equal(s.releaseDate, '2020-01-01'); assert.equal(s.anime, true); assert.equal(s.originalLanguage, 'ja'); assert.equal(s.status, 'Returning Series');
  assert.deepEqual(s.lastEpisode, { season: 1, number: 1, airDate: '2026-12-15' });
  assert.deepEqual(s.nextEpisode, { season: 1, number: 2, airDate: null }, 'bad date dropped, mark kept');
  assert.deepEqual(s.seasons.map(x => [x.number, x.episodes.map(e => e.title)]), [[0, ['Special']], [1, ['Pilot']]]);
});
