// Package 3, W8: repeated short stalls and placeholder-length files. STRICT AVPlay mock and fake clock:
// SIMULATED evidence only; nothing here establishes behaviour on the Samsung TV.
import test from 'node:test';
import assert from 'node:assert/strict';
import { loadTs, fakeClock } from './ts-load.mjs';
import { strictAvPlay, run } from './avplay-mock.mjs';

const player = await loadTs('src/player/index.ts');
const R = await loadTs('src/resolver/resolver.ts');
const P = await loadTs('src/app/playback.ts');

function setup(behaviour = {}) {
  const clock = fakeClock();
  const mock = strictAvPlay(clock, behaviour);
  const controller = player.createSessionController(mock.av, { policy: { ...player.PROPOSED_POLICY }, scheduler: clock });
  const events = []; controller.onEvent(e => events.push(e));
  return { clock, mock, controller, events };
}
const VOD = { stableSourceId: 'src-1', url: 'https://a.example/v.mp4', kind: 'vod', startPositionMs: null };
async function stall(s, ms) { s.mock.emit('onbufferingstart'); await s.clock.advance(ms); s.mock.emit('onbufferingcomplete'); await run(s.clock, s.mock, 20000); }

test('W8: the third stall of 3 s or more within 5 minutes hands over at once, without a same-source reopen', async () => {
  const s = setup();
  const p = s.controller.start(VOD); await run(s.clock, s.mock, 5000); assert.equal((await p).ok, true);
  await stall(s, 3500); await stall(s, 4000);
  assert.equal(s.events.filter(e => e.type === 'failed').length, 0, 'two stalls do not switch');
  await stall(s, 3000);
  const failed = s.events.filter(e => e.type === 'failed');
  assert.equal(failed.length, 1); assert.equal(failed[0].failure, 'STALL'); assert.equal(failed[0].code, 'repeated-stalls');
  assert.equal(s.events.filter(e => e.type === 'recovering').length, 0, 'no reopen of the stalling source');
  assert.equal(s.mock.native(), 'NONE');
});

test('W8: short pauses and pauses spread over more than 5 minutes never switch', async () => {
  const s = setup();
  const p = s.controller.start(VOD); await run(s.clock, s.mock, 5000); await p;
  for (let i = 0; i < 6; i++) await stall(s, 2500);
  await stall(s, 3500); await run(s.clock, s.mock, 150000); await stall(s, 3500); await run(s.clock, s.mock, 160000); await stall(s, 3500);
  assert.equal(s.events.filter(e => e.type === 'failed').length, 0);
  assert.equal(s.controller.state(), 'playing');
});

test('W8: the resolver moves to the next version at the same minute after repeated stalls', async () => {
  const clock = fakeClock(); const mock = strictAvPlay(clock, {});
  const controller = player.createSessionController(mock.av, { policy: { ...player.PROPOSED_POLICY }, scheduler: clock });
  const cand = id => ({ stableSourceId: id, workKey: 'm:tmdb:1', providerId: 'p', lane: 'catalog', name: id, url: `https://m.example/${id}.mp4`, format: 'mp4', kind: 'vod', qualityLabel: null, groupLabel: null, audioLanguages: [], subtitles: [], refresh: 'static', credentialRef: null, countryWhitelist: null, catalogSourceId: id });
  const r = R.createResolver({ collect: async () => [cand('a'), cand('b')], gate: () => ({ ok: true }), rank: x => x, controller,
    health: { success: async () => {}, failure: async () => {} }, now: clock.now });
  const out = r.resolve({ workKey: 'm:tmdb:1', kind: 'vod', startPositionMs: null }); await run(clock, mock, 6000);
  assert.equal((await out).stableSourceId, 'a');
  await run(clock, mock, 60000);
  for (let i = 0; i < 3; i++) { mock.emit('onbufferingstart'); await clock.advance(3200); mock.emit('onbufferingcomplete'); await run(clock, mock, 10000); }
  await run(clock, mock, 15000);
  assert.equal(r.session().current, 'b', 'the other version plays');
  assert.ok(mock.calls.some(c => c.startsWith('seek ')), 'resumed near the position');
});

test('W8: a file far shorter than the known length is refused and the next source plays', async () => {
  assert.equal(P.shortMedia(60000, 600000, 'vod'), 'short-media');
  assert.equal(P.shortMedia(400000, 600000, 'vod'), null);
  assert.equal(P.shortMedia(60000, 0, 'vod'), null, 'unknown length: no decision');
  assert.equal(P.shortMedia(60000, 600000, 'live'), null);
  const clock = fakeClock(); const mock = strictAvPlay(clock, {});
  const controller = player.createSessionController(mock.av, { policy: { ...player.PROPOSED_POLICY }, scheduler: clock });
  const cand = id => ({ stableSourceId: id, workKey: 'm:tmdb:1', providerId: 'p', lane: 'catalog', name: id, url: `https://m.example/${id}.mp4`, format: 'mp4', kind: 'vod', qualityLabel: null, groupLabel: null, audioLanguages: [], subtitles: [], refresh: 'static', credentialRef: null, countryWhitelist: null, catalogSourceId: id });
  const health = [];
  const r = R.createResolver({ collect: async () => [cand('placeholder'), cand('film')], gate: () => ({ ok: true }), rank: x => x, controller,
    verifyStarted: c => (c.stableSourceId === 'placeholder' ? 'short-media' : null),
    health: { success: async id => health.push('ok ' + id), failure: async (id, f) => health.push('fail ' + id + ' ' + f) }, now: clock.now });
  const out = r.resolve({ workKey: 'm:tmdb:1', kind: 'vod', startPositionMs: null }); await run(clock, mock, 15000);
  const o = await out;
  assert.deepEqual([o.kind, o.stableSourceId], ['playing', 'film']);
  assert.deepEqual(health, ['fail placeholder OPEN_FAILED', 'ok film']);
});

test('W8: buffering after the viewer\'s own seeks is not a stall (TV acceptance 2026-12-12, −10 s did not go back)', async () => {
  const s = setup();
  const p = s.controller.start(VOD); await run(s.clock, s.mock, 5000); await p;
  for (const d of [10000, 10000, -10000, 10000]) { assert.equal(s.controller.seekBy(d), true); s.mock.emit('onbufferingstart'); await s.clock.advance(3500); s.mock.emit('onbufferingcomplete'); await run(s.clock, s.mock, 1500); }
  assert.equal(s.events.filter(e => e.type === 'failed').length, 0, 'four seeks with buffering never hand over');
  assert.equal(s.controller.state(), 'playing');
  await run(s.clock, s.mock, 10000); // past the last seek's grace window
  await stall(s, 3500); await stall(s, 3500); await stall(s, 3500);
  assert.equal(s.events.filter(e => e.type === 'failed' && e.code === 'repeated-stalls').length, 1, 'real stalls still count');
});
