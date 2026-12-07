// Rewatching a finished title (owner decision 2026-12-07): "Watched" is kept independently of the new
// playback progress. The rewatch position is tracked and resumable; finishing again refreshes completedAt.
// Host tests plus the real playback save path on the strict AVPlay mock (TV check: next approved install).
import test from 'node:test';
import assert from 'node:assert/strict';
import { loadTs, fakeClock } from './ts-load.mjs';
import { strictAvPlay, run } from './avplay-mock.mjs';
const policy = await loadTs('src/progress/policy.ts');
const vm = await loadTs('src/ui/view-models.ts');
const m = await loadTs('src/app/playback.ts');
const svc = await loadTs('src/app/catalog-service.ts');
const player = await loadTs('src/player/index.ts');
const { createStores } = await loadTs('src/storage/stores.ts');
const { MemoryStore } = await loadTs('src/storage/kv.ts');

const rec = (workKey, state, positionMs, updatedAt, extra = {}) => ({ workKey, positionMs, durationMs: 1200000, state, updatedAt, lastSourceStableId: null, ...extra });
const E = n => `e:tmdb:4242:1:${n}`;
const episodes = [1, 2, 3].map(n => ({ workKey: E(n), seriesKey: 's:tmdb:4242', season: 1, number: n, eligible: true }));
const show = { workKey: 's:tmdb:4242', kind: 'series', title: 'Show', availability: 'playable', offers: [] };

test('mergeProgress keeps completedAt while a finished title is rewatched', () => {
  const done = policy.mergeProgress(undefined, rec(E(1), 'completed', 1150000, '2026-12-01T10:00:00Z'));
  assert.equal(done.completedAt, '2026-12-01T10:00:00Z');
  const rewatch = policy.mergeProgress(done, rec(E(1), 'started', 300000, '2026-12-07T10:00:00Z'));
  assert.equal(rewatch.state, 'started', 'the new position is tracked');
  assert.equal(rewatch.positionMs, 300000);
  assert.equal(rewatch.completedAt, '2026-12-01T10:00:00Z', 'Watched survives the rewatch');
  assert.ok(policy.isWatched(rewatch));
  assert.equal(policy.resumePosition(rewatch), 290000, 'the rewatch resumes 10 s back');
  const again = policy.mergeProgress(rewatch, rec(E(1), 'completed', 1190000, '2026-12-07T11:00:00Z'));
  assert.equal(again.completedAt, '2026-12-07T11:00:00Z', 'finishing again refreshes completedAt');
  assert.equal(policy.mergeProgress(rewatch, null), null, 'below the started rule nothing is written, the stored record stays');
});

test('a record stored before completedAt existed still counts as Watched when rewatched', () => {
  const legacy = rec(E(1), 'completed', 1150000, '2026-11-30T10:00:00Z');
  const rewatch = policy.mergeProgress(legacy, rec(E(1), 'started', 60000, '2026-12-07T10:00:00Z'));
  assert.equal(rewatch.completedAt, '2026-11-30T10:00:00Z');
  assert.equal(policy.isWatched(undefined), false);
  assert.equal(policy.isWatched(rec(E(2), 'started', 60000, 'x')), false, 'started only is not Watched');
});

test('series: rewatching a watched episode never makes it the next episode again', () => {
  const progress = [
    rec(E(1), 'started', 300000, '2026-12-07T10:00:00Z', { completedAt: '2026-12-01T10:00:00Z' }),
    rec(E(2), 'completed', 1150000, '2026-12-02T10:00:00Z', { completedAt: '2026-12-02T10:00:00Z' }),
  ];
  const p = vm.primaryAction(show, { locale: 'en', progress, episodes });
  assert.equal(p.workKey, E(1), 'the rewatch in progress is resumable');
  assert.match(p.label, /^Continue S1 E1 · /);
  assert.equal(policy.nextEpisode(episodes[0], episodes, progress).workKey, E(3), 'E2 is watched, so after E1 comes E3');
  const afterStop = [rec(E(1), 'completed', 1150000, '2026-12-07T11:00:00Z', { completedAt: '2026-12-07T11:00:00Z' }), progress[1]];
  assert.equal(vm.primaryAction(show, { locale: 'en', progress: afterStop, episodes }).label, 'Play S1 E3');
});

test('Continue Watching: a rewatch shows as resume; the next-episode slot skips watched episodes', () => {
  const now = '2026-12-07T12:00:00Z';
  const cw = policy.continueWatching([rec(E(1), 'started', 300000, '2026-12-07T10:00:00Z', { completedAt: '2026-12-01T10:00:00Z' })], episodes, now);
  assert.deepEqual(cw.map(c => [c.workKey, c.kind]), [[E(1), 'resume']]);
  const next = policy.continueWatching([rec(E(1), 'completed', 1150000, '2026-12-07T10:00:00Z'), rec(E(2), 'started', 50000, '2026-12-01T10:00:00Z', { completedAt: '2026-12-01T09:00:00Z' })], episodes, now);
  assert.deepEqual(next.map(c => [c.workKey, c.kind]), [[E(3), 'next']], 'E2 was finished before, so the next unwatched is E3');
});

test('playback save path: a rewatch of a finished title keeps completedAt in the store', async () => {
  const clock = fakeClock(), mock = strictAvPlay(clock, {});
  const controller = player.createSessionController(mock.av, { scheduler: clock });
  const catalog = svc.createCatalogService([svc.localClips([{ id: 'clip', title: 'Clip', description: '', year: 2026, genres: [], uri: 'media/clip.mp4' }])]);
  const stores = createStores(new MemoryStore());
  const engine = m.createPlaybackEngine({ controller, catalog, stores, profileId: () => 'default', nowMs: () => clock.now() + Date.parse('2026-12-07T10:00:00Z') });
  const key = catalog.entries[0].workKey;
  await stores.progress.put('default', { workKey: key, positionMs: 5900000, durationMs: 6000000, state: 'completed', updatedAt: '2026-12-01T10:00:00Z', lastSourceStableId: null, completedAt: '2026-12-01T10:00:00Z' });
  const pending = engine.play(key, 0);
  await run(clock, mock, 5000);
  assert.equal((await pending).kind, 'playing');
  await run(clock, mock, 150000);
  const stopping = engine.stop(); await run(clock, mock, 1000); await stopping;
  const saved = await stores.progress.get('default', key);
  assert.equal(saved.state, 'started', 'the rewatch position is stored');
  assert.ok(saved.positionMs >= 120000);
  assert.equal(saved.completedAt, '2026-12-01T10:00:00Z', 'Watched is kept');
});

test('episode row: Watched, Continue, or both while a watched episode is rewatched (EN/SQ words)', () => {
  const clock = ms => { const s = Math.floor(ms / 1000); return `${String(Math.floor(s / 60)).padStart(2, '0')}:${String(s % 60).padStart(2, '0')}`; };
  const en = { watched: 'Watched', resumeAt: c => `Continue ${c}` }, sq = { watched: 'Parë', resumeAt: c => `Vazhdo ${c}` };
  assert.equal(policy.episodeRowState(undefined, en, clock), '');
  assert.equal(policy.episodeRowState(rec(E(1), 'completed', 1150000, 'x'), en, clock), 'Watched');
  assert.equal(policy.episodeRowState(rec(E(1), 'started', 70000, 'x'), en, clock), 'Continue 01:00');
  const rewatch = rec(E(1), 'started', 70000, 'y', { completedAt: 'x' });
  assert.equal(policy.episodeRowState(rewatch, en, clock), 'Watched · Continue 01:00');
  assert.equal(policy.episodeRowState(rewatch, sq, clock), 'Parë · Vazhdo 01:00');
  assert.equal(policy.episodeRowState(rec(E(1), 'started', 5000, 'y', { completedAt: 'x' }), en, clock), 'Watched', 'a rewatch in its first 10 s keeps only Watched');
});
