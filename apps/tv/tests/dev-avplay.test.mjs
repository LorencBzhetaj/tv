import test from 'node:test';
import assert from 'node:assert/strict';
import { openDiagnosticAvPlay } from '../src/dev-avplay.ts';
import { createPlayback } from '../src/dev-playback.ts';

function fixture() {
  const calls = [];
  const states = [];
  let state = 'NONE';
  let ready, rejected, listener;
  const av = {
    getState: () => state,
    open(uri) { calls.push(['open', uri]); state = 'IDLE'; },
    setListener(value) { listener = value; },
    setDisplayRect(...rect) { calls.push(rect); },
    setDisplayMethod() {},
    prepareAsync(ok, fail) { ready = () => { state = 'READY'; ok(); }; rejected = fail; },
    play() { calls.push('play'); state = 'PLAYING'; },
    pause() { calls.push('pause'); state = 'PAUSED'; },
    stop() { calls.push('stop'); state = 'IDLE'; },
    close() { calls.push('close'); state = 'NONE'; },
  };
  const environment = { webapis: { avplay: av }, tizen: { filesystem: {
    pathExists: path => path === 'wgt-package/test-movie.mp4',
    isFile: () => true, toURI: () => 'file:///fixture/test-movie.mp4',
  } } };
  const open = report => openDiagnosticAvPlay(environment, () => [0, 0, 640, 360], report, 100);
  const player = createPlayback(open, status => states.push(status));
  return { calls, states, av, open, player, environment, ready: () => ready(), fail: () => rejected(),
    lateError: () => listener.onerror(), ended: () => listener.onstreamcompleted() };
}

test('fixed packaged URI prepares once, then plays, pauses, resumes and closes', async () => {
  const f = fixture();
  const playing = f.player.play();
  assert.deepEqual(f.calls[0], ['open', 'file:///fixture/test-movie.mp4']);
  f.player.pause();
  assert.equal(f.states.at(-1), 'loading');
  f.ready();
  await playing;
  f.player.pause();
  await f.player.play();
  f.ended();
  await f.player.stop();
  assert.deepEqual(f.calls.slice(2), ['play', 'pause', 'play', 'stop', 'close']);
  assert.deepEqual(f.states, ['loading', 'playing', 'paused', 'loading', 'playing', 'ended', 'idle']);
});

test('Back-style release waits for prepare and suppresses late play and callbacks', async () => {
  const f = fixture();
  const playing = f.player.play();
  const closing = f.player.stop();
  assert.throws(() => f.open(() => {}), /already owned/);
  await f.player.play();
  assert.equal(f.calls.includes('close'), false);
  f.ready();
  await Promise.all([playing, closing]);
  f.lateError();
  assert.equal(f.calls.includes('play'), false);
  assert.deepEqual(f.calls.slice(-2), ['stop', 'close']);
  assert.deepEqual(f.states, ['loading', 'idle']);
  await f.open(() => {}).release();
});

test('prepare failure and missing file surface controlled errors and release ownership', async () => {
  const f = fixture();
  const playing = f.player.play();
  f.fail();
  await playing;
  assert.equal(f.states.at(-1), 'error');
  await f.player.stop();
  f.environment.tizen.filesystem.isFile = () => false;
  await f.player.play();
  assert.equal(f.states.at(-1), 'error');
  assert.equal(f.calls.filter(Array.isArray).length, 2);
  await f.player.stop();
});

test('prepare timeout keeps ownership until the callback settles and close succeeds', async t => {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  const f = fixture();
  const playing = f.player.play();
  t.mock.timers.tick(100);
  await playing;
  assert.equal(f.states.at(-1), 'error');
  const closing = assert.rejects(f.player.stop(), /did not settle/);
  t.mock.timers.tick(100);
  await closing;
  assert.throws(() => f.open(() => {}), /already owned/);
  f.ready();
  await f.player.stop();
  assert.equal(f.states.at(-1), 'idle');
});

test('failed close prevents reopening and can be retried', async () => {
  const f = fixture();
  const playing = f.player.play();
  f.ready();
  await playing;
  const close = f.av.close;
  f.av.close = () => { throw new Error('close failed'); };
  await assert.rejects(f.player.stop(), /close failed/);
  assert.throws(() => f.open(() => {}), /already owned/);
  f.av.close = close;
  await f.player.stop();
  assert.equal(f.states.at(-1), 'idle');
});
