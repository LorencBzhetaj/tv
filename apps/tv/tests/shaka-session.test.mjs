// Shaka/MSE SessionController adapter (dual-engine work item 1): same contract as AVPlay, every request
// guarded before it is made, guard refusals never trigger engine fallback, verified start, bounded release,
// tracks, seek, ended, and it plugs into the engine router (fallback to AVPlay only after 'released').
// Fake Shaka and video on the fake clock: host evidence only; Shaka is not bundled in any LORI build.
import test from 'node:test';
import assert from 'node:assert/strict';
import { loadTs, fakeClock } from './ts-load.mjs';
const S = await loadTs('src/player/shaka-session.ts');
const R = await loadTs('src/player/engine-router.ts');
const { engineFallbackAllowed } = await loadTs('src/player/engine-select.ts');

function fakeVideo() {
  const ls = {};
  return { currentTime: 0, duration: NaN, paused: true, playing: false,
    play() { this.paused = false; this.playing = true; }, pause() { this.paused = true; this.playing = false; },
    addEventListener(t, f) { (ls[t] ??= new Set()).add(f); }, removeEventListener(t, f) { ls[t]?.delete(f); }, fire(t) { for (const f of ls[t] ?? []) f(); }, ls };
}
/** b: { segments: uri[] requested after the manifest, loadMs, failLoad, destroyHangs, advances } */
function fakeShaka(video, b = {}) {
  const log = [];
  class Player {
    constructor() { this.filters = []; this.audio = null; this.text = null; this.visible = false; log.push('new'); }
    async attach(v) { assert.equal(v, video); log.push('attach'); }
    getNetworkingEngine() { return { registerRequestFilter: f => this.filters.push(f) }; }
    configure() {}
    request(type, uri) { for (const f of this.filters) f(type, { uris: [uri] }); log.push(`req:${uri}`); }
    load(uri, start) {
      log.push(`load:${uri}@${start}`);
      return new Promise((resolve, reject) => {
        try { this.request(0, uri); for (const s of b.segments ?? []) this.request(1, s); } catch (e) { return reject(Object.assign(new Error('filter'), { code: 1006, cause: e })); }
        if (b.failLoad) return reject({ code: b.failLoad });
        if (b.loadNever) return;
        video.duration = 60; if (start) video.currentTime = start;
        b.clock.set(resolve, b.loadMs ?? 100);
      });
    }
    destroy() { log.push('destroy'); return b.destroyHangs ? new Promise(() => {}) : Promise.resolve(); }
    getVariantTracks() { return [{ active: true, height: 720, width: 1280, videoCodec: 'avc1.64001f', language: 'en' }]; }
    getAudioTracks() { return [{ language: 'eng' }, { language: 'sqi' }]; }
    selectAudioTrack(t) { this.audio = t.language; log.push(`audio:${t.language}`); }
    getTextTracks() { return [{ language: 'eng' }]; }
    selectTextTrack(t) { this.text = t.language; }
    setTextTrackVisibility(v) { this.visible = v; log.push(`text:${v}`); }
    addEventListener() {}
  }
  return { shaka: { Player }, log };
}
const guard = { check: (uri) => (uri.startsWith('https://media.example/') ? { ok: true } : { ok: false, reason: 'ORIGIN' }) };
async function play(clock, video, ms) { for (let t = 0; t < ms; t += 250) { if (video.playing) video.currentTime += 0.25; await clock.advance(250); } }
const req = (url, extra = {}) => ({ stableSourceId: 's', url, kind: 'vod', startPositionMs: null, ...extra });

function setup(b = {}) {
  const clock = fakeClock(), video = fakeVideo(), f = fakeShaka(video, { ...b, clock });
  const s = S.createShakaSession({ shaka: f.shaka, video, guard, scheduler: clock });
  const states = []; s.onEvent(e => { if (e.type === 'state') states.push(e.state); });
  return { clock, video, s, log: f.log, states };
}

test('verified start on a guarded origin: opening → preparing → starting → playing; tracks, seek, pause, release', async () => {
  const t = setup({ segments: ['https://media.example/seg0.m4s'] });
  const p = t.s.start(req('https://media.example/master.m3u8', { startPositionMs: 30000 }));
  await play(t.clock, t.video, 5000);
  assert.deepEqual(await p, { ok: true, generation: 1 });
  assert.deepEqual(t.states, ['opening', 'preparing', 'starting', 'playing']);
  assert.ok(t.log.includes('load:https://media.example/master.m3u8@30'), 'resume position passed to load in seconds');
  assert.deepEqual(t.s.tracks(), { audio: [{ index: 0, label: 'eng' }, { index: 1, label: 'sqi' }], text: [{ index: 0, label: 'eng' }] });
  assert.equal(t.s.selectAudio(1), true); assert.ok(t.log.includes('audio:sqi'));
  assert.equal(t.s.selectSubtitle(0), true); assert.equal(t.s.selectSubtitle('off'), true); assert.ok(t.log.includes('text:false'));
  assert.deepEqual(JSON.parse(t.s.videoTrack()[0].extra_info), { Width: 1280, Height: 720, fourCC: 'avc1' });
  const at = t.video.currentTime; assert.equal(t.s.seekBy(10000), true); assert.equal(t.video.currentTime, at + 10);
  assert.equal(t.s.seekBy(100000), true); assert.equal(t.video.currentTime, 59, 'clamped 1 s before the end');
  assert.equal(t.s.pause(), true); assert.equal(t.s.state(), 'paused'); assert.equal(t.s.resume(), true);
  assert.equal(t.s.resize([0, 0, 480, 270]), false, 'mini player not claimed on MSE');
  assert.equal(await t.s.release(), 'released'); assert.equal(t.s.state(), 'idle'); assert.ok(t.log.includes('destroy'));
});

test('guard refusal: the off-policy request is never made, failure is a policy code that never falls back to AVPlay', async () => {
  const t = setup({ segments: ['https://evil.example/seg0.m4s'] });
  const p = t.s.start(req('https://media.example/master.m3u8'));
  await play(t.clock, t.video, 2000);
  const r = await p;
  assert.deepEqual(r, { ok: false, failure: 'OPEN_FAILED', code: 'guard-ORIGIN' });
  assert.ok(!t.log.some(l => l.includes('evil.example')), 'refused before the request');
  assert.ok(t.log.includes('destroy')); assert.equal(t.s.state(), 'idle');
  assert.equal(engineFallbackAllowed(r.failure, r.code), false);
});

test('engine faults are classified for fallback: decode error, startup deadline, no clock advance; BUSY while active', async () => {
  const dec = setup({ failLoad: 3016 }); const p1 = dec.s.start(req('https://media.example/a.m3u8')); await play(dec.clock, dec.video, 1000);
  const r1 = await p1; assert.deepEqual(r1, { ok: false, failure: 'NATIVE_ERROR', code: 'SHAKA_3016' }); assert.equal(engineFallbackAllowed(r1.failure, r1.code), true);
  const slow = setup({ loadNever: true }); const p2 = slow.s.start(req('https://media.example/a.m3u8')); await play(slow.clock, slow.video, 16000);
  const r2 = await p2; assert.equal(r2.failure, 'PREPARE_TIMEOUT'); assert.equal(engineFallbackAllowed(r2.failure, r2.code), true);
  const frozen = setup(); frozen.video.play = function () { this.paused = false; }; // never advances
  const p3 = frozen.s.start(req('https://media.example/a.m3u8')); await play(frozen.clock, frozen.video, 12000);
  const r3 = await p3; assert.equal(r3.failure, 'NO_CLOCK_ADVANCE');
  const busy = setup(); const p4 = busy.s.start(req('https://media.example/a.m3u8'));
  assert.deepEqual(await busy.s.start(req('https://media.example/b.m3u8')), { ok: false, failure: 'BUSY', code: 'opening' });
  await play(busy.clock, busy.video, 5000); assert.equal((await p4).ok, true);
});

test('release during load cancels the start; a destroy that hangs reports stuck within the release budget', async () => {
  const t = setup({ loadMs: 3000 });
  const p = t.s.start(req('https://media.example/a.m3u8'));
  await play(t.clock, t.video, 500);
  const rel = t.s.release(); await play(t.clock, t.video, 500);
  assert.equal(await rel, 'released');
  await play(t.clock, t.video, 4000);
  assert.deepEqual(await p, { ok: false, failure: 'CANCELLED', code: 'released' });
  const h = setup({ destroyHangs: true }); const ps = h.s.start(req('https://media.example/a.m3u8')); await play(h.clock, h.video, 5000); await ps;
  const r = h.s.release(); await play(h.clock, h.video, 6000);
  assert.equal(await r, 'stuck'); assert.equal(h.s.state(), 'stuck');
  assert.deepEqual(await h.s.start(req('https://media.example/a.m3u8')), { ok: false, failure: 'PLAYER_STUCK', code: 'stuck' });
});

test('VOD end emits ended; positions are reported while playing (live reports no duration)', async () => {
  const t = setup(); const pos = []; t.s.onEvent(e => { if (e.type === 'position') pos.push(e); if (e.type === 'ended') pos.push('ended'); });
  const p = t.s.start(req('https://media.example/a.m3u8')); await play(t.clock, t.video, 5000); await p;
  await play(t.clock, t.video, 2100); assert.ok(pos.some(e => e.durationMs === 60000));
  t.video.fire('ended'); assert.equal(pos.at(-1), 'ended'); assert.equal(t.s.state(), 'ended');
  const l = setup(); const lp = []; l.s.onEvent(e => { if (e.type === 'position') lp.push(e.durationMs); });
  const q = l.s.start(req('https://media.example/live.m3u8', { kind: 'live' })); await play(l.clock, l.video, 6000); await q;
  await play(l.clock, l.video, 2100); assert.ok(lp.length && lp.every(d => d === 0));
});

test('in the router: a Shaka engine fault releases Shaka first, then AVPlay opens; a guard refusal stays refused', async () => {
  const mkAv = () => { const log = []; let st = 'idle'; return { log, async start(r) { log.push(`avplay:${r.url}`); st = 'playing'; return { ok: true, generation: 9 }; }, async release() { st = 'idle'; return 'released'; },
    pause: () => true, resume: () => true, seekBy: () => true, resize: () => true, videoTrack: () => [], tracks: () => ({ audio: [], text: [] }), selectAudio: () => true, selectSubtitle: () => true, notifyNetwork() {}, onEvent: () => () => {}, state: () => st, generationLog: () => [], policy: {} }; };
  const stats = () => { let s = {}; return { get: async () => s, put: async v => { s = v; } }; };
  const cap = () => ({ shakaEnabled: true, mse: true, codecs: {}, tsTransmuxOk: false });
  const fault = setup({ failLoad: 3016 }), av = mkAv();
  const router = R.createEngineRouter({ avplay: av, shaka: fault.s, capabilities: cap, stats: stats(), guardApproved: () => true });
  const p = router.start(req('https://media.example/master.m3u8')); await play(fault.clock, fault.video, 2000);
  assert.deepEqual(await p, { ok: true, generation: 9 }); assert.equal(router.activeEngine(), 'avplay');
  assert.ok(fault.log.includes('destroy'), 'Shaka destroyed before AVPlay opened'); assert.deepEqual(av.log, ['avplay:https://media.example/master.m3u8']);
  const refused = setup({ segments: ['https://evil.example/x.m4s'] }), av2 = mkAv();
  const r2 = R.createEngineRouter({ avplay: av2, shaka: refused.s, capabilities: cap, stats: stats(), guardApproved: () => true });
  const q = r2.start(req('https://media.example/master.m3u8')); await play(refused.clock, refused.video, 2000);
  assert.equal((await q).code, 'guard-ORIGIN'); assert.deepEqual(av2.log, [], 'a policy refusal never reaches AVPlay');
});
