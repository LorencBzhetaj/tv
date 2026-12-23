// Parental control (stabilization 2026-12-22): unknown is restricted, the check sits in the actions, and neither a slow
// nor a failing database opens adult functions. UI cases run the built Dev app; IndexedDB is the double in fake-idb.mjs.
import test from 'node:test';
import assert from 'node:assert/strict';
import path from 'node:path';
import { boot } from './dom-helper.mjs';
import { fakeIdb } from './fake-idb.mjs';
import { loadTs } from './ts-load.mjs';
import { devStage } from '../scripts/build-dev-stage.mjs';
const wait = ms => new Promise(r => setTimeout(r, ms));
const until = async (f, ms = 4000) => { for (const end = Date.now() + ms; Date.now() < end;) { if (f()) return true; await wait(5); } return !!f(); };
const all = n => [n.textContent, ...n.children.map(all)].join(' ');
const KID = { id: 'p-kid', name: 'Ana', kids: true, createdAt: '2026-01-01T00:00:00.000Z' }, ADULT = { id: 'default', name: 'LORI', kids: false, createdAt: '1970-01-01T00:00:00.000Z' };
const kidDb = () => fakeIdb({ 'profiles:list': [ADULT, KID], 'profiles:active': KID.id });
const P = await loadTs('src/profiles/profile-service.ts'), K = await loadTs('src/storage/kv.ts'), ST = await loadTs('src/storage/startup.ts');
const make = (kv, more = {}) => P.createProfileService({ kv, sha256: t => `h${t.length}`, now: () => 1000, randomId: () => 'x1', randomSalt: () => 'salt', ...more });
const start = idb => boot(undefined, path.join(devStage, 'app.js'), { window: { indexedDB: idb } });
const ready = app => until(() => app.document.getElementById('frame-screen')?.children.length);

test('startup: nothing is mounted while the saved profiles are still being read; a slow kids profile opens as kids', async () => {
  const idb = kidDb(); idb.delayMs = 700; // each database call; several run before the first screen
  const app = await start(idb);
  await wait(600);
  assert.equal(app.host.children.length, 0, 'no screen, no button, no shortcut before the profile is known');
  assert.ok(await until(() => app.status.textContent.startsWith('Opening your saved data'), 4000), 'the wait is said on screen');
  idb.delayMs = 0;
  assert.ok(await ready(app));
  assert.match(all(app.get('frame-screen')), /Kids profile: Ana/);
});

test('startup: a database that cannot be opened gives a restricted session with a way on, never an adult one', async () => {
  const slow = kidDb(); slow.openFails = true;
  const r = await ST.openStorage({ factory: slow, limitMs: 60, retryMs: 10 });
  assert.equal(r.state, 'unavailable');
  const hung = kidDb(); hung.hang = true;
  assert.equal((await ST.openStorage({ factory: hung, limitMs: 60, retryMs: 10 })).state, 'unavailable');
  assert.equal((await ST.openStorage({ factory: undefined })).state, 'session', 'no IndexedDB on the platform: nothing can have been saved');
  let tries = 0; const flaky = kidDb(), open = flaky.open; flaky.open = () => { flaky.openFails = ++tries < 3; return open.call(flaky); };
  const ok = await ST.openStorage({ factory: flaky, limitMs: 2000, retryMs: 5 });
  assert.equal(ok.state, 'persistent'); assert.deepEqual(await ok.kv.get('profiles:active'), KID.id, 'a short fault is retried on the same data');
  const s = await make(r.kv, { trusted: false });
  assert.equal(s.restricted(), true); assert.equal(s.known(), false);
  assert.equal(await s.switchTo('default'), 'STORAGE');
  assert.deepEqual(await s.create('Eve', false), { error: 'RESTRICTED' });
});

test('service: read errors, a late answer, a damaged list and a missing active profile all fail closed, and retry recovers', async () => {
  const idb = kidDb(); idb.fault = (_m, op) => (op === 'get' ? 'fail' : undefined);
  const s = await make(new K.IndexedDbStore(idb));
  assert.equal(s.restricted(), true); assert.equal(s.known(), false); assert.deepEqual(await s.list(), []);
  idb.fault = () => undefined;
  assert.equal(await s.retry(), true); assert.equal(s.current().id, KID.id); assert.equal(s.restricted(), true);

  const adult = fakeIdb({ 'profiles:list': [ADULT, KID] }); adult.delayMs = 80;
  const late = await make(new K.IndexedDbStore(adult), { loadMs: 20 });
  assert.equal(late.restricted(), true, 'an adult profile that arrives too late does not open the session by itself');
  await wait(200); assert.equal(late.restricted(), true);
  adult.delayMs = 0; assert.equal(await late.retry(), true); assert.equal(late.restricted(), false);

  for (const list of [[], 'x', [{ name: 'no id' }], null]) assert.equal((await make(new K.IndexedDbStore(fakeIdb({ 'profiles:list': list })))).restricted(), true, JSON.stringify(list));
  assert.equal((await make(new K.IndexedDbStore(fakeIdb({ 'profiles:list': [ADULT], 'profiles:active': 'p-gone' })))).restricted(), true, 'the active profile is not in the list');
  assert.equal((await make(new K.IndexedDbStore(fakeIdb({ 'profiles:list': [{ id: 'a', name: 'A' }] })))).restricted(), true, 'a record that does not say "not kids" is kids');
  assert.equal((await make(new K.IndexedDbStore(fakeIdb()))).restricted(), false, 'first run: one adult profile');
});

test('service: switching is restricted from the first moment until the choice is saved; a failed or concurrent switch never leaves adult state', async () => {
  const idb = fakeIdb({ 'profiles:list': [ADULT, KID] }), s = await make(new K.IndexedDbStore(idb));
  assert.equal(s.restricted(), false);
  const before = s.revision(); idb.delayMs = 20;
  const to = s.switchTo(KID.id);
  await wait(5); assert.equal(s.restricted(), true, 'restricted while the switch is being saved');
  assert.equal(await to, 'ok'); assert.ok(s.revision() > before);
  assert.equal(s.current().id, KID.id);
  idb.delayMs = 0; idb.fault = (m, op) => (m === 'readwrite' && op === 'put' ? 'fail' : undefined);
  assert.equal(await s.switchTo('default'), 'STORAGE'); assert.equal(s.restricted(), true, 'still the kids profile when the change could not be saved');
  idb.fault = () => undefined;
  const [a, b] = await Promise.all([s.switchTo('default'), s.switchTo(KID.id)]);
  assert.deepEqual([a, b], ['ok', 'ok']); assert.equal(s.current().id, KID.id, 'the last choice wins'); assert.equal(idb.data.get('profiles:active'), KID.id);
});

test('service: a kids profile cannot create or remove profiles or touch the PIN', async () => {
  const idb = kidDb(), s = await make(new K.IndexedDbStore(idb)), saved = JSON.stringify([...idb.data]);
  assert.deepEqual(await s.create('Eve', false), { error: 'RESTRICTED' });
  assert.equal(await s.remove('default'), 'RESTRICTED');
  assert.deepEqual(await s.setPin('1234'), { ok: false, reason: 'RESTRICTED' });
  assert.deepEqual(await s.clearPin('1234'), { ok: false, reason: 'RESTRICTED' });
  assert.equal(JSON.stringify([...idb.data]), saved);
});

test('guarded actions: refused inside the action, asked again at every call, other members untouched', async () => {
  let on = false; const calls = [];
  const g = P.guardActions({ get size() { return calls.length; }, add: x => { calls.push(x); return 'added'; }, list: () => calls }, () => on, ['add']);
  assert.equal(g.add(1), 'added'); on = true;
  await assert.rejects(g.add(2), /RESTRICTED_PROFILE/); assert.deepEqual(g.list(), [1]); assert.equal(g.size, 1);
  on = false; assert.equal(g.add(3), 'added');
});

test('app: kids profile has no way into Sources, not through the menu, a stale button, the back stack or a direct call', async () => {
  const idb = kidDb(), app = await start(idb); await ready(app);
  app.get('frame-nav-settings').fire('click'); await until(() => app.document.getElementById('settings-subtitles'));
  assert.equal(app.document.getElementById('settings-sources'), null, 'no Sources button');
  assert.equal(app.document.getElementById('settings-mirror'), null);
  // Leave the kids profile (no PIN set in this database), open Settings, keep its button, and go back to kids.
  app.get('frame-header-profiles').fire('click'); await until(() => app.document.getElementById('profile-0'));
  app.get('profile-0').fire('click'); await until(() => app.get('frame-status').textContent === 'Now watching as LORI.');
  app.get('frame-nav-settings').fire('click'); await until(() => app.document.getElementById('settings-sources'));
  const stale = app.get('settings-sources');
  stale.fire('click'); await until(() => app.document.getElementById('m3u-add'));
  const add = app.get('m3u-add'), name = app.get('m3u-name'), url = app.get('m3u-url');
  app.get('frame-header-profiles').fire('click'); await until(() => app.document.getElementById('profile-1'));
  app.get('profile-1').fire('click'); await until(() => app.get('frame-status').textContent === 'Now watching as Ana.');
  stale.fire('click'); await wait(30);
  assert.equal(app.document.getElementById('m3u-add'), null); assert.equal(app.get('frame-status').textContent, 'Not available in a kids profile.');
  // The form of the previous profile is off screen; pressing its old button still saves nothing.
  name.value = 'Mine'; url.value = 'https://example.test/list.m3u';
  app.get('frame-status').textContent = '';
  add.fire('click'); await wait(30);
  assert.equal(app.get('frame-status').textContent, 'Not available in a kids profile.');
  assert.equal([...idb.data.keys()].some(k => /source/i.test(k) && JSON.stringify(idb.data.get(k)).includes('example.test')), false);
});

test('app: a title not marked for children cannot be opened or played in a kids session by an old card', async () => {
  const idb = fakeIdb({ 'profiles:list': [ADULT, KID] }), app = await start(idb); await ready(app);
  await until(() => app.document.getElementById('rail-movies-0'));
  const card = app.get('rail-movies-0');
  card.fire('click'); await until(() => app.document.getElementById('details-primary'));
  const play = app.get('details-primary');
  app.get('frame-header-profiles').fire('click'); await until(() => app.document.getElementById('profile-1'));
  app.get('profile-1').fire('click'); await until(() => app.get('frame-status').textContent === 'Now watching as Ana.');
  play.fire('click'); await wait(30);
  assert.equal(app.get('player').hidden, true, 'the play handler refuses'); assert.equal(app.get('frame-status').textContent, 'Not available in a kids profile.');
  card.fire('click'); await wait(30);
  assert.equal(app.document.getElementById('details-primary'), null);
});

test('app: list reads that fail after a switch to kids do not leave the adult screen in place', async () => {
  const idb = fakeIdb({ 'profiles:list': [ADULT, KID] }), app = await start(idb); await ready(app);
  await until(() => app.document.getElementById('rail-movies-0'));
  app.get('frame-header-profiles').fire('click'); await until(() => app.document.getElementById('profile-1'));
  idb.fault = (m, op, k) => (m === 'readonly' && (op === 'keys' || !/^profiles:|^pin:/.test(k)) ? 'fail' : undefined);
  app.get('profile-1').fire('click');
  assert.ok(await until(() => /Kids profile: Ana/.test(all(app.get('frame-screen')))));
  assert.equal(app.document.getElementById('rail-movies-0'), null);
});
