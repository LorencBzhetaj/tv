// M5 Source Manager: registry rules (no secrets in descriptors, gate closed) and the Settings UI.
import test from 'node:test';
import assert from 'node:assert/strict';
import path from 'node:path';
import { loadTs } from './ts-load.mjs';
import { boot } from './dom-helper.mjs';
import { devStage } from '../scripts/build-dev-stage.mjs';
const reg = await loadTs('src/sources/source-registry.ts');
const { MemoryStore } = await loadTs('src/storage/kv.ts');
const { SessionCredentialStore } = await loadTs('src/storage/credentials.ts');
const settle = async (n = 30) => { for (let i = 0; i < n; i++) await new Promise(r => setTimeout(r, 0)); };
const make = (network = false) => { const kv = new MemoryStore(), creds = new SessionCredentialStore(); return { kv, creds, r: reg.createSourceRegistry({ kv, credentials: creds, networkAllowed: () => network, allowPrivateHttp: () => false, now: () => '2026-12-03T10:00:00Z' }) }; };

test('registry: M3U and Xtream secrets never reach the stored descriptor; status follows the network gate', async () => {
  const { kv, creds, r } = make(false);
  const m = await r.addM3u('My IPTV', 'https://iptv.example/get.php?username=alice&password=s3cret&type=m3u');
  assert.equal(m.ok, true);
  const x = await r.addXtream('Box', 'https://xt.example', 'bob', 'hunter2');
  assert.equal(x.ok, true);
  const raw = JSON.stringify(await kv.get('sources/list'));
  for (const secret of ['alice', 's3cret', 'bob', 'hunter2']) assert.ok(!raw.includes(secret), `descriptor leaks ${secret}`);
  assert.match(raw, /redacted/);
  const list = await r.list();
  assert.deepEqual(await Promise.all(list.map(s => r.status(s))), ['waiting-network', 'waiting-network']);
  assert.equal(JSON.parse(await creds.get(list[1].credentialRef)).username, 'bob', 'secret is in the credential store');
  await r.setEnabled(list[0].id, false);
  assert.equal(await r.status((await r.list())[0]), 'disabled');
  await r.remove(list[1].id);
  assert.equal((await r.list()).length, 1);
  assert.equal(await creds.get(list[1].credentialRef), null, 'remove deletes the secret');
  const { r: open } = make(true); await open.addM3u('A', 'https://a.example/list.m3u');
  assert.equal(await open.status((await open.list())[0]), 'ready');
});

test('opaque playlist paths stay private without conflating distinct same-origin playlists', async () => {
  const { r, kv } = make();
  const one = 'https://a.example/private-one/file?ticket=opaque-one';
  assert.ok((await r.addM3u('A', one)).ok);
  assert.ok((await r.addM3u('B', 'https://a.example/private-two/file?ticket=opaque-two')).ok);
  assert.equal((await r.addM3u('C', one)).error, 'DUPLICATE');
  assert.doesNotMatch(JSON.stringify(await kv.get('sources/list')), /private-|opaque-|ticket/);
});

test('registry: input rules (https, no userinfo, server origin only, credential charset, duplicates, limit)', async () => {
  const { r } = make();
  assert.equal((await r.addM3u('', 'https://a.example/x.m3u')).error, 'NAME');
  assert.equal((await r.addM3u('A', 'http://a.example/x.m3u')).error, 'HTTPS_REQUIRED');
  assert.equal((await r.addM3u('A', 'https://u:p@a.example/x.m3u')).error, 'CREDENTIALS_IN_URL');
  assert.equal((await r.addM3u('A', 'not a url')).error, 'URL_INVALID');
  assert.equal((await r.addXtream('X', 'https://xt.example/player_api.php', 'u', 'p')).error, 'PATH_NOT_ALLOWED');
  assert.equal((await r.addXtream('X', 'http://xt.example', 'u', 'p')).error, 'HTTPS_REQUIRED');
  assert.equal((await r.addXtream('X', 'https://xt.example', 'u', 'p w')).error, 'CREDENTIAL_CHARSET');
  assert.equal((await r.addM3u('<b>A</b>', 'https://a.example/x.m3u')).source.name, 'bA/b');
  assert.equal((await r.addM3u('B', 'https://a.example/x.m3u')).error, 'DUPLICATE');
  for (let i = 0; i < 19; i++) await r.addM3u(`S${i}`, `https://a.example/${i}.m3u`);
  assert.equal((await r.addM3u('Z', 'https://a.example/z.m3u')).error, 'LIMIT');
});

test('Source Manager UI (dev): Settings → Manage sources, add M3U, error message, two-step remove, Back to Settings', async () => {
  const app = await boot(undefined, path.join(devStage, 'app.js'));
  await settle();
  app.get('frame-nav-settings').fire('click'); await settle();
  assert.equal(app.document.activeElement?.id, 'settings-sources');
  app.get('settings-sources').fire('click'); await settle();
  app.get('m3u-name').value = 'Home'; app.get('m3u-url').value = 'http://insecure.example/list.m3u';
  app.get('m3u-add').fire('click'); await settle();
  assert.equal(app.get('frame-status').textContent, 'Use a secure https address.');
  app.get('m3u-url').value = 'https://iptv.example/get.php?username=alice&password=s3cret';
  app.get('m3u-add').fire('click'); await settle();
  assert.equal(app.get('frame-status').textContent, 'Source saved.');
  const label = app.get('src-0-toggle').textContent;
  assert.match(label, /Home · M3U · /); assert.match(label, /Waiting for network approval/); assert.ok(!label.includes('s3cret'));
  app.get('src-0-remove').fire('click'); await settle();
  assert.equal(app.get('src-0-remove').textContent, 'Press again to remove');
  app.get('src-0-remove').fire('click'); await settle();
  assert.equal(app.get('frame-status').textContent, 'Source removed.');
  assert.equal(app.document.getElementById('src-0-toggle'), null);
});
