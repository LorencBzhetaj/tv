import test from 'node:test';
import assert from 'node:assert/strict';
import { createLivePilot, liveSources } from '../src/dev-live-hls-pilot.ts';

const flush = () => new Promise(resolve => setImmediate(resolve));
function fixture(t) {
  t.mock.timers.enable({apis:['setTimeout']});
  let now = 0, native = 'NONE', ready, listener, view, message;
  const opens = [];
  const av = {
    getState: () => native,
    open(url) { assert.equal(native, 'NONE'); opens.push(url); native = 'IDLE'; },
    setDisplayRect() {},
    setListener(value) { listener = value; },
    prepareAsync(done) { ready = () => { native = 'READY'; done(); }; },
    play() { assert.ok(['READY','PAUSED'].includes(native)); native = 'PLAYING'; },
    pause() { assert.equal(native, 'PLAYING'); native = 'PAUSED'; },
    stop() { native = 'IDLE'; },
    close() { assert.equal(native, 'IDLE'); native = 'NONE'; },
  };
  const pilot = createLivePilot(av, () => [0,0,1920,1080], (next, text, events) => {
    view = next;
    message = text;
    assert.ok(events.length <= 32);
  }, () => now);
  return {
    av, pilot, opens, listener: () => listener, ready: () => ready(),
    snapshot: () => ({view, message, native}),
    async tick(ms) { now += ms; t.mock.timers.tick(ms); await flush(); },
    async playing() { ready(); await flush(); listener.oncurrentplaytime(0); listener.oncurrentplaytime(1000); },
  };
}

test('A to B to A releases before opening and ignores old callbacks and rapid duplicate input', async t => {
  const f = fixture(t);
  await f.pilot.select('A');
  await f.playing();
  const old = f.listener();
  const switching = f.pilot.select('B');
  await Promise.all(Array.from({length:30}, () => f.pilot.select('A')));
  await switching;
  old.onerror('PLAYER_ERROR_UNKNOWN');
  old.oncurrentplaytime(9000);
  assert.equal(f.snapshot().view, 'Preparing');
  await f.playing();
  await f.pilot.select('A');
  assert.deepEqual(f.opens, [liveSources.A, liveSources.B, liveSources.A]);
  f.ready();
  assert.equal(await f.pilot.stop(), true);
});

test('Back and Home cancel a channel switch while preparation is pending', async t => {
  const f = fixture(t);
  for (const cancel of [() => f.pilot.stop(), () => f.pilot.visibility(false)]) {
    await f.pilot.select('A');
    const switching = f.pilot.select('B');
    const stopping = cancel();
    f.ready();
    await switching;
    assert.equal(await stopping, true);
    assert.equal(f.snapshot().native, 'NONE');
    f.pilot.visibility(true);
  }
  assert.deepEqual(f.opens, [liveSources.A, liveSources.A]);
});

test('failed close keeps ownership and prevents a channel switch or automatic recovery', async t => {
  const f = fixture(t);
  await f.pilot.select('A');
  await f.playing();
  const close = f.av.close;
  f.av.close = () => { throw Error('close failed'); };
  await f.pilot.select('B');
  assert.equal(f.snapshot().view, 'Error');
  assert.deepEqual(f.opens, [liveSources.A]);
  f.av.close = close;
  assert.equal(await f.pilot.stop(), true);
});

test('startup timeout ignores buffering events and retains a pending native owner', async t => {
  const f = fixture(t);
  await f.pilot.select('A');
  f.listener().onbufferingstart();
  await f.tick(14999);
  f.listener().onbufferingcomplete();
  assert.equal(f.snapshot().view, 'Buffering');
  await f.tick(1);
  assert.equal(f.snapshot().view, 'Stopping');
  await f.tick(15000);
  assert.match(f.snapshot().message, /Release failed/);
  assert.deepEqual(f.opens, [liveSources.A]);
  f.ready();
  assert.equal(await f.pilot.stop(), true);
});

test('frozen playback clock and buffering cannot postpone stall or replenish retry budget', async t => {
  const f = fixture(t);
  await f.pilot.select('A');
  await f.playing();
  await f.tick(19999);
  f.listener().oncurrentplaytime(1000);
  f.listener().onbufferingstart();
  f.listener().onbufferingcomplete();
  await f.tick(1);
  assert.equal(f.snapshot().view, 'Recovering');
  await f.tick(500);
  await f.playing();
  await f.tick(20000);
  assert.equal(f.snapshot().view, 'Error');
  await f.tick(500);
  assert.deepEqual(f.opens, [liveSources.A, liveSources.A]);
  await f.pilot.select('A');
  assert.equal(f.opens.length, 3);
  f.ready();
  await f.pilot.stop();
});

test('expired pause offers explicit Go Live and unexpected completion permits only one reopen', async t => {
  const f = fixture(t);
  await f.pilot.select('B');
  await f.playing();
  f.pilot.pause();
  await f.tick(20000);
  f.pilot.resume();
  assert.match(f.snapshot().message, /Pause window expired/);
  assert.equal(f.snapshot().native, 'PAUSED');
  await f.pilot.goLive();
  await f.playing();
  f.listener().onstreamcompleted();
  await flush();
  assert.match(f.snapshot().message, /ended unexpectedly/);
  await f.tick(500);
  await f.playing();
  f.listener().onstreamcompleted();
  await flush();
  assert.equal(f.snapshot().view, 'Error');
  await f.tick(500);
  assert.deepEqual(f.opens, [liveSources.B, liveSources.B, liveSources.B]);
});
