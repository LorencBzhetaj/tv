import test from 'node:test';
import assert from 'node:assert/strict';
import { build } from 'esbuild';
import { root } from '../scripts/lib.mjs';

const bundle = await build({
  entryPoints: [root + '/src/dev-hls-pilot.ts'], bundle: true, write: false, format: 'esm', platform: 'node',
});
const { createHlsPilot } = await import('data:text/javascript;base64,' + Buffer.from(bundle.outputFiles[0].contents).toString('base64'));

function fixture(timeout = 100) {
  let state = 'NONE', ready, fail, listener, seekReady, opens = 0, plays = 0;
  const seeks = [];
  let view, timeline;
  const av = {
    getState: () => state,
    open(url) { assert.equal(url, 'fixture-only'); assert.equal(state, 'NONE'); opens++; state = 'IDLE'; },
    setListener(value) { listener = value; },
    setDisplayRect() { assert.equal(state, 'IDLE'); },
    prepareAsync(ok, reject) { assert.equal(state, 'IDLE'); ready = () => { state = 'READY'; ok(); }; fail = reject; },
    play() { assert.ok(['READY', 'PAUSED'].includes(state)); plays++; state = 'PLAYING'; },
    pause() { assert.equal(state, 'PLAYING'); state = 'PAUSED'; },
    getCurrentTime: () => 1000,
    getDuration: () => 90000,
    seekTo(time, done) { assert.equal(state, 'PAUSED'); seeks.push(time); seekReady = done; },
    stop() { assert.ok(['READY', 'PLAYING', 'PAUSED'].includes(state)); state = 'IDLE'; },
    close() { assert.equal(state, 'IDLE'); state = 'NONE'; },
  };
  const player = createHlsPilot(av, 'fixture-only', () => [0,0,1920,1080], (next, entries) => {
    view = next;
    timeline = entries;
  }, timeout);
  return {player, av, ready: () => ready(), fail: error => fail(error), snapshot: () => ({view, timeline, opens, plays, state}),
    listener: () => listener, seeks, finishSeek: () => seekReady()};
}

test('paused seek clamps position and defers resume and release while native seek is pending', async () => {
  const f = fixture();
  const play = f.player.play();
  f.ready();
  await play;
  f.player.pause();
  f.player.seek(-3000);
  f.player.seek(3000);
  assert.deepEqual(f.seeks, [0]);
  await f.player.play();
  assert.equal(f.snapshot().view, 'Paused');
  const stop = f.player.stop();
  assert.equal(f.snapshot().state, 'PAUSED');
  f.finishSeek();
  assert.equal(await stop, true);
  assert.equal(f.snapshot().state, 'NONE');
});

test('pilot serializes Play, reports buffering and closes on completion before explicit replay', async () => {
  const f = fixture();
  assert.equal(f.snapshot().view, 'Ready');
  const first = f.player.play();
  assert.equal(f.snapshot().view, 'Preparing');
  await f.player.play();
  const old = f.listener();
  old.onbufferingstart();
  assert.equal(f.snapshot().view, 'Buffering');
  for (let i = 0; i <= 100; i++) old.onbufferingprogress(i);
  assert.equal(f.snapshot().timeline.length, 32);
  old.onbufferingcomplete();
  assert.equal(f.snapshot().view, 'Preparing');
  f.ready();
  await first;
  assert.equal(f.snapshot().view, 'Playing');
  assert.equal(f.snapshot().opens, 1);
  f.player.pause();
  assert.equal(f.snapshot().view, 'Paused');
  await f.player.play();
  old.onstreamcompleted();
  await new Promise(resolve => setImmediate(resolve));
  assert.equal(f.snapshot().view, 'Completed');
  assert.equal(f.snapshot().state, 'NONE');
  old.onerror('PLAYER_ERROR_UNKNOWN');
  assert.equal(f.snapshot().view, 'Completed');
  const replay = f.player.play();
  f.ready();
  await replay;
  assert.equal(f.snapshot().opens, 2);
  assert.equal(await f.player.stop(), true);
});

test('Back/Stop during buffering waits for prepare and suppresses late play and callbacks', async () => {
  const f = fixture();
  const play = f.player.play();
  const old = f.listener();
  old.onbufferingstart();
  const stopping = f.player.stop();
  assert.equal(f.snapshot().view, 'Stopping');
  assert.equal(f.player.stop(), stopping);
  old.onbufferingcomplete();
  assert.equal(f.snapshot().view, 'Stopping');
  f.ready();
  await play;
  assert.equal(await stopping, true);
  assert.equal(f.snapshot().plays, 0);
  assert.equal(f.snapshot().state, 'NONE');
  old.onbufferingstart();
  assert.equal(f.snapshot().view, 'Ready');
});

test('prepare failure redacts native data and recovery requires explicit Play', async () => {
  const f = fixture();
  const play = f.player.play();
  f.fail('credential-bearing URL');
  await play;
  assert.equal(f.snapshot().view, 'Error');
  assert.match(f.snapshot().timeline.join(' '), /prepare error unclassified/);
  assert.doesNotMatch(f.snapshot().timeline.join(' '), /credential-bearing/);
  await f.player.play();
  assert.equal(f.snapshot().opens, 1);
  assert.equal(await f.player.stop(), true);
  assert.equal(f.snapshot().state, 'NONE');
  const next = f.player.play();
  f.ready();
  await next;
  assert.equal(f.snapshot().plays, 1);
  await f.player.stop();
});

test('prepare and release deadlines preserve ownership until the native callback settles', async t => {
  t.mock.timers.enable({apis:['setTimeout']});
  const f = fixture();
  const play = f.player.play();
  t.mock.timers.tick(100);
  await play;
  assert.equal(f.snapshot().view, 'Error');
  const stop = f.player.stop();
  t.mock.timers.tick(100);
  assert.equal(await stop, false);
  assert.equal(f.snapshot().state, 'IDLE');
  await f.player.play();
  assert.equal(f.snapshot().opens, 1);
  f.ready();
  assert.equal(await f.player.stop(), true);
  assert.equal(f.snapshot().plays, 0);
  assert.equal(f.snapshot().state, 'NONE');
});
