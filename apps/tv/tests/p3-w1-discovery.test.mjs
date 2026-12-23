// Package 3, W1: Play asks every source at once. Fake providers and the strict AVPlay mock: SIMULATED evidence only.
import test from 'node:test';
import assert from 'node:assert/strict';
import { loadTs, fakeClock } from './ts-load.mjs';
import { strictAvPlay, run } from './avplay-mock.mjs';

const D = await loadTs('src/providers/discovery.ts');
const C = await loadTs('src/providers/contracts.ts');
const m = await loadTs('src/app/playback.ts');
const svc = await loadTs('src/app/catalog-service.ts');
const player = await loadTs('src/player/index.ts');
const { createStores } = await loadTs('src/storage/stores.ts');
const { MemoryStore } = await loadTs('src/storage/kv.ts');

const KEY = 'm:tmdb:10378';
const desc = (id, over = {}) => ({ id, lane: 'user', kind: 'native', contentTypes: ['movie'], capabilities: ['resolve'], formats: ['mp4', 'hls'], auth: 'none', idTriggers: ['tmdb'],
  origins: { api: [], media: ['https://user.example'], artwork: [], subtitles: [] }, ...over });
const cand = (id, providerId, over = {}) => ({ stableSourceId: id, workKey: KEY, providerId, lane: 'user', name: id, url: `https://user.example/${id}.mp4`, format: 'mp4', kind: 'vod',
  qualityLabel: null, groupLabel: null, audioLanguages: [], subtitles: [], refresh: 'static', credentialRef: null, countryWhitelist: null, catalogSourceId: null, ...over });
const sleep = ms => new Promise(r => setTimeout(r, ms));

test('external clip fails the specific episode runtime check and releases the player', async () => {
  const key = 'e:tmdb:5:0:2', clock = fakeClock(), mock = strictAvPlay(clock, { duration: 60000 });
  const engine = m.createPlaybackEngine({
    controller: player.createSessionController(mock.av, { scheduler: clock }),
    catalog: { ...svc.createCatalogService([]), extras: k => k === 's:tmdb:5' ?
      { seasons: [{ number: 0, episodes: [{ number: 2, runtimeMin: 45 }] }] } : undefined },
    stores: createStores(new MemoryStore()), profileId: () => 'default', nowMs: clock.now,
    preflight: { check: async url => ({ ok: true, url, kind: 'file', checkedUris: 1 }) },
    userSource: () => ({ enabled: true, approvedOrigins: new Set(['https://user.example']), allowPrivateHttp: false }),
    discover: async k => [cand('clip', 'jellyfin-1', { workKey: k })],
  });
  const play = engine.play(key, 0);
  await run(clock, mock, 12000);
  assert.equal((await play).kind, 'unavailable');
  assert.ok(mock.calls.some(c => c.startsWith('open')));
  assert.equal(mock.native(), 'NONE');
});

test('external special retains completion across Back and rewatch, scoped to starting profile', async () => {
  // 60 s long, so that the end arrives at the end: an end far before the known length is a broken stream (2026-12-23).
  const key = 'e:tmdb:5:0:2', clock = fakeClock(), mock = strictAvPlay(clock, { duration: 60000 });
  const stores = createStores(new MemoryStore());
  const policy = await loadTs('src/progress/policy.ts');
  let profile = 'default';
  const engine = m.createPlaybackEngine({
    controller: player.createSessionController(mock.av, { scheduler: clock }),
    catalog: svc.createCatalogService([]), stores, profileId: () => profile, nowMs: clock.now,
    preflight: { check: async url => ({ ok: true, url, kind: 'file', checkedUris: 1 }) },
    userSource: () => ({ enabled: true, approvedOrigins: new Set(['https://user.example']), allowPrivateHttp: false }),
    discover: async k => [cand('episode', 'jellyfin-1', { workKey: k })],
  });
  const read = () => stores.progress.get('default', key);
  for (const finish of [true, false]) {
    profile = 'default';
    const play = engine.play(key, 0);
    await run(clock, mock, 45000);
    assert.equal((await play).kind, 'playing');
    assert.equal((await read()).state, 'started');
    if (finish) { await run(clock, mock, 14000); mock.emit('onstreamcompleted'); }
    profile = 'other';
    const stop = engine.stop();
    await run(clock, mock, 1000);
    assert.equal(await stop, 'released');
    const record = await read();
    assert.equal(record.state, finish ? 'completed' : 'started');
    assert.equal(policy.isWatched(record), true);
    assert.equal(policy.resumePosition(record), finish ? 0 : record.positionMs - 10000);
    assert.equal(await stores.progress.get('other', key), undefined);
  }
});
function engineWith(list) { const e = new C.ProviderEngine(); for (const [d, a] of list) e.register(d, a, d); return e; }

test('provider declaration and a returned URL cannot mutate checked origins after registration', async () => {
  const policy = desc('one'), good = cand('ok', 'one');
  const engine = engineWith([[policy, { resolve: async () => [good, cand('no', 'one', { url: 'https://elsewhere.invalid/x' })] }]]);
  policy.origins.media.push('https://elsewhere.invalid');
  assert.throws(() => engine.get('one').descriptor.origins.media.push('https://elsewhere.invalid'));
  const ticket = D.createDiscovery({ engine, local: () => [] }).begin(KEY);
  const ready = await ticket.ready;
  good.url = 'https://elsewhere.invalid/x';
  assert.deepEqual(ready.map(x => x.url), ['https://user.example/ok.mp4']);
  assert.equal((await ticket.complete).reports[0].dropped, 1);
});

test('cancellation suppresses local results already queued and a settled provider awaiting its peer', async () => {
  const local = D.createDiscovery({ engine: engineWith([]), local: () => [cand('local', 'here')] }).begin(KEY);
  local.cancel();
  assert.deepEqual(await local.ready, []);
  const engine = engineWith([[desc('fast'), { resolve: async () => [cand('first', 'fast')] }],
    [desc('slow'), { resolve: () => new Promise(() => {}) }]]);
  const ticket = D.createDiscovery({ engine, local: () => [] }).begin(KEY);
  assert.equal((await ticket.ready).length, 1);
  ticket.cancel();
  assert.deepEqual((await ticket.complete).candidates, []);
});

test('two labels sharing a failed resolver keep a separate fallback and unknown paths stay unknown', async () => {
  const paths = new Map([['alpha', { resolver: 'one', origin: 'a', cdn: 'east' }],
    ['beta', { resolver: 'one', origin: 'b', cdn: 'west' }], ['gamma', { resolver: 'two', origin: 'c', cdn: 'north' }]]);
  assert.equal(D.compareDeliveryPaths('alpha', 'beta', paths), 'shared');
  assert.equal(D.compareDeliveryPaths('beta', 'gamma', paths), 'distinct-reviewed-domains');
  assert.equal(D.compareDeliveryPaths('gamma', 'unknown', paths), 'unknown');
  const failed = { resolve: async () => { throw Error('simulated outage'); } };
  const engine = engineWith([[desc('alpha'), failed], [desc('beta'), failed], [desc('gamma'), { resolve: async () => [cand('third', 'gamma')] }]]);
  const result = await D.createDiscovery({ engine, local: () => [] }).discover(KEY);
  assert.deepEqual(result.candidates.map(c => c.name), ['third']);
  assert.equal(result.reports.filter(x => x.outcome === 'error').length, 2);
});

test('progressive replies keep deferred fallback and abort obsolete providers independently', async () => {
  let signal, release;
  const e = engineWith([
    [desc('deferred'), { resolve: (_, ctx) => { signal = ctx.signal; return new Promise(r => { release = r; }); } }],
    [desc('fast'), { resolve: async () => [cand('early', 'fast')] }],
  ]);
  const d = D.createDiscovery({ engine: e, local: () => [] });
  const ticket = d.begin(KEY);
  assert.deepEqual((await ticket.ready).map(c => c.name), ['early']);
  assert.equal(signal.aborted, false);
  release([cand('late', 'deferred'), cand('foreign', 'deferred', { url: 'https://user.example.invalid/media.mp4' })]);
  const completed = await ticket.complete;
  assert.deepEqual(completed.candidates.map(c => c.name), ['late', 'early']);
  assert.equal(completed.reports.find(r => r.providerId === 'deferred').dropped, 1);
  const obsolete = d.begin(KEY);
  obsolete.cancel();
  assert.equal(signal.aborted, true);
  release([cand('obsolete', 'deferred')]);
  assert.deepEqual((await obsolete.complete).candidates, []);
});

test('early opening failure waits for delayed quality-ranked fallback without retrying failed file', async () => {
  let release;
  const clock = fakeClock(), mock = strictAvPlay(clock, { openThrows: u => u.includes('broken') });
  const e = engineWith([
    [desc('fast'), { resolve: async () => [cand('broken', 'fast')] }],
    [desc('slow'), { resolve: () => new Promise(r => { release = r; }) }],
  ]);
  const discovery = D.createDiscovery({ engine: e, local: () => [], timer: clock }); // one clock for the ranking wait too
  const engine = m.createPlaybackEngine({ controller: player.createSessionController(mock.av, { scheduler: clock }),
    catalog: svc.createCatalogService([]), stores: createStores(new MemoryStore()), profileId: () => 'default',
    nowMs: clock.now, beginDiscovery: discovery.begin,
    preflight: { check: async url => ({ ok: true, url, kind: 'file', checkedUris: 1 }) },
    userSource: () => ({ enabled: true, approvedOrigins: new Set(['https://user.example']), allowPrivateHttp: false }) });
  const play = engine.play(KEY, 0);
  await run(clock, mock, 1000);
  assert.equal(mock.calls.filter(c => c.startsWith('open')).length, 1);
  release([cand('sd', 'slow', { qualityLabel: '480p' }), cand('hd', 'slow', { qualityLabel: '1080p' })]);
  await run(clock, mock, 8000);
  assert.equal((await play).stableSourceId, 'hd');
  assert.equal(mock.calls.filter(c => c.startsWith('open')).length, 2);
});

test('W1: all providers are asked at once; a slow one is left out at the limit and reported', async () => {
  const asked = [];
  const e = engineWith([
    [desc('fast'), { resolve: async k => { asked.push('fast'); await sleep(10); return [cand('f1', 'fast')]; } }],
    [desc('slow'), { resolve: async (k, ctx) => { asked.push('slow'); await sleep(400); return ctx.signal.aborted ? [] : [cand('s1', 'slow')]; } }],
    [desc('broken'), { resolve: async () => { asked.push('broken'); throw new Error('500'); } }],
  ]);
  const d = D.createDiscovery({ engine: e, local: () => [cand('a1', 'lori', { lane: 'catalog', catalogSourceId: 'a1' })], limitMs: 80 });
  const t0 = Date.now(); const r = await d.discover(KEY); const ms = Date.now() - t0;
  assert.deepEqual(asked.sort(), ['broken', 'fast', 'slow'], 'every provider was asked');
  assert.ok(ms < 300, `Play was not delayed beyond the limit (${ms} ms)`);
  assert.deepEqual(r.candidates.map(c => c.stableSourceId), ['a1', 'f1'], 'Lane A first, then the providers that answered');
  assert.deepEqual(r.reports.map(x => [x.providerId, x.outcome]), [['broken', 'error'], ['fast', 'ok'], ['slow', 'timeout']]);
});

test('W1: untrusted answers are checked: wrong title, provider, lane, format or origin are dropped', async () => {
  const e = engineWith([[desc('p'), { resolve: async () => [
    cand('ok', 'p'), cand('other-title', 'p', { workKey: 'm:tmdb:1' }), cand('spoof', 'q'), cand('lane', 'p', { lane: 'catalog' }),
    cand('ts', 'p', { format: 'ts' }), cand('origin', 'p', { url: 'https://evil.example/x.mp4' }), cand('userinfo', 'p', { url: 'https://a:b@user.example/x.mp4' }), null] }]]);
  const r = await D.createDiscovery({ engine: e, local: () => [], limitMs: 200 }).discover(KEY);
  assert.deepEqual(r.candidates.map(c => c.stableSourceId), ['ok']);
  assert.deepEqual([r.reports[0].kept, r.reports[0].dropped], [1, 7]);
});

test('W1: Play starts the better source; when it fails to open, the other provider source plays', async () => {
  const clock = fakeClock(); const mock = strictAvPlay(clock, { openThrows: u => u.includes('broken') });
  const controller = player.createSessionController(mock.av, { scheduler: clock });
  const catalog = svc.createCatalogService([]);
  const stores = createStores(new MemoryStore());
  const user = { enabled: true, approvedOrigins: new Set(['https://user.example']), allowPrivateHttp: false };
  const e = engineWith([[desc('xtream-1'), { resolve: async () => [cand('broken-1080', 'xtream-1', { qualityLabel: '1080p' })] }], [desc('jellyfin-1'), { resolve: async () => [cand('good-720', 'jellyfin-1', { qualityLabel: '720p' })] }]]);
  const d = D.createDiscovery({ engine: e, local: k => catalog.candidates(k), timer: { now: clock.now, set: (fn, ms) => setTimeout(fn, 5000), clear: id => clearTimeout(id) } });
  const engine = m.createPlaybackEngine({ controller, catalog, stores, profileId: () => 'default', nowMs: clock.now, mediaOrigins: new Set(),
    preflight: { check: async url => ({ ok: true, url, kind: "file", checkedUris: 1 }) }, /* SIMULATED media check */
    userSource: id => (id === "xtream-1" || id === "jellyfin-1" ? user : null), discover: async k => (await d.discover(k)).candidates });
  const p = engine.play(KEY, 0); await run(clock, mock, 8000);
  const out = await p;
  assert.deepEqual([out.kind, out.stableSourceId], ["playing", "good-720"], 'the 1080p source ranked first, failed, and the 720p one plays');
  assert.deepEqual(mock.calls.filter(c => c.startsWith('open')).map(c => c.split('/').pop()), ['broken-1080.mp4', 'good-720.mp4']);
});

test('W1: with no provider registered Play behaves as in package 2 (AC-LANE-4)', async () => {
  const clock = fakeClock(); const mock = strictAvPlay(clock, {});
  const controller = player.createSessionController(mock.av, { scheduler: clock });
  const catalog = svc.createCatalogService([svc.localClips([{ id: 'clip', title: 'Clip', description: '', year: 2026, genres: [], uri: 'media/clip.mp4' }])]);
  const d = D.createDiscovery({ engine: new C.ProviderEngine(), local: k => catalog.candidates(k) });
  const engine = m.createPlaybackEngine({ controller, catalog, stores: createStores(new MemoryStore()), profileId: () => 'default', nowMs: clock.now, discover: async k => (await d.discover(k)).candidates });
  const p = engine.play(catalog.entries[0].workKey, 0); await run(clock, mock, 5000);
  assert.equal((await p).kind, 'playing'); assert.equal(mock.url(), 'media/clip.mp4');
});

test('W1: an adapter that differs from its configured record is rejected (AC-PRV-1)', () => {
  const e = new C.ProviderEngine();
  assert.throws(() => e.register(desc('p'), { resolve: async () => [] }, desc('p', { formats: ['mp4'] })), /DESCRIPTOR_MISMATCH/);
  assert.throws(() => e.register(desc('p', { capabilities: ['resolve', 'search'] }), { resolve: async () => [] }, desc('p', { capabilities: ['resolve', 'search'] })), /CAPABILITY_NOT_IMPLEMENTED/);
});

test('W1: Back while source health loads (TV 2026-12-12, Back at 0 ms): the player never opens', async () => {
  const clock = fakeClock(); const mock = strictAvPlay(clock, {});
  const controller = player.createSessionController(mock.av, { scheduler: clock });
  const catalog = svc.createCatalogService([svc.localClips([{ id: 'clip', title: 'Clip', description: '', year: 2026, genres: [], uri: 'media/clip.mp4' }])]);
  const stores = createStores(new MemoryStore());
  const slow = stores.health.get.bind(stores.health);
  stores.health.get = async id => { await new Promise(r => setTimeout(r, 60)); return slow(id); };
  const engine = m.createPlaybackEngine({ controller, catalog, stores, profileId: () => 'default', nowMs: clock.now, discover: async k => catalog.candidates(k) });
  const p = engine.play(catalog.entries[0].workKey, 0);
  await new Promise(r => setTimeout(r, 20));
  const stopped = engine.stop();
  await new Promise(r => setTimeout(r, 150)); await run(clock, mock, 5000);
  assert.equal((await p).message, 'CANCELLED'); assert.equal(await stopped, 'released');
  assert.equal(mock.calls.filter(c => c.startsWith('open')).length, 0, 'no native open after Back');
});
