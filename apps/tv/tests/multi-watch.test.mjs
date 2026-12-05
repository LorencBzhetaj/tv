// Multi-Watch Quick Switch (owner decision 2026-12-05): pinned channel tiles with a logo badge and Now/Next,
// one active stream at a time, CH± limited to the pinned channels, clear active-channel marking.
// Host + DOM double. The two-stream limitation is a measured fact of the UE50M70HAUXXH only.
import test from 'node:test';
import assert from 'node:assert/strict';
import path from 'node:path';
import { loadTs } from './ts-load.mjs';
import { boot } from './dom-helper.mjs';
import { devStage } from '../scripts/build-dev-stage.mjs';
const qs = await loadTs('src/live/quick-switch.ts');
const ls = await loadTs('src/live/live-service.ts');
const fx = await loadTs('src/live/synthetic-fixture.ts');
const settle = async (n = 30) => { for (let i = 0; i < n; i++) await new Promise(r => setTimeout(r, 0)); };
const NOW = Date.parse('2026-12-03T10:10:00Z');

test('selection is bounded to four, de-duplicated and sanitised; toggling adds, removes and refuses when full', () => {
  assert.equal(qs.QUICK_SWITCH_MAX, 4);
  assert.deepEqual(qs.cleanSelection(['a', 'a', 'b', 7, '', 'x y', 'c', 'd', 'e']), ['a', 'b', 'c', 'd']);
  assert.deepEqual(qs.cleanSelection('a'), []);
  assert.deepEqual(qs.toggleQuick(['a'], 'b'), { list: ['a', 'b'], result: 'added' });
  assert.deepEqual(qs.toggleQuick(['a', 'b'], 'a'), { list: ['b'], result: 'removed' });
  assert.deepEqual(qs.toggleQuick(['a', 'b', 'c', 'd'], 'e'), { list: ['a', 'b', 'c', 'd'], result: 'full' });
  assert.equal(qs.monogram('LORI Test 3 (blocked origin)'), 'LT');
  assert.equal(qs.monogram('Arte'), 'AR');
});

test('tiles follow pinned order, drop channels that left the lineup, carry Now/Next and mark the active channel; ring needs two', () => {
  const f = fx.syntheticLive({ clipUrl: 'media/a.mp4', tracksUrl: 'media/b.mp4', nowMs: NOW });
  const svc = ls.createLiveService({ channels: f.channels, guide: f.guide, playable: u => !u.startsWith('https://unapproved'), origin: 'synthetic', nowMs: NOW });
  const tiles = qs.quickTiles(svc, ['lori-test-2', 'gone', 'lori-test-blocked', 'lori-test-2'], NOW, 'lori-test-2');
  assert.deepEqual(tiles.map(t => [t.id, t.active, t.playable]), [['lori-test-2', true, true], ['lori-test-blocked', false, false]]);
  assert.ok(tiles[0].now && tiles[0].next, 'Now and Next from the guide');
  assert.deepEqual(qs.quickRing(svc, ['lori-test-1', 'gone', 'lori-test-2']), ['lori-test-1', 'lori-test-2']);
  assert.equal(qs.quickRing(svc, ['lori-test-1', 'gone']), null, 'one pinned channel: CH± keeps the whole lineup');
});

test('store keeps the selection per profile and sanitises what it reads', async () => {
  const kv = await loadTs('src/storage/kv.ts'); const st = await loadTs('src/storage/stores.ts');
  const mem = new kv.MemoryStore(); const stores = st.createStores(mem);
  await stores.quickSwitch.put('p1', ['a', 'b', 'a', 'c', 'd', 'e']);
  assert.deepEqual(await stores.quickSwitch.get('p1'), ['a', 'b', 'c', 'd']);
  assert.deepEqual(await stores.quickSwitch.get('p2'), [], 'per-profile isolation');
  await mem.put('quick/p2', 'not-a-list');
  assert.deepEqual(await stores.quickSwitch.get('p2'), []);
  await assert.rejects(stores.quickSwitch.get('../x'), /INVALID_PROFILE/);
});

test('Live screen (dev): pin three channels, tiles show logo badge and Now/Next, one stream plays, active tile marked, CH± within the pins', async () => {
  const app = await boot(undefined, path.join(devStage, 'app.js'));
  await settle();
  app.get('frame-nav-live').fire('click'); await settle();
  const text = n => [n.textContent, ...n.children.map(text)].join(' ');
  assert.equal(app.get('mw-tile-0'), null, 'no tiles until channels are pinned');
  assert.match(app.get('frame-screen') ? text(app.get('frame-screen')) : text(app.document.body), /Pin up to 4 channels/);
  assert.equal(app.document.activeElement?.id, 'live-ch-0', 'focus still starts on the first channel');
  app.get('live-pin-0').fire('click'); await settle();
  assert.equal(app.get('frame-status').textContent, 'Added to Multi-Watch.');
  app.get('live-pin-1').fire('click'); await settle();
  app.get('live-pin-2').fire('click'); await settle();
  assert.match(text(app.get('live-pin-0')), /Remove from Multi-Watch/);
  const t0 = text(app.get('mw-tile-0')), t2 = text(app.get('mw-tile-2'));
  assert.match(t0, /LT/); assert.match(t0, /LORI Test 1/); assert.match(t0, /Now: /); assert.match(t0, /Next: /);
  assert.match(t2, /Not available/);
  assert.equal(app.get('player').hidden, true, 'tiles never play by themselves');
  app.get('mw-tile-2').fire('click'); await settle();
  assert.equal(app.get('player').hidden, true, 'a blocked pinned channel never opens');
  assert.equal(app.get('frame-status').textContent, 'This channel is not available.');
  app.get('mw-tile-1').fire('click'); await settle();
  assert.equal(app.get('player').hidden, false, 'one stream: the existing single-surface player');
  app.get('player-chup').fire('click'); await settle();
  assert.match(app.get('player').textContent + text(app.get('player')), /Channel 1 LORI Test 1/, 'CH+ from the second pin wraps to the first, skipping the blocked pin');
  app.get('player-close').fire('click'); await settle(60);
  await new Promise(r => setTimeout(r, 450)); await settle(60);
  app.get('frame-nav-live').fire('click'); await settle();
  assert.match(app.get('mw-tile-1').className + ' ' + app.get('mw-tile-0').className, /active/, 'the last played channel is marked');
  const active = [0, 1, 2].map(i => app.get(`mw-tile-${i}`)).filter(n => /\bactive\b/.test(n.className));
  assert.equal(active.length, 1, 'exactly one active tile');
  assert.match(text(active[0]), /Watching/);
});

test('the three-channel dev lineup fills three tiles; the four-pin cap is enforced by the toggle', async () => {
  const app = await boot(undefined, path.join(devStage, 'app.js'));
  await settle();
  app.get('frame-nav-live').fire('click'); await settle();
  // The synthetic lineup has three channels: fill the selection through the store-backed toggle, then check the cap via the pure function.
  for (const i of [0, 1, 2]) { app.get(`live-pin-${i}`).fire('click'); await settle(); }
  assert.ok(app.get('mw-tile-2'));
  assert.equal(qs.toggleQuick(['a', 'b', 'c', 'd'], 'z').result, 'full');
});
