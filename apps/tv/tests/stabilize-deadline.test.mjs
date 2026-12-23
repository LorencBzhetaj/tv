// The 45-second playback limit in real time (stabilization 2026-12-23), through the real engine, resolver, discovery,
// media check and session controller. The player is the strict AVPlay double: PC evidence, not Samsung evidence.
import test from 'node:test';
import assert from 'node:assert/strict';
import { loadTs } from './ts-load.mjs';
import { strictAvPlay } from './avplay-mock.mjs';
const [m, svc, player, pf] = await Promise.all(['src/app/playback.ts', 'src/app/catalog-service.ts', 'src/player/index.ts', 'src/net/media-preflight.ts'].map(f => loadTs(f)));
const { createStores } = await loadTs('src/storage/stores.ts'), { MemoryStore } = await loadTs('src/storage/kv.ts');
const KEY = 'm:tmdb:10378', HOSTS = ['https://a.example', 'https://b.example', 'https://c.example', 'https://d.example'];
const cand = (id, host = 0, o = {}) => ({ stableSourceId: id, workKey: KEY, providerId: 'p', lane: 'user', name: id, url: `${HOSTS[host]}/${id}.mp4`, format: 'mp4', kind: 'vod', qualityLabel: null, groupLabel: null, audioLanguages: [], subtitles: [], refresh: 'static', credentialRef: null, countryWhitelist: null, catalogSourceId: null, ...o });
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
// --- The deadline, measured in real time. The cases run side by side: about 46 s, the length of the limit itself.
const LIMIT = 45000, SLACK = 1000; // the guard for a part that never answers fires 250 ms after the deadline
const slowHls = (perRequest, variants) => pf.createMediaPreflight({ gateOpen: () => true, allowed: () => true, revoked: () => false, fetch: async (u, i) => {
  await new Promise((ok, bad) => { const id = setTimeout(ok, perRequest); i.signal.addEventListener('abort', () => { clearTimeout(id); bad(new Error('aborted')); }); });
  const text = u.endsWith('m.m3u8') ? '#EXTM3U\n' + Array.from({ length: variants }, (_, n) => `#EXT-X-STREAM-INF:BANDWIDTH=1\n${u.split('/').pop()}-v${n}.m3u8`).join('\n') : '#EXTM3U\n#EXTINF:1,\ns.ts';
  return { ok: true, status: 200, url: u, headers: { get: () => null }, text: async () => text };
} });
const hls = [0, 1, 2].map(n => cand(`h${n}`, n, { url: `${HOSTS[n]}/m.m3u8`, format: 'hls' }));
const CASES = {
  'three slow HLS servers, sixteen variants each': { preflight: slowHls(7000, 16), discover: async () => hls, behaviour: { prepare: () => 'hang' } },
  'three sources that prepare late and never move': { discover: async () => [cand('a'), cand('b', 1), cand('c', 2)], behaviour: { prepareMs: 14500, frozenFrom: () => true } },
  'three sources whose prepare never answers': { discover: async () => [cand('a'), cand('b', 1), cand('c', 2)], behaviour: { prepare: () => 'hang' } },
  'discovery that never answers': { discover: () => new Promise(() => {}) },
  'a media check that never answers and ignores the abort': { preflight: { check: () => new Promise(() => {}) }, discover: async () => [cand('a')] },
};
const measured = {};
test('the 45-second limit holds over discovery, checks, preparation, verification and fallback (real time)', { timeout: 60000, concurrency: true }, async t => {
  await Promise.all(Object.entries(CASES).map(([name, c]) => t.test(name, async () => {
    const s = setup(c), t0 = performance.now(), r = await s.engine.play(KEY, 0), ms = Math.round(performance.now() - t0);
    measured[name] = ms;
    assert.equal(r.kind, 'unavailable');
    assert.ok(ms <= LIMIT + SLACK, `${name}: ${ms} ms`);
    assert.equal(await s.engine.stop(), 'released'); assert.equal(s.mock.native(), 'NONE');
    s.end();
  })));
  console.log('playback deadline, measured (ms):', JSON.stringify(measured));
});
