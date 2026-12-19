// LORI TV Dev identity (plan M1): separate package, no network, packaged clip, test-signed catalog
// that only this identity accepts. Production stays network-locked and carries no dev content.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import path from 'node:path';
import { boot } from './dom-helper.mjs';
import { root, stage } from '../scripts/lib.mjs';
import { verifyDevStage, devStage, DEV_ID, devFiles, CATALOG_DATA } from '../scripts/build-dev-stage.mjs';
const settle = async (n = 20) => { for (let i = 0; i < n; i++) await new Promise(r => setTimeout(r, 0)); };
// Read-only: scripts/test.mjs builds both stages once before any test runs (no test writes a stage).
const files = await verifyDevStage();

test('dev stage: own identity, approved dev privileges only (no internet), no <access>, connect-src none, media-src self', async () => {
  assert.deepEqual(files, devFiles);
  const xml = await fs.readFile(path.join(devStage, 'config.xml'), 'utf8');
  assert.match(xml, new RegExp(`<tizen:application id="${DEV_ID.replace('.', '\\.')}" package="LoriDv0001"`));
  assert.doesNotMatch(xml, /O12p0Tvvrb|<access|privilege\/internet/);
  assert.deepEqual([...xml.matchAll(/<tizen:privilege name="([^"]+)"/g)].map(m => m[1].replace('http://tizen.org/privilege/', '')), ['filesystem.read', 'tv.inputdevice', 'application.launch', 'application.info', 'keymanager']);
  assert.match(xml, /connect-src 'none'; base-uri/); assert.match(xml, /media-src 'self'/);
});

test('production stage carries no dev catalog, clip, player or test signature', async () => {
  const prod = await fs.readFile(path.join(stage, 'app.js'), 'utf8'), dev = await fs.readFile(path.join(devStage, 'app.js'), 'utf8');
  assert.match(dev, /TEST-NOT-A-SIGNATURE/); assert.match(dev, /application\/avplayer/);
  for (const marker of ['TEST-NOT-A-SIGNATURE', 'lori-archive', 'avplayer', 'lori-test-clip', 'webapis']) assert.ok(!prod.includes(marker), marker);
  const xml = await fs.readFile(path.join(root, 'config.xml'), 'utf8');
  assert.doesNotMatch(xml, /<tizen:privilege|<access/);
});

test('dev app boots: test clip playable, rights-pending titles metadata-only with no Play', async () => {
  const app = await boot(undefined, path.join(devStage, 'app.js'));
  await settle();
  assert.equal(app.status.dataset.state, 'ready');
  assert.equal(app.get('rail-movies-0').children[1].textContent, 'LORI Test Clip');
  app.get('frame-nav-movies').fire('click'); await settle();
  const titles = [0, 1, 2, 3].map(i => app.get(`grid-movies-${i}`).children[1].textContent);
  assert.deepEqual(titles, ['LORI Test Clip', 'LORI Track Test', 'Night of the Living Dead', 'Tears of Steel']);
  const all = []; for (let i = 0; app.get(`grid-movies-${i}`); i++) all.push(app.get(`grid-movies-${i}`).children[1].textContent);
  const firstTest = all.findIndex(t => t.endsWith('[Test]'));
  assert.ok(firstTest === -1 || all.slice(firstTest).every(t => t.endsWith('[Test]')), 'labelled [Test] fixtures sort after every real title (TV regression 2026-12-05)');
  app.get('grid-movies-2').fire('click'); await settle();
  assert.equal(app.get('details-primary'), null, 'metadata never makes a title playable');
  assert.equal(app.get('details-sources'), null);
  app.get('details-watchlist').fire('keydown', { key: 'Escape' }); app.tick(1000); await settle();
  app.get('grid-movies-0').fire('click'); await settle();
  assert.equal(app.get('details-primary').textContent, 'Play');
  assert.equal(app.get('player').hidden, true);
});

test('B5: catalog files have fixed names; the default stage has no catalog data and no fetch; app.js stays small', async () => {
  for (const n of ['data/index.json', 'data/titles/14.json', 'data/seasons/37854-0.json']) assert.match(n, CATALOG_DATA);
  for (const n of ['data/../config.xml', 'data/x.js', 'data/seasons/1.json', 'index.json']) assert.doesNotMatch(n, CATALOG_DATA);
  const js = await fs.readFile(path.join(devStage, 'app.js'), 'utf8');
  assert.ok(!js.includes('fetch(')); assert.ok(js.length < 600_000, `app.js ${js.length}`);
});

test('no test file builds or rewrites a stage (scripts/test.mjs builds once, before tests)', async () => {
  for (const f of await fs.readdir(path.join(root, 'tests'))) {
    if (!f.endsWith('.mjs')) continue;
    const text = await fs.readFile(path.join(root, 'tests', f), 'utf8');
    assert.doesNotMatch(text, /buildDevStage\(|scripts\/build\.mjs'\]|scripts\/build-dev-stage\.mjs'\]/, f);
  }
});
