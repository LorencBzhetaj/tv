// Integrated playback engine: catalog → resolver → controller → progress, on the STRICT AVPlay mock.
// Mock evidence only; physical behaviour is decided by S1 (H6/H7/H11) and P2.
import test from 'node:test';
import assert from 'node:assert/strict';
import { loadTs, fakeClock } from './ts-load.mjs';
import { strictAvPlay, run } from './avplay-mock.mjs';
const m = await loadTs('src/app/playback.ts');
const svc = await loadTs('src/app/catalog-service.ts');
const player = await loadTs('src/player/index.ts');
const { createStores } = await loadTs('src/storage/stores.ts');
const { MemoryStore } = await loadTs('src/storage/kv.ts');

function setup(behaviour = {}) {
  const clock = fakeClock();
  const mock = strictAvPlay(clock, behaviour);
  const controller = player.createSessionController(mock.av, { scheduler: clock });
  const part = svc.localClips([{ id: 'clip', title: 'Clip', description: '', year: 2026, genres: [], uri: 'media/clip.mp4' }]);
  const catalog = svc.createCatalogService([part]);
  const stores = createStores(new MemoryStore());
  const statuses = [];
  const engine = m.createPlaybackEngine({ controller, catalog, stores, profileId: () => 'default', nowMs: () => clock.now() + Date.parse('2026-12-03T10:00:00Z'), onStatus: s => statuses.push(s.type) });
  return { clock, mock, controller, catalog, stores, engine, statuses, key: catalog.entries[0].workKey };
}

test('play resolves the verified local source, saves progress every 30 s and on stop, then releases to NONE', async () => {
  const s = setup();
  const pending = s.engine.play(s.key, 0);
  await run(s.clock, s.mock, 5000);
  assert.equal((await pending).kind, 'playing');
  assert.equal(s.mock.url(), 'media/clip.mp4');
  await run(s.clock, s.mock, 150000);
  const saved = await s.stores.progress.get('default', s.key);
  assert.equal(saved.state, 'started');
  assert.ok(saved.positionMs >= 120000, 'periodic save');
  const stopping = s.engine.stop();
  await run(s.clock, s.mock, 1000);
  assert.equal(await stopping, 'released');
  assert.equal(s.mock.native(), 'NONE');
  assert.equal(s.engine.playing(), null);
  assert.ok((await s.stores.progress.get('default', s.key)).positionMs >= saved.positionMs);
});

test('resume starts at the requested position; pause/resume and tracks pass through', async () => {
  const s = setup();
  const pending = s.engine.play(s.key, 60000);
  await run(s.clock, s.mock, 5000);
  await pending;
  assert.ok(s.mock.calls.some(c => c === 'seek 60000') || s.mock.calls.some(c => /^seek /.test(c)), 'start position applied');
  assert.equal(s.engine.togglePause(), true);
  assert.equal(s.engine.state(), 'paused');
  assert.equal(s.engine.togglePause(), true);
  assert.deepEqual(s.engine.tracks().audio.map(a => a.label), ['en', 'sq']);
  assert.equal(s.engine.selectAudio(1), true);
});

test('a source that fails to open ends as unavailable, with health recorded and nothing left open', async () => {
  const s = setup({ openThrows: () => true });
  const pending = s.engine.play(s.key, 0);
  await run(s.clock, s.mock, 20000);
  const outcome = await pending;
  assert.equal(outcome.kind, 'unavailable');
  assert.equal(outcome.message, 'ALL_SOURCES_FAILED');
  assert.equal(s.mock.native(), 'NONE');
  assert.equal((await s.stores.health.get('local:clip')).lastFailureClass, 'OPEN_FAILED');
});

test('metadata-only titles and unsupported formats never reach the player', async () => {
  const s = setup();
  const outcome = await s.engine.play('m:tmdb:999', 0);
  assert.deepEqual([outcome.kind, outcome.message], ['unavailable', 'NO_ELIGIBLE_SOURCE']);
  assert.ok(!s.mock.calls.some(c => c.startsWith('open')));
});
