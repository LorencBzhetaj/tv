// B5 view models: AC-DET-3/4, AC-HOME-1/2, AC-SRCH-4/6, AC-WL-2. Fixture evidence only.
import test from 'node:test';
import assert from 'node:assert/strict';
import { loadTs } from './ts-load.mjs';
const v = await loadTs('src/ui/view-models.ts');
const { createSearchIndex } = await loadTs('src/search/index.ts');

const entry = (workKey, kind, title, availability = 'playable', extra = {}) => ({ workKey, kind, title, titles: { en: title }, aliases: [], description: '', year: 2000, genres: [], people: [],
  posterUrl: null, rating: null, availability, sourceCount: availability === 'playable' ? 1 : 0, lanes: availability === 'playable' ? ['catalog'] : [], offers: [], series: null, ...extra });
const rec = (workKey, positionMs, durationMs, state, updatedAt = '2026-12-01T10:00:00Z') => ({ workKey, positionMs, durationMs, state, updatedAt, lastSourceStableId: null });
const ep = (s, n, eligible = true) => ({ workKey: `e:tmdb:1399:${s}:${n}`, seriesKey: 's:tmdb:1399', season: s, number: n, eligible });
const episodes = [ep(1, 1), ep(1, 2), ep(2, 5), ep(2, 6)];
const movie = entry('m:tmdb:10331', 'movie', 'Night of the Living Dead');
const series = entry('s:tmdb:1399', 'series', 'A Series');

test('AC-DET-3: all six primary-button states', () => {
  const ctx = (progress, extra = {}) => ({ locale: 'en', progress, episodes, ...extra });
  assert.equal(v.primaryAction(movie, ctx([])).label, 'Play');
  const started = v.primaryAction(movie, ctx([rec(movie.workKey, 754000, 5760000, 'started')]));
  assert.deepEqual([started.label, started.startMs], ['Continue 12:24', 744000], 'resume 10 s before the saved point');
  assert.equal(v.primaryAction(series, ctx([])).label, 'Play S1 E1');
  assert.equal(v.primaryAction(series, ctx([rec('e:tmdb:1399:2:5', 130000, 3000000, 'started')])).label, 'Continue S2 E5 · 02:00');
  assert.equal(v.primaryAction(series, ctx([rec('e:tmdb:1399:2:5', 2900000, 3000000, 'completed')])).label, 'Play S2 E6');
  const blocked = v.primaryAction(movie, ctx([], { blockedReason: 'PIN required' }));
  assert.deepEqual([blocked.kind, blocked.label], ['unavailable', 'Unavailable – PIN required']);
  assert.equal(v.primaryAction(movie, { locale: 'en', progress: [rec(movie.workKey, 4000000, 4000000, 'started')] }).label, 'Continue 1:06:30', 'hours shown when needed');
  assert.equal(v.primaryAction(series, { locale: 'en', progress: [], episodes: [ep(1, 1, false)] }).kind, 'unavailable', 'no eligible episode');
  assert.equal(v.primaryAction(movie, { locale: 'sq', progress: [] }).label, 'Luaj');
});

test('AC-DET-4: metadata-only titles never get Play', () => {
  const handoff = entry('m:tmdb:278', 'movie', 'Shawshank', 'handoff', { offers: [{ workKey: 'm:tmdb:278', appName: 'Netflix', appId: null, url: null, offerType: 'subscription', sourceRef: 't' }] });
  const none = entry('m:tmdb:999', 'movie', 'Amélie', 'unavailable');
  for (let i = 0; i < 20; i++) {
    const e = i % 2 ? handoff : none;
    const a = v.primaryAction(e, { locale: 'en', progress: [rec(e.workKey, 600000, 6000000, 'started')] });
    assert.notEqual(a.kind, 'play');
  }
  assert.equal(v.primaryAction(handoff, { locale: 'en', progress: [] }).label, 'Available in Netflix');
  assert.equal(v.primaryAction(none, { locale: 'en', progress: [] }).label, 'Not available');
  assert.deepEqual(v.sourcesPanel(none, [{ stableSourceId: 'x', label: 'X', quality: null, lane: 'user' }]), [], 'no Sources panel for metadata-only');
});

test('AC-HOME-1/2: rails, empty Continue hidden, ≤ 20 newest first, unavailable not promoted', () => {
  const entries = [movie, series, entry('c:p:ch1', 'channel', 'News 24'), entry('m:tmdb:999', 'movie', 'Amélie', 'unavailable'),
    entry('m:tmdb:278', 'movie', 'Shawshank', 'handoff', { offers: [{ workKey: 'm:tmdb:278', appName: 'Netflix', appId: null, url: null, offerType: 'subscription', sourceRef: 't' }] })];
  const empty = v.homeModel(entries, { continueWatching: [], progress: [], watchlist: [] });
  assert.deepEqual(empty.rails.map(r => r.id), ['live', 'movies', 'series', 'elsewhere']);
  assert.deepEqual(empty.initialFocus, { rail: 'live', workKey: 'c:p:ch1' });
  assert.ok(!empty.rails.flatMap(r => r.cards).some(c => c.availability === 'unavailable'));
  const many = Array.from({ length: 25 }, (_, i) => entry(`m:tmdb:${5000 + i}`, 'movie', `M${i}`));
  const cw = many.map((e, i) => ({ workKey: e.workKey, kind: 'resume', positionMs: 1000, updatedAt: `2026-11-${String(i + 1).padStart(2, '0')}T00:00:00Z` }));
  const home = v.homeModel([...entries, ...many], { continueWatching: cw, progress: [rec('m:tmdb:5024', 300000, 600000, 'started')], watchlist: [{ workKey: series.workKey, addedAt: 'x' }] });
  const cont = home.rails[0];
  assert.equal(cont.id, 'continue');
  assert.equal(cont.cards.length, 20);
  assert.equal(cont.cards[0].workKey, 'm:tmdb:5024', 'newest first');
  assert.equal(cont.cards[0].progress, 0.5);
  assert.ok(home.rails.some(r => r.id === 'watchlist'));
});

test('AC-SRCH-4/6 search model and AC-WL-2 nearest survivor', () => {
  const entries = [movie, entry('m:tmdb:999', 'movie', 'Night Shift', 'unavailable'),
    entry('m:tmdb:278', 'movie', 'Night Train', 'handoff', { offers: [{ workKey: 'm:tmdb:278', appName: 'Netflix', appId: null, url: null, offerType: 'subscription', sourceRef: 't' }] })];
  const idx = createSearchIndex(entries);
  const m = v.searchModel(idx.search('night'));
  assert.deepEqual(m.groups.map(g => g.id), ['playable', 'handoff', 'unavailable']);
  assert.equal(m.groups[1].cards[0].badge, 'Netflix');
  const none = v.searchModel(idx.search('zzz'));
  assert.deepEqual([none.empty, none.actions], [true, ['clear', 'edit']]);
  assert.equal(v.nearestSurvivor(['a', 'b', 'c'], 'b'), 'c');
  assert.equal(v.nearestSurvivor(['a', 'b', 'c'], 'c'), 'b');
  assert.equal(v.nearestSurvivor(['a'], 'a'), null);
});

test('search: titles with the same name carry their year; unique names stay as they are', async () => {
  const { searchModel } = await loadTs('src/ui/view-models.ts');
  const hit = (workKey, title, year) => ({ entry: { workKey, title, year, posterUrl: null, availability: 'unavailable', offers: [] } });
  const m = searchModel({ hits: [hit('s:tmdb:121', 'Doctor Who', 1963), hit('s:tmdb:57243', 'Doctor Who', 2005), hit('s:tmdb:1', 'Doctor Foster', 2015)], people: [] });
  assert.deepEqual(m.groups[0].cards.map(c => c.title), ['Doctor Who (1963)', 'Doctor Who (2005)', 'Doctor Foster']);
});
