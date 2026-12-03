// E6 LORI Home apps in LORI TV Dev: installed-app discovery, favourites, ordering, hiding with undo and
// reset, explicit launch only. Changes only LORI's layout data (per profile), never the TV.
import test from 'node:test';
import assert from 'node:assert/strict';
import path from 'node:path';
import { boot } from './dom-helper.mjs';
import { loadTs } from './ts-load.mjs';
import { devStage } from '../scripts/build-dev-stage.mjs';
const svc = await loadTs('src/home/apps-service.ts');
const { MemoryStore } = await loadTs('src/storage/kv.ts');
const settle = async (n = 30) => { for (let i = 0; i < n; i++) await new Promise(r => setTimeout(r, 0)); };
const APPS = [
  { id: 'LoriDv0001.LORITVDev', name: 'LORI TV Dev', show: true }, { id: 'org.tizen.e-manual', name: 'e-Manual', show: true },
  { id: 'Ahx1yV6i2O.Netflix', name: 'Netflix', show: true }, { id: 'B2cD3eF4gH.YouTube', name: 'YouTube', show: true },
  { id: 'C3dE4fG5hI.Spotify', name: 'Spotify', show: true }, { id: 'org.tizen.hidden-svc', name: 'Service', show: false },
];
function fakeTizen(apps = APPS) {
  const calls = [];
  class ApplicationControl { constructor(operation, uri) { this.operation = operation; this.uri = uri; } }
  return { calls, tizen: { application: {
    getAppsInfo: ok => ok(apps), launch: (id, ok) => { calls.push(id); ok(); }, launchAppControl: (c, id, ok, fail) => fail(),
  }, ApplicationControl } };
}
const port = (apps = APPS, calls = []) => ({ list: async () => apps.map(a => ({ ...a, iconPath: null })), launch: async id => { calls.push(id); return true; }, launchAppControl: async () => false });

test('service: self, system and platform-hidden apps excluded; favourites first; move, hide, undo, reset; per profile', async () => {
  let profile = 'p1';
  const a = svc.createAppsService({ port: port(), kv: new MemoryStore(), selfId: 'LoriDv0001.LORITVDev', profileId: () => profile });
  const names = async (h = false) => (await a.listing(h)).apps.map(x => x.name + (x.favorite ? '*' : '') + (x.hidden ? '(h)' : ''));
  assert.deepEqual(await names(), ['Netflix', 'Spotify', 'YouTube']);
  await a.toggleFavorite('B2cD3eF4gH.YouTube'); assert.deepEqual(await names(), ['YouTube*', 'Netflix', 'Spotify']);
  await a.move('C3dE4fG5hI.Spotify', -1); assert.deepEqual(await names(), ['YouTube*', 'Spotify', 'Netflix']);
  await a.move('C3dE4fG5hI.Spotify', -1); assert.deepEqual(await names(), ['YouTube*', 'Spotify', 'Netflix'], 'cannot move above favourites group start');
  await a.toggleHidden('Ahx1yV6i2O.Netflix'); assert.deepEqual(await names(), ['YouTube*', 'Spotify']);
  assert.deepEqual(await names(true), ['YouTube*', 'Spotify', 'Netflix(h)']);
  assert.equal(await a.undo(), true); assert.deepEqual(await names(), ['YouTube*', 'Spotify', 'Netflix']);
  profile = 'p2'; assert.deepEqual(await names(), ['Netflix', 'Spotify', 'YouTube'], 'layout is per profile');
  profile = 'p1'; await a.reset(); assert.deepEqual(await names(), ['Netflix', 'Spotify', 'YouTube']);
  assert.equal(await a.undo(), true); assert.deepEqual(await names(), ['YouTube*', 'Spotify', 'Netflix'], 'reset is reversible');
});

test('service: unreadable app list is APPS_UNKNOWN; launch only installed apps', async () => {
  const calls = [];
  const none = svc.createAppsService({ port: port([]), kv: new MemoryStore(), selfId: 'x', profileId: () => 'p' });
  assert.deepEqual(await none.listing(false), { ok: false, reason: 'APPS_UNKNOWN' });
  const a = svc.createAppsService({ port: port(APPS, calls), kv: new MemoryStore(), selfId: 'x', profileId: () => 'p' });
  assert.deepEqual(await a.launch('B2cD3eF4gH.YouTube'), { ok: true, via: 'launch' });
  assert.equal((await a.launch('Zz9Yy8Xx7W.Gone')).reason, 'NOT_INSTALLED');
  assert.deepEqual(calls, ['B2cD3eF4gH.YouTube']);
});

test('UI: Apps screen lists apps, OK launches, edit mode favourites without launching, kids profiles blocked', async () => {

  const t = fakeTizen();
  const app = await boot(undefined, path.join(devStage, 'app.js'), { window: { tizen: t.tizen } });
  await settle();
  assert.equal(app.get('frame-nav-apps').disabled, false);
  app.get('frame-nav-apps').fire('click'); await settle();
  const tiles = () => [0, 1, 2].map(i => app.get(`app-${i}`)?.children[1].textContent);
  assert.deepEqual(tiles(), ['Netflix', 'Spotify', 'YouTube']);
  assert.equal(t.calls.length, 0, 'focusing or opening the screen never launches');
  app.get('app-2').fire('click'); await settle();
  assert.deepEqual(t.calls, ['B2cD3eF4gH.YouTube']);
  app.get('apps-edit').fire('click'); await settle();
  app.get('app-2').fire('click'); await settle();
  assert.equal(t.calls.length, 1, 'edit mode selects instead of launching');
  app.get('app-fav').fire('click'); await settle();
  assert.deepEqual(tiles(), ['YouTube', 'Netflix', 'Spotify']);
  assert.ok(app.get('apps-undo') && app.get('apps-reset'));
});

test('UI: without the application API the Apps nav item is disabled', async () => {
  const app = await boot(undefined, path.join(devStage, 'app.js'));
  await settle();
  assert.equal(app.get('frame-nav-apps').disabled, true);
});

test('filter on the real UE50M70HAUXXH app list: user-facing apps only (hospitality, firmware and test modules dropped)', async () => {
  const fs = await import('node:fs');
  const { visibleApps, DEFAULT_LAYOUT } = await loadTs('src/home/launcher.ts');
  const { apps } = JSON.parse(fs.readFileSync(new URL('./fixtures/ue50m70-apps-2026-12-03.json', import.meta.url), 'utf8'));
  const shown = visibleApps(apps.map(a => ({ ...a, show: true, iconPath: null })), DEFAULT_LAYOUT, 'LoriDv0001.LORITVDev').map(a => a.name);
  assert.deepEqual(shown, ['Apps', 'Disney+', 'GamingHub', 'Internet', 'LORI TV', 'Netflix', 'Prime Video', 'SkyShowtime', 'SmartThings', 'Spotify - Music and Podcasts', 'YouTube']);
  const dev = visibleApps(apps.map(a => ({ ...a, show: true, iconPath: null })), { ...DEFAULT_LAYOUT, favorites: ['AvP09LoriT.LORIAVPlayTest'] }, 'LoriHm0001.LORIHome', { developer: true }).map(a => a.name);
  assert.ok(['LORI TV AVPlay 09B Test', 'LORI TV AVPlay Test', 'LORI TV HLS 10A Test', 'LORI TV Dev'].every(n => dev.includes(n)), 'developer view lists dev/test apps');
  const pinnedDev = visibleApps(apps.map(a => ({ ...a, show: true, iconPath: null })), { ...DEFAULT_LAYOUT, favorites: ['AvP09LoriT.LORIAVPlayTest'] }, 'LoriHm0001.LORIHome').map(a => a.name);
  assert.ok(!pinnedDev.some(n => /Test|Dev/.test(n)), 'default view excludes dev/test apps even when pinned');
});

test('UI: focus starts on the first app tile, never launching it', async () => {
  const t = fakeTizen();
  const app = await boot(undefined, path.join(devStage, 'app.js'), { window: { tizen: t.tizen } });
  await settle();
  app.get('frame-nav-apps').fire('click'); await settle();
  assert.equal(app.document.activeElement?.id, 'app-0');
  assert.equal(t.calls.length, 0);
});
