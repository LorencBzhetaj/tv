// Package 3, W6: user add-ons with an IN-MEMORY add-on transport. SIMULATED: no real add-on server, no TV.
import test from 'node:test';
import assert from 'node:assert/strict';
import { loadTs } from './ts-load.mjs';
const U = await loadTs('src/addons/user-addons.ts');
const C = await loadTs('src/providers/contracts.ts');
const D = await loadTs('src/providers/discovery.ts');
const { createAddonClient } = await loadTs('src/addons/stremio-client.ts');
const { gateCandidate } = await loadTs('src/resolver/gate.ts');
const { licenceLinks } = await loadTs('src/publisher/static-addon.ts');
const { MemoryStore } = await loadTs('src/storage/kv.ts');
const { SessionCredentialStore } = await loadTs('src/storage/credentials.ts');

const ORIGIN = 'https://addon.example', MANIFEST = `${ORIGIN}/tok-SECRET123/manifest.json`, MEDIA = 'https://films.example';
const files = {
  [MANIFEST]: { id: 'org.test', version: '1.0.0', name: 'Open Films', types: ['movie'], resources: ['stream'], idPrefixes: ['tt'] },
  [`${ORIGIN}/tok-SECRET123/stream/movie/tt1254207.json`]: { streams: [
    { name: '720p', url: `${MEDIA}/bbb-720.mp4` }, { name: 'Torrent', infoHash: 'abc' }, { name: 'Plain', url: 'http://films.example/x.mp4' },
    { name: 'Elsewhere', url: 'https://other.example/x.mp4' }, { name: 'Proxy', url: `${MEDIA}/p.mp4`, behaviorHints: { proxyHeaders: { request: { Referer: 'x' } } } }] },
};
function setup(over = {}) {
  const requested = [];
  const transport = { async get(url) { requested.push(url); const body = files[url]; if (!body) throw new Error('ADDON_HTTP'); return new TextEncoder().encode(JSON.stringify(body)); } };
  const engine = new C.ProviderEngine(), kv = new MemoryStore(), credentials = new SessionCredentialStore();
  let control = over.control ?? true;
  const addons = U.createUserAddons({ kv, credentials, engine, transport, buildOrigins: new Set(over.build ?? [ORIGIN]), mediaOrigins: new Set([MEDIA]), controlAllows: () => control,
    imdbOf: k => (k === 'm:tmdb:10378' ? 'tt1254207' : null), now: () => '2026-12-12T00:00:00Z' });
  return { addons, engine, kv, credentials, requested, setControl: v => { control = v; } };
}
const gate = (c, x) => gateCandidate(c, { laneA: () => ({ eligible: true, reasons: [] }), userSource: id => x.addons.userSource(id), credentialAvailable: () => false, userAddonsAllowed: x.addons.allowed(),
  revoked: { urls: new Set(), stableIds: new Set() }, countryAlpha3: null, formats: new Set(['mp4', 'hls']) });

test('W6: added only by a typed https manifest address; its token is a secret and only the origin is shown (AC-ADD-6)', async () => {
  const x = setup();
  assert.deepEqual(await x.addons.add('A', 'http://addon.example/manifest.json'), { ok: false, error: 'HTTPS_REQUIRED' });
  assert.deepEqual(await x.addons.add('A', 'https://addon.example/catalog.json'), { ok: false, error: 'NOT_MANIFEST' });
  const r = await x.addons.add('Open', MANIFEST); assert.equal(r.ok, true);
  assert.equal(r.addon.origin, ORIGIN);
  assert.ok(!JSON.stringify(await x.kv.get('addons/list')).includes('SECRET123'), 'the address with its token is not in the store');
  assert.equal(await x.credentials.get(r.addon.credentialRef), MANIFEST);
  assert.deepEqual(await x.addons.add('Again', MANIFEST), { ok: false, error: 'DUPLICATE' });
  assert.deepEqual(x.requested, [], 'adding fetches nothing');
});

test('W6: kill switch, the owner switch, the package and the owner yes all gate use; then Play asks it and keeps only allowed streams', async () => {
  const x = setup({ control: false }); const { addon } = await x.addons.add('Open', MANIFEST);
  assert.equal(await x.addons.status(addon), 'blocked-by-control');
  x.setControl(true); assert.equal(await x.addons.status(addon), 'off', 'off by default');
  await x.addons.setSwitch(true); assert.equal(await x.addons.status(addon), 'needs-approval');
  const notBuilt = setup({ build: [] }); await notBuilt.addons.setSwitch(true); const nb = (await notBuilt.addons.add('Open', MANIFEST)).addon;
  assert.equal(await notBuilt.addons.status(nb), 'not-in-build'); assert.equal(await notBuilt.addons.approve(nb.id), false);
  assert.deepEqual(await x.addons.connect(addon.id), { ok: false, reason: 'NEEDS_APPROVAL' }); assert.deepEqual(x.requested, []);
  await x.addons.approve(addon.id);
  assert.deepEqual(await x.addons.connect(addon.id), { ok: true, name: 'Open Films' });
  const d = D.createDiscovery({ engine: x.engine, local: () => [], limitMs: 500 });
  const r = await d.discover('m:tmdb:10378');
  assert.deepEqual(r.candidates.map(c => c.url), [`${MEDIA}/bbb-720.mp4`], 'torrent, plain http, other origin and proxy streams are dropped');
  const c = r.candidates[0];
  assert.match(c.name, /^Open Films \(addon\.example\) · 720p$/, 'add-on name and server shown with the source (AC-ADD-9)');
  assert.equal(c.providerId, `addon:${addon.id}`); assert.deepEqual(gate(c, x), { ok: true });
  assert.ok(x.requested.every(u => u.endsWith('/manifest.json') || u.includes('/stream/')), 'only manifest and stream requests: no player or library events');
  // Kill switch from a newer control: nothing is asked, and the gate refuses what remained.
  x.setControl(false);
  assert.deepEqual((await d.discover('m:tmdb:10378')).candidates, []); assert.deepEqual(gate(c, x), { ok: false, reason: 'USER_ADDONS_DISABLED' });
  await x.addons.sync(); assert.equal(x.engine.get(`addon:${addon.id}`), undefined, 'unregistered on the next control refresh (AC-ADD-10)');
});

test('W6: switching add-ons off or removing one takes its sources away at once (AC-ADD-8)', async () => {
  const x = setup(); const { addon } = await x.addons.add('Open', MANIFEST); await x.addons.setSwitch(true); await x.addons.approve(addon.id); await x.addons.connect(addon.id);
  await x.addons.setSwitch(false); assert.equal(x.engine.get(`addon:${addon.id}`), undefined);
  await x.addons.setSwitch(true); await x.addons.connect(addon.id); await x.addons.remove(addon.id);
  assert.equal(x.engine.get(`addon:${addon.id}`), undefined); assert.equal(await x.credentials.get(addon.credentialRef), null); assert.deepEqual(await x.addons.list(), []);
});

test('W6: client paging with skip, the subtitles route, episode ids, and real licence links in LORI\'s manifest', async () => {
  const pages = { 'https://a.example/catalog/movie/c.json': [1, 2], 'https://a.example/catalog/movie/c/skip=2.json': [3], 'https://a.example/catalog/movie/c/skip=3.json': [] };
  const client = createAddonClient({ manifestUrl: 'https://a.example/manifest.json', transport: { async get(url) {
    if (url.endsWith('/manifest.json')) return new TextEncoder().encode(JSON.stringify({ id: 'a', version: '1', name: 'A', types: ['movie'], resources: ['catalog', 'subtitles'] }));
    if (url.includes('/subtitles/')) return new TextEncoder().encode(JSON.stringify({ subtitles: [{ url: 'https://s.example/a.srt', lang: 'sqi' }, { lang: 'x' }] }));
    return new TextEncoder().encode(JSON.stringify({ metas: (pages[url] ?? []).map(n => ({ id: `tt000000${n}`, type: 'movie', name: `F${n}` })) })); } } });
  assert.deepEqual((await client.catalogAll('movie', 'c')).map(m => m.name), ['F1', 'F2', 'F3']);
  assert.deepEqual(await client.subtitles('movie', 'tt0000001'), [{ url: 'https://s.example/a.srt', lang: 'sqi' }]);
  assert.deepEqual(U.stremioId('e:tmdb:1399:1:2', k => (k === 's:tmdb:1399' ? 'tt0944947' : null)), { type: 'series', id: 'tt0944947:1:2' });
  assert.deepEqual(U.stremioId('m:p:lori-open:lori~sintel', () => 'tt1727587'), { type: 'movie', id: 'tt1727587' }, 'a LORI title with a known IMDb id');
  assert.equal(U.stremioId('m:p:src:1', () => null), null, 'no IMDb id: never asked');
  assert.deepEqual(licenceLinks('CC-BY 3.0 (film); soundtrack CC-BY-ND 3.0').map(l => l.url), ['https://creativecommons.org/licenses/by/3.0/']);
  assert.deepEqual(licenceLinks('US government work (NASA)'), [], 'no placeholder link');
});
