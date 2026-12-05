// M4 Live TV integration: live service, synthetic fixture, Live/Guide screens and nav gating
// (DOM double for the screens; zapping/health logic is covered in m4-m7-modules on fake clocks).
import test from 'node:test';
import assert from 'node:assert/strict';
import path from 'node:path';
import { loadTs } from './ts-load.mjs';
import { boot } from './dom-helper.mjs';
import { devStage } from '../scripts/build-dev-stage.mjs';
const ls = await loadTs('src/live/live-service.ts');
const fx = await loadTs('src/live/synthetic-fixture.ts');
const settle = async (n = 30) => { for (let i = 0; i < n; i++) await new Promise(r => setTimeout(r, 0)); };
const NOW = Date.parse('2026-12-03T10:10:00Z');

test('live service: numbering, duplicate ids dropped, gate decides playability, now/next and schedule', () => {
  const f = fx.syntheticLive({ clipUrl: 'media/a.mp4', tracksUrl: 'media/b.mp4', nowMs: NOW });
  assert.ok(f.guide, 'synthetic XMLTV passes the real parser');
  assert.equal(f.guide.quarantined.length, 0);
  const svc = ls.createLiveService({ channels: [...f.channels, f.channels[0]], guide: f.guide, playable: u => !u.startsWith('https://unapproved'), origin: 'synthetic', nowMs: NOW });
  assert.deepEqual(svc.channels().map(c => [c.number, c.id, c.playable]), [[1, 'lori-test-1', true], [2, 'lori-test-2', true], [3, 'lori-test-blocked', false]]);
  const nn = svc.nowNext('lori-test-1', NOW);
  assert.equal(nn.now.title, 'Test Clip Loop'); assert.equal(nn.next.title, 'Night Test Pattern');
  assert.ok(nn.now.startMs <= NOW && NOW < nn.now.stopMs);
  const sched = svc.schedule('lori-test-2', NOW, NOW + 3 * 3600000, 6);
  assert.equal(sched.length, 6); assert.equal(sched[0].title, 'Audio Track Check');
  assert.deepEqual(svc.nowNext('nope', NOW), { now: null, next: null });
});

test('Live screen (dev): channels with Now/Next, blocked origin shown as Not available and never opened', async () => {
  const app = await boot(undefined, path.join(devStage, 'app.js'));
  await settle();
  assert.equal(app.get('frame-nav-live').disabled, false, 'live nav enabled with a live source');
  app.get('frame-nav-live').fire('click'); await settle();
  const text = n => [n.textContent, ...n.children.map(text)].join(' ');
  assert.match(text(app.get('live-ch-0')), /LORI Test 1/);
  assert.match(text(app.get('live-ch-0')), /Now: /);
  assert.match(text(app.get('live-ch-2')), /Not available/);
  assert.equal(app.document.activeElement?.id, 'live-ch-0', 'focus starts on the first channel; focusing never plays');
  assert.equal(app.get('player').hidden, true);
  app.get('live-ch-2').fire('click'); await settle();
  assert.equal(app.get('player').hidden, true, 'blocked channel does not open the player');
  assert.equal(app.get('frame-status').textContent, 'This channel is not available.');
  app.get('live-ch-0').fire('click'); await settle();
  assert.equal(app.get('player').hidden, false, 'OK on a playable channel opens the live player');
  assert.equal(app.get('player-chup').hidden, false); assert.equal(app.get('player-back10').hidden, true, 'no seek buttons on live');
});

test('Guide screen (dev): channel rows with the airing programme first; future programme says when it starts', async () => {
  const app = await boot(undefined, path.join(devStage, 'app.js'));
  await settle();
  app.get('frame-nav-guide').fire('click'); await settle();
  assert.match(app.get('guide-0-0').className, /airing/);
  assert.doesNotMatch(app.get('guide-0-1').className, /airing/);
  app.get('guide-0-1').fire('click'); await settle();
  assert.match(app.get('frame-status').textContent, /^Starts at \d\d:\d\d: /);
  assert.equal(app.get('player').hidden, true);
});

test('production identity has no live source: Live and Guide stay disabled', async () => {
  const app = await boot();
  await settle();
  assert.equal(app.get('frame-nav-live').disabled, true);
  assert.equal(app.get('frame-nav-guide').disabled, true);
});
