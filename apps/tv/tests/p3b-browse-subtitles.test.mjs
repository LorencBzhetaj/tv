// Package 3B / B3 and requirement 4: browse rules (availability states, filters, What tonight, row titles,
// upcoming and episode labels, specials order, collections) and subtitle language priority, including
// add-on subtitle files. DOM-free; synthetic data only.
import test from 'node:test';
import assert from 'node:assert/strict';
import { loadTs } from './ts-load.mjs';
const B = await loadTs('src/app/browse.ts');
const S = await loadTs('src/player/subtitle-priority.ts');
const { addonSubtitles } = await loadTs('src/addons/user-addons.ts');

const e = (k, extra = {}) => ({ workKey: k, kind: 'movie', title: k, titles: {}, aliases: [], description: '', year: 2001, genres: [], people: [], posterUrl: null, rating: null, availability: 'unavailable', sourceCount: 0, lanes: [], offers: [], series: null, ...extra });

test('availability states come only from verified availability and lanes', () => {
  assert.equal(B.availabilityState(e('a', { availability: 'playable', lanes: ['catalog'] })), 'lori');
  assert.equal(B.availabilityState(e('b', { availability: 'playable', lanes: ['user'] })), 'source');
  assert.equal(B.availabilityState(e('c', { availability: 'handoff' })), 'app');
  assert.equal(B.availabilityState(e('d')), 'none');
});

test('filters: playable now, genre, decade, language; options bounded and ordered; cycle returns to any', () => {
  const list = [e('a', { availability: 'playable', lanes: ['catalog'], genres: ['Drama'], year: 1994 }), e('b', { genres: ['Drama', 'Crime'], year: 2008 }), e('c', { genres: ['Comedy'], year: 2009 })];
  const x = k => ({ a: { originalLanguage: 'en' }, b: { originalLanguage: 'it' }, c: { originalLanguage: 'en' } })[k];
  assert.deepEqual(B.applyFilter(list, { ...B.NO_FILTER, playableOnly: true }, x).map(z => z.workKey), ['a']);
  assert.deepEqual(B.applyFilter(list, { ...B.NO_FILTER, genre: 'Drama', decade: 2000 }, x).map(z => z.workKey), ['b']);
  assert.deepEqual(B.applyFilter(list, { ...B.NO_FILTER, language: 'en' }, x).map(z => z.workKey), ['a', 'c']);
  const o = B.filterOptions(list, x);
  assert.deepEqual(o.genres, ['Drama', 'Comedy', 'Crime']); assert.deepEqual(o.decades, [2000, 1990]); assert.deepEqual(o.languages, ['en', 'it']);
  assert.equal(B.cycle(o.decades, null), 2000); assert.equal(B.cycle(o.decades, 2000), 1990); assert.equal(B.cycle(o.decades, 1990), null);
});

test('What tonight never suggests an unplayable or finished title', () => {
  const list = [e('a', { availability: 'playable', lanes: ['catalog'], rating: { value: 6 } }), e('b', { availability: 'playable', lanes: ['user'], rating: { value: 9 } }), e('c', { rating: { value: 10 } })];
  assert.equal(B.whatTonight(list, new Set()), 'b');
  assert.equal(B.whatTonight(list, new Set(['b'])), 'a');
  assert.equal(B.whatTonight([e('c')], new Set()), null);
  assert.equal(B.whatTonight(list, new Set(), () => 99), 'a', 'pick is clamped');
});

test('rows: standard titles are localized keys, named rows keep their name; order and kind per screen', () => {
  assert.equal(B.rowTitleKey('upcoming-movies'), 'rowUpcoming'); assert.equal(B.rowTitleKey('anime-series'), 'rowAnime');
  assert.equal(B.rowTitleKey('genre-movies-28'), null);
  const rows = [{ id: 'genre-movies-28', keys: [] }, { id: 'collection-5', keys: [] }, { id: 'service-movies-8', keys: [] }, { id: 'trending-movies', keys: [] }, { id: 'anime-movies', keys: [] }, { id: 'on_the_air-series', keys: [] }];
  assert.deepEqual(B.rowsFor(rows, 'movie').map(r => r.id), ['trending-movies', 'anime-movies', 'service-movies-8', 'collection-5', 'genre-movies-28']);
  assert.deepEqual(B.rowsFor(rows, 'series').map(r => r.id), ['on_the_air-series']);
});

test('upcoming, new and next episode labels; specials last; collection mates', () => {
  const now = '2026-12-18T10:00:00.000Z';
  assert.equal(B.upcomingDate({ releaseDate: '2027-03-01' }, now), '2027-03-01');
  assert.equal(B.upcomingDate({ releaseDate: '2026-12-18' }, now), null, 'released today is not upcoming');
  assert.deepEqual(B.episodeNews({ lastEpisode: { season: 2, number: 3, airDate: '2026-12-15' } }, now), { kind: 'new', season: 2, number: 3 });
  assert.deepEqual(B.episodeNews({ lastEpisode: { season: 2, number: 3, airDate: '2026-11-01' }, nextEpisode: { season: 2, number: 4, airDate: '2026-12-25' } }, now), { kind: 'next', season: 2, number: 4, date: '2026-12-25' });
  assert.equal(B.episodeNews({}, now), null);
  assert.deepEqual(B.seasonOrder([{ number: 0 }, { number: 2 }, { number: 1 }]).map(s => s.number), [1, 2, 0]);
  const rows = [{ id: 'collection-5', keys: ['m:tmdb:1', 'm:tmdb:2', 'm:tmdb:3'] }];
  assert.deepEqual(B.collectionMates('m:tmdb:2', { collection: { id: 5, name: 'Saga' } }, rows, k => k !== 'm:tmdb:3'), ['m:tmdb:1']);
  assert.deepEqual(B.collectionMates('m:tmdb:2', { collection: null }, rows, () => true), []);
});

test('subtitle priority: default sq → en → it; labels normalized; empty list means off; presets cycle; storage validated', () => {
  assert.deepEqual(S.DEFAULT_SUBTITLE_LANGUAGES, ['sq', 'en', 'it']);
  for (const [l, c] of [['eng', 'en'], ['English [CC]', 'en'], ['sqi', 'sq'], ['Shqip', 'sq'], ['ita', 'it'], ['en-GB', 'en'], ['fr', 'fr'], ['???', null]]) assert.equal(S.normalizeLang(l), c, l);
  const tracks = [{ label: 'fre' }, { label: 'English' }, { label: 'ita' }];
  assert.equal(S.pickSubtitle(tracks, ['sq', 'en', 'it']), 1);
  assert.equal(S.pickSubtitle(tracks, ['it', 'en']), 2);
  assert.equal(S.pickSubtitle(tracks, []), 'off');
  assert.equal(S.pickSubtitle([{ label: 'de' }], ['sq', 'en', 'it']), 'off');
  assert.deepEqual(S.rankSubtitles([{ language: 'de' }, { language: 'eng' }, { language: 'sq' }], ['sq', 'en']).map(s => s.language), ['sq', 'eng', 'de']);
  assert.deepEqual(S.nextPreset(['sq', 'en', 'it']), ['en', 'sq', 'it']);
  assert.deepEqual(S.nextPreset([]), ['sq', 'en', 'it']);
  const store = new Map(), st = { getItem: k => store.get(k) ?? null, setItem: (k, v) => store.set(k, v) };
  assert.deepEqual(S.readSubtitlePriority(st), ['sq', 'en', 'it']);
  S.saveSubtitlePriority(st, []); assert.deepEqual(S.readSubtitlePriority(st), []);
  store.set('lori-tv.subtitles.v1', '["<script>"]'); assert.deepEqual(S.readSubtitlePriority(st), ['sq', 'en', 'it'], 'invalid storage falls back');
  assert.equal(S.presetLabel(['sq', 'en', 'it']), 'Shqip → English → Italiano');
});

test('add-on subtitle files: https, approved origins, language code and SRT/VTT only; bounded', () => {
  const ok = new Set(['https://subs.example']);
  const out = addonSubtitles([
    { url: 'https://subs.example/a.srt', lang: 'sq' }, { url: 'https://subs.example/b.vtt', lang: 'eng' }, { url: 'https://subs.example/a.srt', lang: 'sq' },
    { url: 'http://subs.example/c.srt', lang: 'en' }, { url: 'https://evil.example/d.srt', lang: 'en' }, { url: 'https://subs.example/e.ass', lang: 'en' },
    { url: 'https://subs.example/f.srt', lang: '<b>' }, { url: 'https://u:p@subs.example/g.srt', lang: 'en' }], ok);
  assert.deepEqual(out.map(s => [s.language, s.format, s.url]), [['sq', 'srt', 'https://subs.example/a.srt'], ['eng', 'webvtt', 'https://subs.example/b.vtt']]);
});
