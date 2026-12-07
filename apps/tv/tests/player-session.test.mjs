// Unified Playback Session Controller against a STRICT AVPlay mock that enforces Samsung's
// documented state table (an illegal call throws InvalidStateError). Mock evidence only:
// no result here establishes behaviour on UE50M70HAUXXH.
import test from 'node:test';
import assert from 'node:assert/strict';
import { loadTs, fakeClock } from './ts-load.mjs';
import { strictAvPlay, run } from './avplay-mock.mjs';

const player = await loadTs('src/player/index.ts');
const policy = { ...player.PROPOSED_POLICY };

function setup(behaviour = {}, overrides = {}) {
  const clock = fakeClock();
  const mock = strictAvPlay(clock, behaviour);
  const controller = player.createSessionController(mock.av, { policy: { ...policy, ...overrides }, scheduler: clock });
  const events = [];
  controller.onEvent(e => events.push(e));
  return { clock, mock, controller, events };
}
const VOD = { stableSourceId: 'src-1', url: 'https://a.example/v.m3u8', kind: 'vod', startPositionMs: null };
const LIVE = { stableSourceId: 'ch-1', url: 'https://a.example/live.m3u8', kind: 'live', startPositionMs: null };
async function started(s, request = VOD) {
  const pending = s.controller.start(request);
  await run(s.clock, s.mock, 5000);
  return pending;
}

test('verified start: playing only after 3 s of media-time advance', async () => {
  const s = setup();
  const pending = s.controller.start(VOD);
  await run(s.clock, s.mock, 2500);
  assert.equal(s.controller.state(), 'starting', 'not yet verified');
  await run(s.clock, s.mock, 2500);
  const r = await pending;
  assert.equal(r.ok, true);
  assert.equal(s.controller.state(), 'playing');
});

test('one owner: a second start while playing is BUSY and never opens a second session', async () => {
  const s = setup();
  assert.equal((await started(s)).ok, true);
  const busy = await s.controller.start(VOD);
  assert.deepEqual([busy.ok, busy.failure], [false, 'BUSY']);
  assert.equal(s.mock.calls.filter(c => c.startsWith('open')).length, 1);
});

test('release reaches NONE; stale callbacks of the old generation are ignored', async () => {
  const s = setup();
  await started(s);
  const old = s.mock.staleListener();
  const p = s.controller.release();
  await s.clock.advance(100);
  assert.equal(await p, 'released');
  assert.equal(s.mock.native(), 'NONE');
  const count = s.events.length;
  old.onerror?.('PLAYER_ERROR_CONNECTION_FAILED'); old.oncurrentplaytime?.(99999); old.onstreamcompleted?.();
  assert.equal(s.events.length, count, 'no events from a released generation');
  assert.equal(s.controller.state(), 'idle');
});

test('hung prepare: PREPARE_TIMEOUT at the startup deadline, then Close reaches NONE', async () => {
  const s = setup({ prepare: () => 'hang' });
  const pending = s.controller.start(VOD);
  await s.clock.advance(14900);
  assert.equal(s.controller.state(), 'preparing');
  await s.clock.advance(500);
  const r = await pending;
  assert.deepEqual([r.ok, r.failure], [false, 'PREPARE_TIMEOUT']);
  assert.equal(s.mock.native(), 'NONE');
});

test('Close that never reaches NONE: RELEASE_FAILED, then PLAYER_STUCK, never a second open', async () => {
  const s = setup({ prepare: () => 'hang', closeStuck: true });
  const pending = s.controller.start(VOD);
  await s.clock.advance(21000);
  const r = await pending;
  assert.deepEqual([r.ok, r.failure], [false, 'RELEASE_FAILED']);
  assert.equal(s.controller.state(), 'stuck');
  const again = await s.controller.start(VOD);
  assert.equal(again.failure, 'PLAYER_STUCK');
  assert.equal(s.mock.calls.filter(c => c.startsWith('open')).length, 1);
});

test('prepare error and open failure are classified with their codes', async () => {
  const a = setup({ prepare: () => 'error' });
  const pa = a.controller.start(VOD); await a.clock.advance(1000);
  assert.deepEqual(await pa, { ok: false, failure: 'NATIVE_ERROR', code: 'PLAYER_ERROR_CONNECTION_FAILED' });
  const b = setup({ openThrows: () => true });
  const r = await b.controller.start(VOD);
  assert.deepEqual([r.failure, r.code], ['OPEN_FAILED', 'PLAYER_ERROR_INVALID_URI']);
  assert.equal(b.mock.native(), 'NONE');
});

test('clock that never advances after play: NO_CLOCK_ADVANCE at the verification deadline', async () => {
  const s = setup({ frozenFrom: () => true });
  const pending = s.controller.start(VOD);
  await run(s.clock, s.mock, 11000);
  const r = await pending;
  assert.equal(r.failure, 'NO_CLOCK_ADVANCE');
  assert.equal(s.mock.native(), 'NONE');
});

test('VOD stall: one same-source reopen at position − 10 s, then the budget is exhausted', async () => {
  const s = setup();
  await started(s);
  await run(s.clock, s.mock, 20000);
  s.mock.emit('onbufferingstart');
  await s.clock.advance(30500);
  await run(s.clock, s.mock, 6000);
  const rec = s.events.find(e => e.type === 'recovering');
  assert.ok(rec && rec.reason === 'STALL', 'recovering after the VOD buffering limit');
  assert.ok(s.events.some(e => e.type === 'recovered'));
  const seek = s.mock.calls.find(c => c.startsWith('seek '));
  assert.ok(seek && Number(seek.split(' ')[1]) > 0, 'resumed near the last position');
  s.mock.emit('onbufferingstart');
  await s.clock.advance(31000);
  const failed = s.events.find(e => e.type === 'failed');
  assert.equal(failed.failure, 'STALL', 'second stall goes to the resolver (fallback)');
  assert.equal(s.mock.native(), 'NONE');
});

test('live frozen clock: two reopens per 10 minutes, the third failure is handed to the resolver', async () => {
  const s = setup();
  await started(s, LIVE);
  for (let i = 0; i < 2; i++) {
    s.mock.freeze(true);
    await run(s.clock, s.mock, 11000);
    s.mock.freeze(false);
    await run(s.clock, s.mock, 6000);
  }
  assert.equal(s.events.filter(e => e.type === 'recovered').length, 2);
  s.mock.freeze(true);
  await run(s.clock, s.mock, 11000);
  const failed = s.events.find(e => e.type === 'failed');
  assert.equal(failed?.failure, 'FROZEN_FRAME');
});

test('every open is preceded by a confirmed NONE across 100 start/release cycles', async () => {
  const s = setup();
  for (let i = 0; i < 100; i++) {
    const r = await started(s);
    assert.equal(r.ok, true, `cycle ${i}`);
    const p = s.controller.release(); await s.clock.advance(100); assert.equal(await p, 'released');
  }
  const log = s.controller.generationLog();
  const opens = log.filter(e => e.event === 'open').length;
  assert.equal(opens, 100);
  for (let i = 0; i < log.length; i++) if (log[i].event === 'open' && i > 0) assert.equal(log[i - 1].event, 'native-none', `open ${i} without prior NONE`);
});

test('live stream completion reopens (R4); VOD completion ends', async () => {
  const live = setup();
  await started(live, LIVE);
  live.mock.emit('onstreamcompleted');
  await run(live.clock, live.mock, 7000);
  assert.ok(live.events.some(e => e.type === 'recovering') && live.events.some(e => e.type === 'recovered'));
  const vod = setup();
  await started(vod);
  vod.mock.emit('onstreamcompleted');
  assert.equal(vod.controller.state(), 'ended');
});

test('network change reopens without consuming the reopen budget (R3)', async () => {
  const s = setup();
  await started(s, LIVE);
  for (let i = 0; i < 3; i++) {
    s.controller.notifyNetwork(false); s.controller.notifyNetwork(true);
    await run(s.clock, s.mock, 7000);
  }
  assert.equal(s.events.filter(e => e.type === 'recovered').length, 3);
  assert.equal(s.events.filter(e => e.type === 'failed').length, 0);
});

test('tracks, selection and pause/resume/seek use only legal native calls', async () => {
  const s = setup();
  await started(s);
  const t = s.controller.tracks();
  assert.deepEqual(t.audio.map(a => a.label), ['en', 'sq']);
  assert.equal(s.controller.selectAudio(1), true);
  assert.equal(s.controller.selectSubtitle('off'), true);
  assert.equal(s.controller.pause(), true);
  assert.equal(s.controller.seekBy(10000), true);
  assert.equal(s.controller.resume(), true);
  assert.ok(s.mock.calls.includes('track AUDIO 1') && s.mock.calls.includes('silent true'));
});

test('one error parser for every pilot payload shape', () => {
  assert.equal(player.avPlayErrorCode('PLAYER_ERROR_CONNECTION_FAILED'), 'PLAYER_ERROR_CONNECTION_FAILED');
  assert.equal(player.avPlayErrorCode({ name: 'PLAYER_ERROR_INVALID_URI' }), 'PLAYER_ERROR_INVALID_URI');
  assert.equal(player.avPlayErrorCode({ type: 'PLAYER_ERROR_NOT_SUPPORTED_FORMAT' }), 'PLAYER_ERROR_NOT_SUPPORTED_FORMAT');
  assert.equal(player.avPlayErrorCode({ name: 'InvalidStateError' }), 'InvalidStateError');
  assert.equal(player.avPlayErrorCode('<script>'), 'unknown');
  assert.equal(player.avPlayErrorCode(42), 'unknown');
  assert.equal(player.PROPOSED_POLICY.verified, false, 'timings stay unverified until S1');
});

test('mini player: one surface resized (never a second stream), kept across states, reset on release; off by default', async () => {
  const { createMiniPlayer, MINI_RECT } = await loadTs('src/player/mini-player.ts');
  const s = setup();
  const rects = []; const orig = s.mock.av.setDisplayRect.bind(s.mock.av);
  s.mock.av.setDisplayRect = (...r) => { rects.push(r); return orig(...r); };
  assert.equal(s.controller.resize(MINI_RECT), false, 'nothing plays: refused');
  assert.equal((await started(s)).ok, true);
  const covering = [];
  const off = createMiniPlayer({ enabled: false, resize: r => s.controller.resize(r), covering: v => covering.push(v) });
  assert.equal(off.shrink(), false); assert.equal(off.state(), 'full');
  const mini = createMiniPlayer({ enabled: true, resize: r => s.controller.resize(r), covering: v => covering.push(v) });
  assert.equal(mini.shrink(), true); assert.deepEqual(rects.at(-1), MINI_RECT); assert.deepEqual(covering, [false]);
  assert.equal(mini.shrink(), false, 'already mini');
  assert.equal(mini.expand(), true); assert.deepEqual(rects.at(-1), [0, 0, 1920, 1080]); assert.deepEqual(covering, [false, true]);
  mini.shrink(); assert.equal(await s.controller.release(), 'released');
  assert.equal(s.controller.resize(MINI_RECT), false, 'released: refused');
  mini.reset(); assert.equal(mini.state(), 'full');
  assert.equal((await started(s)).ok, true);
  assert.deepEqual(rects.at(-1), [0, 0, 1920, 1080], 'next session opens full screen (override cleared on release)');
  const refuse = createMiniPlayer({ enabled: true, resize: () => false, covering: v => covering.push(v) });
  assert.equal(refuse.shrink(), false); assert.equal(refuse.state(), 'full', 'TV refused: stays full, playback untouched');
});

test('forward-jump guard (row 4): an unexplained VOD leap is undone once, a second goes to recovery; user seeks and live are exempt', async () => {
  const s = setup();
  assert.equal((await started(s)).ok, true);
  const before = s.mock.av.getCurrentTime();
  s.mock.tickMedia(200000); await run(s.clock, s.mock, 500);
  assert.ok(s.mock.calls.includes(`seek ${before}`), 'jumped back to the last good position');
  assert.equal(s.controller.state(), 'playing');
  assert.ok(!s.events.some(e => e.type === 'recovering'));
  await run(s.clock, s.mock, 6000);
  assert.equal(s.controller.seekBy(300000), true); await run(s.clock, s.mock, 1000);
  assert.ok(!s.events.some(e => e.type === 'recovering'), 'a seek LORI asked for is not a jump');
  await run(s.clock, s.mock, 6000);
  s.mock.tickMedia(200000); await run(s.clock, s.mock, 500);
  assert.ok(s.events.some(e => e.type === 'recovering' && e.reason === 'FORWARD_JUMP'), 'second leap: recovery');
  const l = setup();
  assert.equal((await started(l, LIVE)).ok, true);
  l.mock.tickMedia(200000); await run(l.clock, l.mock, 500);
  assert.ok(!l.events.some(e => e.type === 'recovering') && !l.mock.calls.some(c => c.startsWith('seek')), 'live is exempt');
});

test('the generation log stays bounded over a long session (soak 2026-12-07), keeping the newest entries', async () => {
  const s = setup();
  for (let i = 0; i < 150; i++) { assert.equal((await started(s)).ok, true); const p = s.controller.release(); await s.clock.advance(100); await p; }
  const log = s.controller.generationLog();
  assert.equal(log.length, player.GENERATION_LOG_MAX);
  assert.equal(log.at(-1).event, 'native-none', 'the newest entry is the last release');
  for (let i = 1; i < log.length; i++) if (log[i].event === 'open') assert.equal(log[i - 1].event, 'native-none');
});
