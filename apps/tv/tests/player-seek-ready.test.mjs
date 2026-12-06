// TV run 2026-12-06 (integrated-88fbf87): ±10 s did nothing in the first ~3 s because the controller refuses
// seeks while it verifies the stream. The buttons are now disabled until playback is verified; and an
// episode stopped in its first 10 s resumes as "Continue S1 E3" (no "· 00:00"). Host + DOM double.
import test from 'node:test';
import assert from 'node:assert/strict';
import path from 'node:path';
import { loadTs } from './ts-load.mjs';
import { boot } from './dom-helper.mjs';
import { devStage } from '../scripts/build-dev-stage.mjs';
const vm = await loadTs('src/ui/view-models.ts');
const settle = async (n = 30) => { for (let i = 0; i < n; i++) await new Promise(r => setTimeout(r, 0)); };

test('episode resume label omits the time when the resume point is the start', () => {
  const show = { workKey: 's:tmdb:1', kind: 'series', title: 'S', availability: 'playable', offers: [] };
  const episodes = [{ workKey: 'e:tmdb:1:1:3', seriesKey: 's:tmdb:1', season: 1, number: 3, eligible: true }];
  const at = ms => [{ workKey: 'e:tmdb:1:1:3', positionMs: ms, durationMs: 12000, state: 'started', updatedAt: '2026-12-06T00:00:00Z', lastSourceStableId: null }];
  assert.equal(vm.primaryAction(show, { locale: 'en', progress: at(3000), episodes }).label, 'Continue S1 E3');
  assert.equal(vm.primaryAction(show, { locale: 'sq', progress: at(3000), episodes }).label, 'Vazhdo S1 E3');
  const later = vm.primaryAction(show, { locale: 'en', progress: at(600000), episodes });
  assert.match(later.label, /^Continue S1 E3 · \d\d:\d\d$/);
});

test('player: ±10 s are disabled until playback is verified', async () => {
  const app = await boot(undefined, path.join(devStage, 'app.js'));
  await settle();
  app.get('frame-nav-movies').fire('click'); await settle();
  let i = 0; while (app.get(`grid-movies-${i}`) && !(app.get(`grid-movies-${i}`).children[1]?.textContent ?? '').includes('LORI Track Test')) i++;
  app.get(`grid-movies-${i}`).fire('click'); await settle();
  app.get('details-primary').fire('click');
  await settle(2);
  assert.equal(app.get('player').hidden, false);
  assert.equal(app.get('player-forward10').disabled, true, 'disabled while opening/verifying');
  assert.equal(app.get('player-back10').disabled, true);
  // The DOM double has no AVPlay, so playback never verifies here: the buttons stay disabled. The enable-after-verify
  // transition is checked on the TV (tools/tv-regression reg2 `seekReady`).
  await settle(60);
  assert.equal(app.get('player-forward10').disabled, true, 'still disabled: never verified in the double');
});
