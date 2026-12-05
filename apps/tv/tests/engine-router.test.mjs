// Dual-engine integration point: the router is a SessionController; Shaka absent or off → AVPlay only
// (today's behaviour); with Shaka enabled, guarded HLS opens on Shaka, engine faults fall back to AVPlay
// after a release (never two decoders), policy refusals never switch engines, outcomes are learned.
import test from 'node:test';
import assert from 'node:assert/strict';
import { loadTs } from './ts-load.mjs';
const R = await loadTs('src/player/engine-router.ts');

function fake(name, result = { ok: true, generation: 1 }) {
  const ls = new Set(), log = [];
  let state = 'idle';
  return { log, emit: e => { for (const l of ls) l(e); },
    async start(req) { log.push(`${name}:start:${req.url}`); const r = typeof result === 'function' ? result() : result; state = r.ok ? 'playing' : 'idle'; return r; },
    async release() { log.push(`${name}:release`); state = 'idle'; return 'released'; },
    pause: () => { log.push(`${name}:pause`); return true; }, resume: () => true, seekBy: () => true, resize: () => true, videoTrack: () => [], tracks: () => ({ audio: [], text: [] }),
    selectAudio: () => true, selectSubtitle: () => true, notifyNetwork: () => {}, onEvent(l) { ls.add(l); return () => ls.delete(l); }, state: () => state, generationLog: () => [name], policy: { name } };
}
const req = url => ({ stableSourceId: 's', url, kind: 'vod', startPositionMs: null });
const memStats = () => { let s = {}; return { get: async () => s, put: async v => { s = v; }, peek: () => s }; };
const capOn = { shakaEnabled: true, mse: true, codecs: {}, tsTransmuxOk: false };

test('format from the URL path', () => {
  assert.equal(R.formatOf('https://a.example/x/master.m3u8?t=1'), 'hls');
  assert.equal(R.formatOf('media/lori-test-clip.mp4'), 'mp4');
  assert.equal(R.formatOf('https://a.example/live.ts'), 'ts');
});

test('today: Shaka absent → every start on AVPlay, delegation and events unchanged', async () => {
  const av = fake('avplay'), stats = memStats();
  const r = R.createEngineRouter({ avplay: av, shaka: null, capabilities: () => capOn, stats, guardApproved: () => true });
  const seen = []; r.onEvent(e => seen.push(e.type));
  assert.deepEqual(await r.start(req('https://a.example/master.m3u8')), { ok: true, generation: 1 });
  assert.equal(r.activeEngine(), 'avplay'); assert.equal(r.lastDecision().reason, 'SHAKA_DISABLED', 'the flag only counts when Shaka is bundled');
  av.emit({ type: 'position', ms: 1, durationMs: 2, generation: 1 }); assert.deepEqual(seen, ['position']);
  assert.equal(r.pause(), true); assert.deepEqual(r.generationLog(), ['avplay']); assert.deepEqual(r.policy, { name: 'avplay' });
  assert.equal(r.state(), 'playing'); assert.equal(await r.release(), 'released');
});

test('Shaka on: guarded HLS opens on Shaka; an engine fault releases Shaka, then AVPlay opens; outcomes learned', async () => {
  const av = fake('avplay'), sh = fake('shaka', { ok: false, failure: 'NATIVE_ERROR', code: 'MEDIA_SOURCE' }), stats = memStats();
  const r = R.createEngineRouter({ avplay: av, shaka: sh, capabilities: () => capOn, stats, guardApproved: () => true });
  const seen = []; r.onEvent(e => seen.push(e.generation));
  const out = await r.start(req('https://a.example/master.m3u8'));
  assert.ok(out.ok); assert.equal(r.activeEngine(), 'avplay');
  assert.deepEqual([...sh.log, ...av.log], ['shaka:start:https://a.example/master.m3u8', 'shaka:release', 'avplay:start:https://a.example/master.m3u8']);
  sh.emit({ type: 'position', ms: 1, durationMs: 2, generation: 9 }); av.emit({ type: 'position', ms: 1, durationMs: 2, generation: 2 });
  assert.deepEqual(seen, [2], 'only the active engine reaches the player');
  await new Promise(r => setTimeout(r, 0));
  assert.deepEqual(stats.peek(), { 'shaka:hls': { ok: 0, fail: 1 }, 'avplay:hls': { ok: 1, fail: 0 } });
});

test('policy refusals never switch engines; MP4 and unguarded origins stay on AVPlay', async () => {
  const av = fake('avplay'), sh = fake('shaka', { ok: false, failure: 'OPEN_FAILED', code: 'ORIGIN_NOT_APPROVED' });
  const r = R.createEngineRouter({ avplay: av, shaka: sh, capabilities: () => capOn, stats: memStats(), guardApproved: () => true });
  const out = await r.start(req('https://a.example/master.m3u8'));
  assert.equal(out.ok, false); assert.equal(av.log.length, 0, 'no AVPlay retry after a policy refusal');
  const r2 = R.createEngineRouter({ avplay: fake('avplay'), shaka: fake('shaka'), capabilities: () => capOn, stats: memStats(), guardApproved: () => false });
  await r2.start(req('https://a.example/master.m3u8')); assert.equal(r2.lastDecision().reason, 'ORIGIN_NOT_ON_GUARD');
  await r2.start(req('https://a.example/film.mp4')); assert.equal(r2.lastDecision().reason, 'PROGRESSIVE_MP4');
});
