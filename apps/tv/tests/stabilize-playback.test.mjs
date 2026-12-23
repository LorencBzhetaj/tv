// One playback deadline, Back and replay (stabilization 2026-12-23), through the real engine, resolver, discovery,
// media check and session controller. The player is the strict AVPlay double: PC evidence, not Samsung evidence.
import test from 'node:test';
import assert from 'node:assert/strict';
import { loadTs, fakeClock } from './ts-load.mjs';
import { strictAvPlay, run } from './avplay-mock.mjs';
const [D, C, m, svc, player, pf, UA, FT] = await Promise.all(['src/providers/discovery.ts', 'src/providers/contracts.ts', 'src/app/playback.ts', 'src/app/catalog-service.ts', 'src/player/index.ts', 'src/net/media-preflight.ts', 'src/addons/user-addons.ts', 'src/addons/fetch-transport.ts'].map(f => loadTs(f)));
const { createStores } = await loadTs('src/storage/stores.ts'), { MemoryStore } = await loadTs('src/storage/kv.ts');
const KEY = 'm:tmdb:10378', OTHER = 'm:tmdb:45745', HOSTS = ['https://a.example', 'https://b.example', 'https://c.example', 'https://d.example'];
const sleep = ms => new Promise(r => setTimeout(r, ms));
const cand = (id, host = 0, o = {}) => ({ stableSourceId: id, workKey: KEY, providerId: 'p', lane: 'user', name: id, url: `${HOSTS[host]}/${id}.mp4`, format: 'mp4', kind: 'vod', qualityLabel: null, groupLabel: null, audioLanguages: [], subtitles: [], refresh: 'static', credentialRef: null, countryWhitelist: null, catalogSourceId: null, ...o });
const desc = id => ({ id, lane: 'user', kind: 'native', contentTypes: ['movie'], capabilities: ['resolve'], formats: ['mp4', 'hls'], auth: 'none', idTriggers: ['tmdb'], origins: { api: [], media: HOSTS, artwork: [], subtitles: [] } });
const passed = { check: async url => ({ ok: true, url, kind: 'file', checkedUris: 1 }) };
/** Real time, for the deadline measurements and for parts that use the platform timer. */
const wall = () => ({ now: () => performance.now(), set: (f, ms) => setTimeout(f, ms), clear: id => clearTimeout(id) });
function setup({ clock = wall(), behaviour = {}, tick = true, ...x } = {}) {
  const mock = strictAvPlay(clock, behaviour), stores = x.stores ?? createStores(new MemoryStore()), statuses = [];
  const controller = player.createSessionController(mock.av, { scheduler: clock });
  const engine = m.createPlaybackEngine({ controller, catalog: svc.createCatalogService([]), stores, profileId: () => 'default', preflight: passed, clock: clock.now,
    userSource: () => ({ enabled: true, approvedOrigins: new Set(HOSTS), allowPrivateHttp: false }), onStatus: s => statuses.push(s), ...x });
  const timer = tick ? setInterval(() => mock.tickMedia(250), 250) : null;
  return { mock, stores, engine, controller, statuses, opens: () => mock.calls.filter(c => c.startsWith('open')).map(c => c.slice(5)), end: () => clearInterval(timer) };
}
const penalties = async (stores, ids) => (await Promise.all(ids.map(id => stores.health.get(id)))).reduce((n, h) => n + (h?.failures?.length ?? 0), 0);

test('one hanging source leaves time for the working one, and is not blamed for the cut', async () => {
  const clock = fakeClock(), s = setup({ clock, tick: false, behaviour: { prepare: u => (u.includes('/a.') ? 'hang' : 'ready') }, discover: async () => [cand('a'), cand('b', 1)] });
  const t0 = clock.now(), until = s.engine.deadline() - 25000; // 20 s left: the first may use half
  const p = s.engine.play(KEY, 0, until); await run(clock, s.mock, 19000); const r = await p;
  assert.equal(r.stableSourceId, 'b'); assert.ok(r.elapsedMs < 20000, `${r.elapsedMs}`); assert.ok(clock.now() - t0 < 20000);
  await sleep(5); assert.equal(await penalties(s.stores, ['a']), 0, 'ended by LORI, not by the source');
});

test('a dead server does not use up the attempts: a provider that answers later is asked before its other files', async () => {
  const e = new C.ProviderEngine(); e.register(desc('dead'), { resolve: async () => [1, 2, 3].map(n => cand('dead' + n, 0, { providerId: 'dead' })) }, desc('dead'));
  e.register(desc('good'), { resolve: async () => { await sleep(900); return [cand('good', 1, { providerId: 'good' })]; } }, desc('good'));
  const s = setup({ isOnline: () => true, beginDiscovery: D.createDiscovery({ engine: e, local: () => [] }).begin,
    preflight: { check: async url => (url.startsWith(HOSTS[0]) ? { ok: false, reason: 'TIMEOUT' } : { ok: true, url, kind: 'file', checkedUris: 1 }) } });
  const r = await s.engine.play(KEY, 0); assert.equal(r.stableSourceId, 'good'); assert.equal(r.attempt, 2); await s.engine.stop(); s.end();
});

test('a better version that arrives a moment later is ranked first; a slow provider costs no more than that moment', async () => {
  for (const [delay, want] of [[200, 'hd'], [2500, 'sd']]) {
    const e = new C.ProviderEngine(); e.register(desc('fast'), { resolve: async () => [cand('sd', 0, { providerId: 'fast', qualityLabel: '360p' })] }, desc('fast'));
    e.register(desc('slow'), { resolve: async () => { await sleep(delay); return [cand('hd', 1, { providerId: 'slow', qualityLabel: '1080p' })]; } }, desc('slow'));
    const s = setup({ beginDiscovery: D.createDiscovery({ engine: e, local: () => [] }).begin }), t0 = performance.now();
    void s.engine.play(KEY, 0); while (!s.opens().length && performance.now() - t0 < 4000) await sleep(10);
    assert.match(s.opens()[0], new RegExp(`/${want}\\.`)); assert.ok(performance.now() - t0 < 1000, 'opened within a second'); await s.engine.stop(); s.end();
  }
});

test('slow HLS variants are checked side by side, inside the time given', async () => {
  let active = 0, most = 0, asked = 0; const check = pf.createMediaPreflight({ gateOpen: () => true, allowed: () => true, revoked: () => false, fetch: async u => {
    asked++; most = Math.max(most, ++active); await sleep(40); active--;
    return { ok: true, status: 200, url: u, headers: { get: () => null }, text: async () => (u.endsWith('m.m3u8') ? '#EXTM3U\n' + Array.from({ length: 8 }, (_, i) => `#EXT-X-STREAM-INF:BANDWIDTH=1\nv${i}.m3u8`).join('\n') : '#EXTM3U\n#EXTINF:1,\ns.ts') }; } });
  assert.equal((await check.check(`${HOSTS[0]}/m.m3u8`)).ok, true); assert.equal(asked, 9, 'every variant is still checked'); assert.equal(most, 4);
  assert.deepEqual(await check.check(`${HOSTS[0]}/m.m3u8`, { limitMs: 0 }), { ok: false, reason: 'TIMEOUT' });
});

// --- Back, cancel, replay.
const idleCheck = async s => { assert.equal(s.mock.native(), 'NONE'); assert.equal(s.controller.state(), 'idle'); };

test('Play, Back, Play: the second press plays at once and inherits nothing', async () => {
  let aborted = 0, first = true;
  const preflight = { check: (url, o) => (first ? (first = false, new Promise(r => o.signal.addEventListener('abort', () => { aborted++; r({ ok: false, reason: 'TIMEOUT' }); }))) : Promise.resolve({ ok: true, url, kind: 'file', checkedUris: 1 })) };
  const s = setup({ preflight, discover: async () => [cand('a')] });
  const one = s.engine.play(KEY, 0); await sleep(30); const t0 = performance.now();
  assert.equal(await s.engine.stop(), 'released'); assert.ok(performance.now() - t0 < 200, 'Back does not wait for the check'); assert.equal(aborted, 1);
  const two = await s.engine.play(KEY, 0); assert.equal(two.kind, 'playing');
  assert.equal((await one).message, 'CANCELLED'); assert.deepEqual(s.statuses.map(x => x.type).filter(x => x !== 'starting'), ['playing'], 'the first session reported no result');
  assert.equal(await penalties(s.stores, ['a']), 0); assert.equal(s.opens().length, 1); await s.engine.stop(); await idleCheck(s); s.end();
});

test('Play, Back, another title: a provider answering for the first title changes nothing', async () => {
  let late; const s = setup({ discover: k => (k === KEY ? new Promise(r => { late = r; }) : Promise.resolve([cand('b', 1, { workKey: OTHER })])) });
  const one = s.engine.play(KEY, 0); await sleep(20); void s.engine.stop(); const two = s.engine.play(OTHER, 0);
  late([cand('a')]); assert.equal((await two).stableSourceId, 'b'); assert.equal((await one).message, 'CANCELLED');
  assert.equal(s.engine.playing(), OTHER); assert.deepEqual(s.opens(), [`${HOSTS[1]}/b.mp4`]); await s.engine.stop(); s.end();
});

test('rapid Play presses: only the last one plays and the player is never opened twice at once', async () => {
  const s = setup({ discover: async () => [cand('a')] });
  const all = Array.from({ length: 6 }, () => s.engine.play(KEY, 0)); const out = await Promise.all(all);
  assert.deepEqual(out.map(r => r.kind), ['unavailable', 'unavailable', 'unavailable', 'unavailable', 'unavailable', 'playing']);
  assert.ok(out.slice(0, 5).every(r => r.message === 'CANCELLED')); assert.equal(s.opens().length, 1); assert.equal(await penalties(s.stores, ['a']), 0); await s.engine.stop(); s.end();
});

test('Back at every moment of preparation, seek and verification releases the player and blames nobody', async () => {
  for (const at of [0, 50, 190, 210, 260, 700, 2000]) {
    const clock = fakeClock(), s = setup({ clock, tick: false, discover: async () => [cand('a'), cand('b', 1)] });
    const p = s.engine.play(KEY, 60000); await run(clock, s.mock, at); if (at % 250) await clock.advance(at % 250);
    const stop = s.engine.stop(); await run(clock, s.mock, 1500); assert.equal(await stop, 'released', `at ${at}`); assert.equal((await p).message, 'CANCELLED', `at ${at}`);
    await run(clock, s.mock, 20000); await idleCheck(s); assert.ok(s.opens().length <= 1, 'no fallback after Back'); assert.equal(await penalties(s.stores, ['a', 'b']), 0);
  }
});

test('Back during fallback stops the ladder', async () => {
  const clock = fakeClock(), s = setup({ clock, tick: false, behaviour: { prepare: u => (u.includes('/a.') ? 'error' : 'hang') }, discover: async () => [cand('a'), cand('b', 1), cand('c', 2)] });
  const p = s.engine.play(KEY, 0); await run(clock, s.mock, 1000); assert.equal(s.opens().length, 2);
  const stop = s.engine.stop(); await run(clock, s.mock, 500); assert.equal(await stop, 'released'); assert.equal((await p).message, 'CANCELLED');
  await run(clock, s.mock, 30000); assert.equal(s.opens().length, 2); assert.equal(await penalties(s.stores, ['b', 'c']), 0); await idleCheck(s);
});

test('late AVPlay callbacks of the previous session do not touch the new one', async () => {
  const clock = fakeClock(), s = setup({ clock, tick: false, discover: async k => [cand(k === KEY ? 'a' : 'b', 0, { workKey: k })] }), events = [];
  const one = s.engine.play(KEY, 0); await run(clock, s.mock, 5000); await one; const old = s.mock.staleListener();
  const stop = s.engine.stop(); await run(clock, s.mock, 500); await stop; const two = s.engine.play(OTHER, 0); await run(clock, s.mock, 5000); assert.equal((await two).kind, 'playing');
  s.controller.onEvent(e => events.push(e.type));
  old.onerror('PLAYER_ERROR_CONNECTION_FAILED'); old.onstreamcompleted(); old.onbufferingstart(); old.oncurrentplaytime(599000); await clock.advance(1000);
  assert.deepEqual(events.filter(x => x !== 'position'), []); assert.equal(s.controller.state(), 'playing'); assert.equal(s.engine.playing(), OTHER); assert.ok(s.engine.positionMs() < 60000);
});

test('Back stops an add-on request that is still running', async () => {
  let aborted = 0; const A = 'https://addon.example', kv = new MemoryStore(), cr = new Map(), engine = new C.ProviderEngine();
  const fetchImpl = async (u, i) => { if (u.includes('manifest')) return new Response(JSON.stringify({ id: 'x', version: '1', name: 'X', types: ['movie'], resources: ['stream'] })); return new Promise((_, bad) => i.signal.addEventListener('abort', () => { aborted++; bad(new Error('aborted')); })); };
  const ad = UA.createUserAddons({ kv, credentials: { put: async (k, v) => cr.set(k, v), get: async k => cr.get(k), remove: async k => cr.delete(k) }, engine, transport: FT.fetchAddonTransport(fetchImpl), buildOrigins: new Set([A]), mediaOrigins: new Set(HOSTS), controlAllows: () => true, imdbOf: () => 'tt0000001', now: () => '2026-12-22T00:00:00Z' });
  await ad.setSwitch(true); const a = await ad.add('x', `${A}/manifest.json`); await ad.approve(a.addon.id); assert.equal((await ad.connect(a.addon.id)).ok, true);
  const s = setup({ beginDiscovery: D.createDiscovery({ engine, local: () => [] }).begin }), p = s.engine.play(KEY, 0); await sleep(40);
  await s.engine.stop(); await sleep(5); assert.equal(aborted, 1); assert.equal((await p).message, 'CANCELLED'); s.end();
});

// --- The session itself.
test('a paused film stays paused through a network change and continues where it was on Play', async () => {
  const clock = fakeClock(), s = setup({ clock, tick: false, discover: async () => [cand('a')] }), p = s.engine.play(KEY, 0); await run(clock, s.mock, 20000); await p;
  s.engine.togglePause(); const at = s.engine.positionMs(); s.controller.notifyNetwork(false); s.controller.notifyNetwork(true); await run(clock, s.mock, 60000);
  assert.equal(s.controller.state(), 'paused'); assert.equal(s.opens().length, 1);
  s.engine.togglePause(); await run(clock, s.mock, 5000); assert.equal(s.controller.state(), 'playing'); assert.equal(s.opens().length, 2); assert.ok(Math.abs(s.engine.positionMs() - at) < 8000, `${s.engine.positionMs()} vs ${at}`);
});

test('a stream that stops early keeps its place; one that reaches its end is watched', async () => {
  for (const [ms, state] of [[130000, 'started'], [570000, 'completed']]) {
    const clock = fakeClock(), s = setup({ clock, tick: false, discover: async () => [cand('a')] }), p = s.engine.play(KEY, 0); await run(clock, s.mock, ms); await p;
    s.mock.emit('onstreamcompleted'); await sleep(10); const stop = s.engine.stop(); await run(clock, s.mock, 500); await stop; assert.equal((await s.stores.progress.get('default', KEY)).state, state);
  }
});

test('waiting for data at the start is not learned as a codec that cannot play', async () => {
  const clock = fakeClock(), s = setup({ clock, tick: false, behaviour: { frozenFrom: () => true }, discover: async () => [cand('a', 0, { name: 'Film x264' })] }), play = s.mock.av.play; s.mock.av.play = () => { play(); s.mock.emit('onbufferingstart'); };
  const p = s.engine.play(KEY, 0); await run(clock, s.mock, 15000); const r = await p; assert.match(r.reasons[0].code, /still-buffering/); await sleep(10); assert.deepEqual(await s.stores.learning.codecs(), {});
});

test('a player that did not let go is asked again by Back, and used again once it does', async () => {
  const clock = fakeClock(), behaviour = {}, s = setup({ clock, tick: false, behaviour, discover: async () => [cand('a')] }), p = s.engine.play(KEY, 0); await run(clock, s.mock, 5000); await p;
  behaviour.closeStuck = true; let stop = s.engine.stop(); await run(clock, s.mock, 6000); assert.equal(await stop, 'stuck');
  behaviour.closeStuck = false; stop = s.engine.stop(); await run(clock, s.mock, 500); assert.equal(await stop, 'released');
  const again = s.engine.play(KEY, 0); await run(clock, s.mock, 5000); assert.equal((await again).kind, 'playing');
});
