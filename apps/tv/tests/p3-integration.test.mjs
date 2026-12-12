// Package 3 integrated verification: the real reviewed seed (Lane A) + the controlled provider fixtures (M3U, Xtream,
// Jellyfin, add-on) + discovery + deduplication + gate + playback engine on the strict AVPlay mock.
// SIMULATED: fixture providers answer inside the process; the media check is stubbed. This is NOT real provider
// acceptance; it proves the integration logic before the TV session.
import test from 'node:test';
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import fs from 'node:fs';
import { loadTs, fakeClock } from './ts-load.mjs';
import { strictAvPlay, run } from './avplay-mock.mjs';

const svc = await loadTs('src/app/catalog-service.ts');
const { buildStaticAddon } = await loadTs('src/publisher/static-addon.ts');
const { sha256Text } = await loadTs('src/util/sha256.ts');
const { createFixtureNetwork } = await loadTs('src/sources/fixture-network.ts');
const { createSourceConnector } = await loadTs('src/sources/connector.ts');
const { createSourceRegistry } = await loadTs('src/sources/source-registry.ts');
const { createUserAddons } = await loadTs('src/addons/user-addons.ts');
const { ProviderEngine } = await loadTs('src/providers/contracts.ts');
const { createDiscovery } = await loadTs('src/providers/discovery.ts');
const pb = await loadTs('src/app/playback.ts');
const player = await loadTs('src/player/index.ts');
const { createStores } = await loadTs('src/storage/stores.ts');
const { MemoryStore } = await loadTs('src/storage/kv.ts');
const { SessionCredentialStore } = await loadTs('src/storage/credentials.ts');

const nodeSha = t => crypto.createHash('sha256').update(t, 'utf8').digest('hex');
const seed = JSON.parse(fs.readFileSync(new URL('../publisher/seeds/lori-open.seed.json', import.meta.url), 'utf8'));
const FX = JSON.parse(fs.readFileSync(new URL('./fixtures/providers.json', import.meta.url), 'utf8'));
const MEDIA = new Set(seed.mediaOrigins);
const SECRETS = [FX.testValues.xtreamPassword, new URL(FX.testValues.m3uUrl).searchParams.get('token'), FX.jellyfin.token, 'fixture-0001'];

async function stack(o = {}) {
  const files = Object.fromEntries(buildStaticAddon(seed, { policySequence: 1, generatedAt: '2026-12-12T00:00:00Z', userAddonsAllowed: o.addonsAllowed ?? true, includePending: false, sha256: nodeSha,
    sign: p => ({ scheme: 'test-only', keyId: 'test:unsigned-stub', value: 'TEST-NOT-A-SIGNATURE:' + nodeSha(p) }) }).files);
  const loaded = await svc.loadBundledCatalog({ files }, { allowTestSignature: true, approvedMediaOrigins: MEDIA, sha256: sha256Text });
  assert.equal(loaded.ok, true);
  const catalog = svc.createCatalogService([loaded.part]);
  const net = createFixtureNetwork(FX, { nowMs: () => Date.parse('2026-12-12T18:00:00Z'), approveAfterPolls: 1 });
  const slowAddon = o.addonDelayMs ? { get: async (u, l) => { await new Promise(r => setTimeout(r, o.addonDelayMs)); return net.addon.get(u, l); } } : net.addon;
  const kv = new MemoryStore(), credentials = new SessionCredentialStore();
  const registry = createSourceRegistry({ kv, credentials, networkAllowed: () => true, allowPrivateHttp: () => false, now: () => '2026-12-12T18:00:00Z' });
  const connector = createSourceConnector({ registry, credentials, kv, http: net.http, catalog, buildOrigins: net.origins, mediaOrigins: MEDIA, allowPrivateHttp: () => false,
    nowMs: () => Date.parse('2026-12-12T18:00:00Z'), randomId: () => 'fixturedevice0001', sleep: async () => {}, onLive: f => { feeds.push(f); } });
  const feeds = [];
  const engine = new ProviderEngine();
  const addons = createUserAddons({ kv, credentials, engine, transport: slowAddon, buildOrigins: net.origins, mediaOrigins: MEDIA, controlAllows: () => catalog.userAddonsAllowed,
    imdbOf: k => catalog.imdbOf(k), now: () => '2026-12-12T18:00:00Z' });
  const discovery = createDiscovery({ engine, local: k => catalog.candidates(k), limitMs: 2000 });
  const clock = fakeClock(), mock = strictAvPlay(clock, o.behaviour ?? {});
  const controller = player.createSessionController(mock.av, { scheduler: clock });
  const stores = createStores(kv);
  const playback = pb.createPlaybackEngine({ controller, catalog, stores, profileId: () => 'default', nowMs: clock.now, mediaOrigins: MEDIA,
    preflight: { check: async url => ({ ok: true, url, kind: 'file', checkedUris: 1 }) }, /* SIMULATED media check */
    userSource: id => connector.userSource(id) ?? addons.userSource(id), credentialAvailable: r => connector.credentialAvailable(r), userAddonsAllowed: () => addons.allowed(),
    discover: async k => (await discovery.discover(k)).candidates });
  const key = title => catalog.entries.find(e => e.title === title && e.availability === 'playable')?.workKey;
  async function connectAll() {
    const xt = (await registry.addXtream('Fixture Xtream', FX.origins.xtream, FX.testValues.xtreamUsername, FX.testValues.xtreamPassword)).source;
    const m3u = (await registry.addM3u('Fixture M3U', FX.testValues.m3uUrl)).source;
    const jf = (await registry.addJellyfin('Fixture Jellyfin', FX.origins.jellyfin)).source;
    for (const s of [xt, m3u, jf]) assert.equal(await connector.approve(s.id), true);
    assert.equal((await connector.connect(xt.id)).ok, true); assert.equal((await connector.connect(m3u.id)).ok, true);
    const qc = await connector.jellyfinSignIn(jf.id, new AbortController().signal); assert.equal((await qc.done).ok, true);
    const ad = (await addons.add('Fixture add-on', FX.testValues.addonManifest)).addon;
    await addons.setSwitch(true); await addons.approve(ad.id); assert.equal((await addons.connect(ad.id)).ok, true);
    return { xt, m3u, jf, ad };
  }
  return { catalog, net, kv, credentials, registry, connector, addons, engine, discovery, playback, mock, clock, key, feeds, connectAll };
}

test('integrated: every source joins one title per film; untrusted and duplicate sources are dropped', async () => {
  const s = await stack(); await s.connectAll();
  const tiles = t => s.catalog.entries.filter(e => e.title.replace(/ \(\d{4}\)$/, '') === t).length;
  for (const t of ['Sintel', 'Elephants Dream', 'Big Buck Bunny']) assert.equal(tiles(t), 1, `${t}: one tile across Lane A, Xtream, Jellyfin`);
  assert.ok(s.catalog.entries.some(e => e.title === 'LORI Fixture Film (2026)'), 'a provider-only film is its own tile');
  const bbb = s.key('Big Buck Bunny');
  const found = (await s.discovery.discover(bbb)).candidates;
  const by = found.map(c => [c.lane === 'catalog' ? 'lori' : c.providerId.startsWith('addon:') ? 'addon' : 'user', new URL(c.url).pathname.split('-').pop()]);
  assert.deepEqual(by.filter(x => x[0] === 'addon'), [['addon', '360.mp4']], 'add-on: 360p kept; the same file as LORI, the torrent and the unapproved server dropped');
  assert.ok(by.some(x => x[0] === 'user'), 'Jellyfin film joined by TMDB id');
  assert.ok(!found.some(c => c.url.includes('unapproved')));
});

test('integrated: fallback crosses providers; sources outside the media origins are never opened', async () => {
  const s = await stack({ behaviour: { openThrows: u => /6402b77c.*-(1080|720|480)\.mp4$/.test(u) } });
  await s.connectAll();
  const p = s.playback.play(s.key('Big Buck Bunny'), 0); await run(s.clock, s.mock, 20000);
  const out = await p;
  const opened = s.mock.calls.filter(c => c.startsWith('open ')).map(c => c.slice(5));
  assert.equal(out.kind, 'unavailable', 'budget: three attempts, all on LORI renditions ranked higher');
  assert.ok(opened.every(u => new URL(u).origin === 'https://video.blender.org'), 'no Jellyfin or Xtream address reached AVPlay');
});

test('integrated: with the 720p limit, two failing LORI files hand over to the add-on file of the same film', async () => {
  const s = await stack({ behaviour: { openThrows: u => /6402b77c.*-(720|480)\.mp4$/.test(u) } }); await s.connectAll();
  const { createStores: cs } = await loadTs('src/storage/stores.ts');
  await cs(s.kv).ranking.put('default', { sourceOrder: [], preferredLabels: [], qualityCap: 720, preferredAudio: [], preferUserSources: false });
  const p = s.playback.play(s.key('Big Buck Bunny'), 0); await run(s.clock, s.mock, 20000);
  const out = await p;
  assert.equal(out.kind, 'playing');
  assert.match(s.mock.url(), /6402b77c.*-360\.mp4$/, 'the add-on 360p file plays');
  assert.ok(!s.mock.calls.some(c => c.includes('fixture.lori.test')), 'no fixture-origin address was opened');
});

test('integrated: Back during discovery cancels; nothing opens', async () => {
  const s = await stack({ addonDelayMs: 150 }); await s.connectAll();
  const p = s.playback.play(s.key('Big Buck Bunny'), 0);
  await new Promise(r => setTimeout(r, 20)); const stopped = s.playback.stop();
  await run(s.clock, s.mock, 2000); await new Promise(r => setTimeout(r, 300)); await run(s.clock, s.mock, 2000);
  assert.equal((await p).message, 'CANCELLED'); assert.equal(await stopped, 'released');
  assert.equal(s.mock.calls.filter(c => c.startsWith('open')).length, 0);
});

test('integrated: isolation and credentials: a failing source leaves the others; secrets never leave their own server or reach storage', async () => {
  const s = await stack(); const { xt, jf } = await s.connectAll();
  const bad = (await s.registry.addM3u('Wrong token', `${FX.origins.m3u}/other.m3u?token=wrong`)).source;
  await s.connector.approve(bad.id);
  assert.deepEqual(await s.connector.connect(bad.id), { ok: false, reason: 'UNAUTHORIZED' });
  assert.equal(await s.connector.status(xt), 'connected'); assert.equal(await s.connector.status(jf), 'connected');
  assert.ok((await s.discovery.discover(s.key('Sintel'))).candidates.length >= 3, 'Lane A unaffected');
  // Requests per origin: the Xtream account goes only to the Xtream server, the Jellyfin token only to Jellyfin.
  for (const r of s.net.log) {
    if (r.origin !== FX.origins.xtream) assert.ok(!r.query.includes('password') && !r.query.includes('username'), `no Xtream account to ${r.origin}`);
    if (r.origin !== FX.origins.jellyfin) assert.equal(r.hasAuth, false, `no Jellyfin token to ${r.origin}`);
  }
  const stored = JSON.stringify(await Promise.all((await s.kv.keys('')).map(async k => [k, await s.kv.get(k)])));
  for (const secret of SECRETS) assert.ok(!stored.includes(secret), `stored data holds no secret (${secret.slice(0, 4)}…)`);
  const statuses = JSON.stringify([await s.connector.test(xt.id), await s.connector.test(bad.id), s.connector.failure(bad.id)]);
  for (const secret of SECRETS) assert.ok(!statuses.includes(secret));
});

test('integrated: add-on privacy: exactly which title identifiers an add-on receives', async () => {
  const s = await stack(); await s.connectAll();
  const addonCalls = () => s.net.log.filter(r => r.origin === FX.origins.addon).map(r => r.path.replace(/^\/fixture-0001/, ''));
  assert.deepEqual(addonCalls(), ['/manifest.json'], 'connecting reads the manifest only');
  for (const t of ['Big Buck Bunny', 'Sintel', 'Tears of Steel', 'Apollo 11 Restored Moonwalk']) await s.discovery.discover(s.key(t));
  assert.deepEqual(addonCalls(), ['/manifest.json', '/stream/movie/tt1254207.json', '/stream/movie/tt1727587.json'],
    'one stream request per title LORI can name by IMDb id, sent even when LORI itself has the film; titles without an IMDb id are never sent');
  const all = JSON.stringify(s.net.log.filter(r => r.origin === FX.origins.addon));
  for (const x of ['default', 'position', 'profile', 'progress']) assert.ok(!all.includes(x), `no ${x} in add-on requests`);
  await s.addons.setSwitch(false); const before = addonCalls().length;
  await s.discovery.discover(s.key('Big Buck Bunny')); assert.equal(addonCalls().length, before, 'switched off: no request at all');
});

test('integrated: package 2 behaviour is unchanged with nothing connected', async () => {
  const s = await stack({ addonsAllowed: false });
  const p = s.playback.play(s.key('Sintel'), 0); await run(s.clock, s.mock, 8000);
  const out = await p;
  assert.equal(out.kind, 'playing'); assert.match(s.mock.url(), /^https:\/\/video\.blender\.org\//);
  assert.deepEqual(s.net.log, [], 'no fixture or provider request without connected sources');
  assert.equal(s.catalog.userAddonsAllowed, false);
});
