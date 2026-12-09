// Bounded retry primitives (DEC-24 N8b: ~1,940 retries in 4 min without backoff must never happen in LORI).
import test from 'node:test';
import assert from 'node:assert/strict';
import { loadTs, fakeClock } from './ts-load.mjs';
import { strictAvPlay, run } from './avplay-mock.mjs';

const b = await loadTs('src/net/backoff.ts');
const player = await loadTs('src/player/index.ts');
const ctl = await loadTs('src/player/session-controller.ts');

test('backoff grows exponentially, is capped, and jitter stays within ±20 %', () => {
  const mid = () => 0.5;
  assert.deepEqual([0, 1, 2, 3, 4, 5, 6].map(n => b.backoffDelayMs(n, { baseMs: 500, maxMs: 16000, random: mid })), [500, 1000, 2000, 4000, 8000, 16000, 16000]);
  for (let n = 0; n < 8; n++) for (const r of [0, 0.999]) {
    const d = b.backoffDelayMs(n, { baseMs: 500, maxMs: 16000, random: () => r }), nominal = Math.min(16000, 500 * 2 ** n);
    assert.ok(d >= Math.max(250, nominal * 0.8 - 1) && d <= Math.min(16000, nominal * 1.2 + 1), `attempt ${n}: ${d}`);
  }
  assert.equal(b.backoffDelayMs(-3, { baseMs: 500, maxMs: 16000, random: mid }), 500);
  assert.equal(b.backoffDelayMs(Number.NaN, { baseMs: 500, maxMs: 16000, random: mid }), 500);
  assert.equal(b.backoffDelayMs(1e9, { baseMs: 500, maxMs: 16000, random: mid }), 16000);
});

test('a retry loop over 4 minutes of network loss makes a bounded number of attempts', () => {
  // The N8b scenario: every attempt fails at once. With LORI's backoff (2 s base, 15 s cap) 4 minutes allow ~20, not ~1,940.
  let t = 0, attempts = 0;
  while (t < 240000) { attempts++; t += b.backoffDelayMs(attempts - 1, { baseMs: 2000, maxMs: 15000, random: () => 0 }); }
  assert.ok(attempts <= 25, `${attempts} attempts`);
});

test('window budget allows max uses per window and refills after it', () => {
  let now = 0; const w = b.createWindowBudget(4, 600000, () => now);
  assert.deepEqual([1, 2, 3, 4, 5].map(() => w.take()), [true, true, true, true, false]);
  assert.equal(w.remaining(), 0);
  now = 600001; assert.equal(w.take(), true); assert.equal(w.remaining(), 3);
  w.reset(); assert.equal(w.remaining(), 4);
});

function fakeNet(online) {
  const ls = new Set();
  return { net: { isOnline: () => online, onOnline: l => { ls.add(l); return () => ls.delete(l); } }, up() { online = true; for (const l of [...ls]) l(); }, listeners: () => ls.size };
}

test('waitForOnline: immediate when online, resolves on the online event, times out, is cancellable, leaves no listener', async () => {
  assert.equal(await b.waitForOnline(fakeNet(true).net, { timeoutMs: 1000 }), 'online');
  const a = fakeNet(false); const p = b.waitForOnline(a.net, { timeoutMs: 60000 }); a.up(); assert.equal(await p, 'online'); assert.equal(a.listeners(), 0);
  const c = fakeNet(false); const clock = fakeClock();
  const q = b.waitForOnline(c.net, { timeoutMs: 5000, setTimer: (fn, ms) => clock.set(fn, ms), clearTimer: h => clock.clear(h) });
  await clock.advance(5001); assert.equal(await q, 'timeout'); assert.equal(c.listeners(), 0);
  const d = fakeNet(false); const ac = new AbortController(); const r = b.waitForOnline(d.net, { timeoutMs: 60000, signal: ac.signal }); ac.abort();
  assert.equal(await r, 'cancelled'); assert.equal(d.listeners(), 0);
  assert.equal(await b.waitForOnline(fakeNet(false).net, { timeoutMs: 1, signal: AbortSignal.abort() }), 'cancelled');
});

test('controller: network-change reopens are capped per 10 min; then the normal budget applies and the resolver gets the failure', async () => {
  const clock = fakeClock(); const mock = strictAvPlay(clock, {});
  const c = player.createSessionController(mock.av, { policy: { ...player.PROPOSED_POLICY }, scheduler: clock, random: () => 0.5 });
  const events = []; c.onEvent(e => events.push(e));
  const pending = c.start({ stableSourceId: 'ch-1', url: 'https://a.example/live.m3u8', kind: 'live', startPositionMs: null });
  await run(clock, mock, 5000); assert.equal((await pending).ok, true);
  const flaps = ctl.NETWORK_REOPENS.max + player.PROPOSED_POLICY.liveReopens.max + 2;
  for (let i = 0; i < flaps; i++) { c.notifyNetwork(false); c.notifyNetwork(true); await run(clock, mock, 25000); }
  const recovered = events.filter(e => e.type === 'recovered').length, failed = events.filter(e => e.type === 'failed');
  assert.equal(recovered, ctl.NETWORK_REOPENS.max + player.PROPOSED_POLICY.liveReopens.max, 'network reopens, then the live window budget');
  assert.ok(failed.length >= 1, 'a flapping network finally hands the session to the resolver instead of reopening forever');
  const opens = mock.calls.filter(x => x.startsWith('open')).length;
  assert.ok(opens <= 1 + recovered, `${opens} native opens`);
});

test('controller: reopen delays grow between recoveries in one session', async () => {
  const clock = fakeClock(); const mock = strictAvPlay(clock, {});
  const c = player.createSessionController(mock.av, { policy: { ...player.PROPOSED_POLICY }, scheduler: clock, random: () => 0.5 });
  const pending = c.start({ stableSourceId: 'ch-1', url: 'https://a.example/live.m3u8', kind: 'live', startPositionMs: null });
  await run(clock, mock, 5000); await pending;
  const gaps = [];
  for (let i = 0; i < 3; i++) {
    c.notifyNetwork(false); c.notifyNetwork(true);
    const before = mock.calls.length; const t0 = clock.now();
    let opened = null;
    for (let ms = 0; ms < 30000 && opened === null; ms += 100) { await clock.advance(100); if (mock.calls.slice(before).some(x => x.startsWith('open'))) opened = clock.now() - t0; }
    gaps.push(opened); await run(clock, mock, 8000);
  }
  assert.ok(gaps[0] < gaps[1] && gaps[1] < gaps[2], `gaps ${gaps}`);
});
