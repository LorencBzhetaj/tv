// LORI Home standalone stage (E6): separate identity, no network, approved privileges only; the app
// boots from the staged bundle, lists apps, opens LORI TV and keeps Home open on Back.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import path from 'node:path';
import { boot } from './dom-helper.mjs';
import { homeStage, verifyHomeStage, HOME_ID } from '../scripts/build-home-stage.mjs';
const settle = async (n = 40) => { for (let i = 0; i < n; i++) await new Promise(r => setTimeout(r, 0)); };
const APPS = [
  { id: HOME_ID, name: 'LORI Home', show: true }, { id: 'O12p0Tvvrb.LORITVProduction', name: 'LORI TV', show: true },
  { id: 'Ahx1yV6i2O.Netflix', name: 'Netflix', show: true }, { id: 'AvP09LoriT.LORIAVPlayTest', name: 'LORI TV AVPlay Test', show: true }, { id: 'org.tizen.e-manual', name: 'e-Manual', show: true },
];
function fakeTizen(apps = APPS) {
  const calls = [];
  class ApplicationControl { constructor(operation, uri) { this.operation = operation; this.uri = uri; } }
  return { calls, tizen: { application: { getAppsInfo: ok => ok(apps), launch: (id, ok) => { calls.push(id); ok(); }, launchAppControl: (c, id, ok, fail) => fail() }, ApplicationControl } };
}
const store = () => { const m = new Map(); return { getItem: k => m.get(k) ?? null, setItem: (k, v) => m.set(k, String(v)), removeItem: k => m.delete(k) }; };

test('home stage: verified separate identity, approved privileges, no network', async () => {
  assert.deepEqual(await verifyHomeStage(), ['app.js', 'assets/icon.png', 'boot.css', 'config.xml', 'index.html']);
  const html = await fs.readFile(path.join(homeStage, 'index.html'), 'utf8');
  assert.match(html, /<title>LORI Home<\/title>/); assert.match(html, /connect-src 'none'/);
});

test('home boot: apps listed (self and system excluded), LORI TV opens, Back keeps Home open', async () => {
  const t = fakeTizen();
  const app = await boot(store(), path.join(homeStage, 'app.js'), { window: { tizen: t.tizen } });
  await settle();
  assert.equal(app.status.dataset.state, 'ready');
  const names = []; for (let i = 0; app.get(`app-${i}`); i++) names.push(app.get(`app-${i}`).textContent || app.get(`app-${i}`).children.map(c => c.textContent).join(' '));
  assert.ok(names.some(n => /Netflix/.test(n)), names.join('|'));
  assert.ok(!names.some(n => /LORI Home|e-Manual|AVPlay Test/.test(n)), 'self, system and developer apps are not listed by default');
  app.get('apps-edit').click(); await settle(); app.get('apps-developer').click(); await settle();
  const devNames = []; for (let i = 0; app.get(`app-${i}`); i++) devNames.push(app.get(`app-${i}`).children.map(c => c.textContent).join(' '));
  assert.ok(devNames.some(n => /AVPlay Test/.test(n)), 'developer view shows them');
  assert.equal(app.window.localStorage.getItem('lori-home-developer'), '1', 'developer view is remembered');
  app.get('apps-developer').click(); await settle(); app.get('apps-edit').click(); await settle();
  app.get('home-lori').click(); await settle();
  assert.deepEqual(t.calls, ['O12p0Tvvrb.LORITVProduction']);
  const ev = app.get('home-lori').fire('keydown', { key: 'Escape', keyCode: 10009 }); await settle();
  assert.equal(ev.prevented, true, 'Back is consumed: Home stays open');
  assert.ok(app.get('home-lori'), 'still rendered');
});

test('home boot: LORI TV missing is reported, nothing launched', async () => {
  const t = fakeTizen(APPS.filter(a => !a.id.startsWith('O12p0')));
  const app = await boot(store(), path.join(homeStage, 'app.js'), { window: { tizen: t.tizen } });
  await settle();
  app.get('home-lori').click(); await settle();
  assert.deepEqual(t.calls, []);
  assert.notEqual(app.get('home-status').textContent, '');
});
