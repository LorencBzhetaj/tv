// LORI Home launcher preparation (E6). Mock platform only: no claim about Tizen 10 behaviour.
import test from 'node:test';
import assert from 'node:assert/strict';
import { loadTs } from './ts-load.mjs';
const h = await loadTs('src/home/launcher.ts');
const { MemoryStore } = await loadTs('src/storage/kv.ts');

const apps = [
  { id: 'O12p0Tvvrb.LORIHome', name: 'LORI Home', show: true, iconPath: null },
  { id: 'O12p0Tvvrb.LORITVProduction', name: 'LORI TV', show: true, iconPath: null },
  { id: '3201907018807.Netflix', name: 'Netflix', show: true, iconPath: null },
  { id: '9Ur5IzDKqV.TizenYouTube', name: 'YouTube', show: true, iconPath: null },
  { id: 'org.volt.firstscreen', name: 'First Screen', show: null, iconPath: null },
  { id: 'com.samsung.tv.store', name: 'Apps', show: true, iconPath: null },
  { id: 'com.samsung.tv.csfs', name: 'Samsung Service', show: null, iconPath: null },
  { id: 'abc.Manual', name: 'e-Manual', show: true, iconPath: null },
  { id: 'xyz.AdPlayer', name: 'Ads', show: true, iconPath: null },
  { id: 'q.Hidden', name: 'Platform hidden', show: false, iconPath: null },
  { id: 'bad id!', name: 'Bad', show: true, iconPath: null },
];

test('discovery hides self, system entries and platform-hidden apps; keeps user-facing Samsung apps', () => {
  const shown = h.visibleApps(apps, h.DEFAULT_LAYOUT, 'O12p0Tvvrb.LORIHome').map(a => a.id);
  assert.deepEqual(shown, ['com.samsung.tv.store', 'O12p0Tvvrb.LORITVProduction', '3201907018807.Netflix', '9Ur5IzDKqV.TizenYouTube']);
});

test('favorites first, then user order; hiding is launcher-only and reversible with showHidden', () => {
  const layout = { ...h.DEFAULT_LAYOUT, favorites: ['9Ur5IzDKqV.TizenYouTube'], order: ['3201907018807.Netflix'], hidden: ['com.samsung.tv.store'] };
  const shown = h.visibleApps(apps, layout, 'O12p0Tvvrb.LORIHome');
  assert.deepEqual(shown.map(a => a.id), ['9Ur5IzDKqV.TizenYouTube', '3201907018807.Netflix', 'O12p0Tvvrb.LORITVProduction']);
  assert.equal(shown[0].favorite, true);
  assert.equal(shown.find(a => a.id === '9Ur5IzDKqV.TizenYouTube').storeHint, true);
  assert.ok(h.visibleApps(apps, layout, 'x', { showHidden: true }).some(a => a.id === 'com.samsung.tv.store'));
  const pinnedSystem = h.visibleApps(apps, { ...h.DEFAULT_LAYOUT, favorites: ['q.Hidden'] }, 'x');
  assert.equal(pinnedSystem[0].id, 'q.Hidden', 'a user pin overrides the platform show flag');
});

test('layout validation rejects unsafe shortcuts, duplicates, oversize and unknown rows', () => {
  const ok = { ...h.DEFAULT_LAYOUT, sequence: 1, shortcuts: [
    { id: 'news', label: 'News', target: { kind: 'lori', route: 'details', workKey: 's:tmdb:1399' } },
    { id: 'yt', label: 'YouTube', target: { kind: 'app', appId: '9Ur5IzDKqV.TizenYouTube', operation: null } }] };
  assert.ok(h.validateLayout(ok));
  const bad = [
    { ...ok, schema: 2 },
    { ...ok, rows: ['apps', 'apps'] },
    { ...ok, rows: ['ads'] },
    { ...ok, favorites: ['a', 'a'] },
    { ...ok, hidden: Array.from({ length: 301 }, (_, i) => `a${i}`) },
    { ...ok, shortcuts: [{ id: 'x', label: 'X', target: { kind: 'url', url: 'https://evil.example' } }] },
    { ...ok, shortcuts: [{ id: 'x', label: 'X', target: { kind: 'app', appId: 'plex.app', operation: 'eden_resume' } }] },
    { ...ok, shortcuts: [{ id: 'x', label: 'X', target: { kind: 'lori', route: 'search', workKey: 'm:tmdb:1' } }] },
    { ...ok, shortcuts: [ok.shortcuts[0], ok.shortcuts[0]] },
  ];
  for (const b of bad) assert.equal(h.validateLayout(b), null, JSON.stringify(b).slice(0, 120));
});

test('launch chain: launch, then allow-listed appControl, then NOT_OPENABLE; uninstalled and disallowed refused', async () => {
  const calls = [];
  const port = { list: async () => apps,
    launch: async id => { calls.push(['launch', id]); return id !== '3201907018807.Netflix'; },
    launchAppControl: async (id, op) => { calls.push(['ac', id, op]); if (id === 'q.Hidden') throw new Error('x'); return id === '3201907018807.Netflix'; } };
  assert.deepEqual(await h.launchApp(port, apps, { appId: '9Ur5IzDKqV.TizenYouTube', appControl: null }), { ok: true, via: 'launch' });
  assert.deepEqual(await h.launchApp(port, apps, { appId: '3201907018807.Netflix', appControl: null }), { ok: true, via: 'appControl' });
  calls.length = 0;
  assert.deepEqual(await h.launchApp(port, apps, { appId: 'missing.App', appControl: null }), { ok: false, reason: 'NOT_INSTALLED' });
  assert.deepEqual(await h.launchApp(port, apps, { appId: '3201907018807.Netflix', appControl: { operation: 'eden_resume', uri: null } }), { ok: false, reason: 'NOT_ALLOWED' });
  assert.deepEqual(calls, [], 'refusals call nothing on the platform');
  const failing = { ...port, launch: async () => false };
  assert.deepEqual(await h.launchApp(failing, apps, { appId: 'q.Hidden', appControl: null }), { ok: false, reason: 'NOT_OPENABLE' });
});

test('layout store: Manager documents must be valid and newer; reset and rollback restore', async () => {
  const s = h.createLayoutStore(new MemoryStore());
  assert.deepEqual(await s.current('p1'), h.DEFAULT_LAYOUT);
  assert.ok(await s.edit('p1', l => ({ ...l, hidden: ['com.samsung.tv.store'], favorites: ['9Ur5IzDKqV.TizenYouTube'] })));
  assert.equal((await s.current('p1')).sequence, 1);
  assert.deepEqual(await s.accept('p1', { ...h.DEFAULT_LAYOUT, sequence: 1 }), { ok: false, reason: 'STALE' });
  assert.deepEqual(await s.accept('p1', { schema: 1 }), { ok: false, reason: 'INVALID' });
  assert.equal(await s.edit('p1', l => ({ ...l, rows: [] })), false, 'invalid edits are refused');
  await s.reset('p1');
  const reset = await s.current('p1');
  assert.deepEqual([reset.hidden, reset.favorites, reset.sequence], [[], [], 2]);
  assert.ok(await s.rollback('p1'));
  assert.deepEqual((await s.current('p1')).hidden, ['com.samsung.tv.store'], 'reset is reversible');
  assert.equal((await s.current('p1')).sequence, 3, 'sequence stays monotonic');
  assert.equal(await s.rollback('p1'), false, 'one level of rollback');
  assert.deepEqual(await s.current('p2'), h.DEFAULT_LAYOUT, 'profiles are isolated');
});
