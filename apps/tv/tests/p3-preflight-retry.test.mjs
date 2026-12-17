// Bounded single retry of a dropped connection in the media check (TV acceptance 2026-12-12). Stub fetch: SIMULATED.
import test from 'node:test';
import assert from 'node:assert/strict';
import { loadTs, fakeClock } from './ts-load.mjs';
import { strictAvPlay, run } from './avplay-mock.mjs';
const P = await loadTs('src/net/media-preflight.ts');
const R = await loadTs('src/resolver/resolver.ts');
const player = await loadTs('src/player/index.ts');
const OK = 'https://ok.example';
const answer = (url, over = {}) => ({ ok: true, status: 206, url, headers: { get: n => (n === 'content-type' ? 'video/mp4' : null) }, text: async () => '', ...over });
function make(script, over = {}) {
  const calls = [];
  const p = P.createMediaPreflight({ gateOpen: () => true, allowed: u => u.startsWith(OK + '/'), revoked: () => false, ...over,
    fetch: async (url, init) => { calls.push(url); const step = script(url, calls.length, init); if (step === 'drop') throw new TypeError('Failed to fetch'); return step; } });
  return { p, calls };
}
const through = p => { const opened = []; return { opened, w: P.withPreflight({ start: async r => { opened.push(r.url); return { ok: true, generation: 1 }; } }, p) }; };

test('retry: one dropped connection is retried once and the same file plays', async () => {
  const { p, calls } = make((u, n) => (n === 1 ? 'drop' : answer(u))), { w, opened } = through(p);
  assert.equal((await w.start({ url: `${OK}/a.mp4` })).ok, true);
  assert.equal(calls.length, 2); assert.deepEqual(opened, [`${OK}/a.mp4`]);
});

test('retry: an outage costs two requests per check, never a loop', async () => {
  const { p, calls } = make(() => 'drop'), { w, opened } = through(p);
  assert.equal((await w.start({ url: `${OK}/a.mp4` })).code, 'preflight:NETWORK');
  assert.equal(calls.length, 2); assert.deepEqual(opened, []);
});

test('retry: HTTP errors, refused origins, redirects, non-media and timeouts are never retried', async () => {
  const one = async (script, entry, code, over) => { const { p, calls } = make(script, over); assert.equal((await through(p).w.start({ url: entry })).code, `preflight:${code}`); return calls.length; };
  assert.equal(await one(u => answer(u, { ok: false, status: 503 }), `${OK}/a.mp4`, 'HTTP_STATUS'), 1);
  assert.equal(await one(u => answer(u), 'https://evil.example/a.mp4', 'ORIGIN'), 0);
  assert.equal(await one(() => answer('https://evil.example/a.mp4'), `${OK}/a.mp4`, 'REDIRECT_ORIGIN'), 1);
  assert.equal(await one(u => answer(u, { status: 200 }), `${OK}/a.mp4`, 'NO_RANGES'), 1);
  const hang = (u, n, init) => new Promise((_, no) => init.signal.addEventListener('abort', () => no(new Error('aborted'))));
  assert.equal(await one(hang, `${OK}/a.mp4`, 'TIMEOUT', { timeoutMs: 30 }), 1);
});

test('retry: the second answer passes the same rules', async () => {
  const { p } = make((u, n) => (n === 1 ? 'drop' : answer('https://evil.example/a.mp4'))), { w, opened } = through(p);
  assert.equal((await w.start({ url: `${OK}/a.mp4` })).code, 'preflight:REDIRECT_ORIGIN'); assert.deepEqual(opened, []);
});

test('retry: one per check for playlists too', async () => {
  const list = `#EXTM3U\n#EXT-X-STREAM-INF:BANDWIDTH=1\n${OK}/v1.m3u8\n#EXT-X-STREAM-INF:BANDWIDTH=2\n${OK}/v2.m3u8\n`, seen = {};
  const { p, calls } = make(u => { seen[u] = (seen[u] ?? 0) + 1; return seen[u] === 1 && !u.endsWith('master.m3u8') ? 'drop' : answer(u, { status: 200, text: async () => (u.endsWith('master.m3u8') ? list : `#EXTM3U\n#EXTINF:6,\n${OK}/s.ts\n`) }); });
  assert.deepEqual(await p.check(`${OK}/master.m3u8`, { retryDropped: true }), { ok: false, reason: 'NETWORK' });
  assert.equal(calls.length, 4, 'master, variant 1 twice, variant 2 once');
});

test('retry: Back during the pause sends nothing more and opens nothing', async () => {
  let epoch = 0; const { p, calls } = make((u, n) => (n === 1 ? 'drop' : answer(u))), opened = [];
  const w = P.withPreflight({ start: async r => { opened.push(r.url); return { ok: true }; } }, p, () => epoch);
  const s = w.start({ url: `${OK}/a.mp4` }); await new Promise(r => setTimeout(r, 50)); epoch++;
  assert.equal((await s).failure, 'CANCELLED'); assert.equal(calls.length, 1); assert.deepEqual(opened, []);
});

test('retry: the live watchdog does not retry', async () => {
  const { p, calls } = make(() => 'drop');
  assert.deepEqual(await p.check(`${OK}/a.m3u8`), { ok: false, reason: 'NETWORK' }); assert.equal(calls.length, 1);
});

test('retry: the TV case: the first file fails in the player, the next one drops once, and the film still plays', async () => {
  const clock = fakeClock(), mock = strictAvPlay(clock, { openThrows: u => u.includes('first') });
  const controller = player.createSessionController(mock.av, { scheduler: clock });
  let n = 0; const { p } = make(u => (u.includes('second') && ++n === 1 ? 'drop' : answer(u)));
  const cand = id => ({ stableSourceId: id, workKey: 'm:tmdb:1', providerId: 'p', lane: 'catalog', name: id, url: `${OK}/${id}.mp4`, format: 'mp4', kind: 'vod', qualityLabel: null, groupLabel: null, audioLanguages: [], subtitles: [], refresh: 'static', credentialRef: null, countryWhitelist: null, catalogSourceId: id });
  const r = R.createResolver({ collect: async () => [cand('first'), cand('second')], gate: () => ({ ok: true }), rank: x => x, controller: P.withPreflight(controller, p), health: { success: async () => {}, failure: async () => {} }, now: clock.now });
  const out = r.resolve({ workKey: 'm:tmdb:1', kind: 'vod', startPositionMs: null });
  for (let i = 0; i < 8; i++) { await new Promise(x => setTimeout(x, 100)); await run(clock, mock, 1000); }
  assert.deepEqual([(await out).kind, (await out).stableSourceId], ['playing', 'second']);
});
