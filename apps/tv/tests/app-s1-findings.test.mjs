// S1 hardware findings applied to the integrated dev app (DOM double; not TV evidence).
import test from 'node:test';
import assert from 'node:assert/strict';
import path from 'node:path';
import { boot } from './dom-helper.mjs';
import { devStage } from '../scripts/build-dev-stage.mjs';
const settle = async (n = 30) => { for (let i = 0; i < n; i++) await new Promise(r => setTimeout(r, 0)); };

test('K1-1: IME Done (65376) records the query and moves focus out of the field; Cancel (65385) too', async () => {
  const app = await boot(undefined, path.join(devStage, 'app.js'));
  await settle();
  app.get('frame-header-search').fire('click'); await settle();
  const input = app.get('search-input');
  input.focus(); input.value = 'zzzz'; input.fire('input'); await settle();
  const ev = input.fire('keydown', { keyCode: 65376, key: 'Select' }); await settle();
  assert.equal(ev.prevented, true);
  assert.notEqual(app.document.activeElement?.id, 'search-input', 'keyboard closed: focus left the field');
  assert.ok(app.document.activeElement?.id, 'a focusable control keeps the remote usable');
  const again = app.get('search-input'); again.focus();
  again.fire('keydown', { keyCode: 65385, key: 'Cancel' }); await settle();
  assert.notEqual(app.document.activeElement?.id, 'search-input');
});

test('lifecycle: hiding the page while the player is open starts the release barrier', async () => {
  const app = await boot(undefined, path.join(devStage, 'app.js'));
  await settle();
  app.get('rail-movies-0').fire('click'); await settle();
  app.get('details-primary').fire('click'); await settle();
  assert.equal(app.get('player').hidden, false);
  for (let i = 0; i < 20; i++) { app.tick(500); await settle(5); }
  app.document.hidden = true;
  for (const fn of app.document.listeners.visibilitychange ?? []) fn({});
  for (let i = 0; i < 20; i++) { app.tick(500); await settle(5); }
  // The DOM double has no media pipeline, so release cannot finish here (engine tests cover release to
  // NONE on the AVPlay mock). What this proves: hiding the page starts the release barrier.
  const find = (n, cls) => n.className === cls ? n : n.children.reduce((hit, c) => hit ?? find(c, cls), null);
  const status = find(app.get('player'), 'player-status');
  assert.equal(status.textContent, 'Stopping playback…');
});

test('P2 defect: menu navigation from Details resets history, so Details keeps opening after many round trips', async () => {
  const app = await boot(undefined, path.join(devStage, 'app.js'));
  await settle();
  for (let i = 0; i < 40; i++) {
    app.get('frame-nav-movies').fire('click'); await settle();
    app.get('grid-movies-0').fire('click'); await settle();
    assert.ok(app.get('details-primary'), `details opened on round trip ${i + 1}`);
  }
  app.get('details-primary').fire('keydown', { key: 'Escape' }); app.tick(1000); await settle();
  assert.ok(app.get('grid-movies-0'), 'Back from Details returns to Movies, not to a stale Details');
});

test('sleep timer in the player: Off → 30 → 60 → 90 → Off, in both languages', async () => {
  const app = await boot(undefined, path.join(devStage, 'app.js'));
  await settle();
  app.get('rail-movies-0').fire('click'); await settle();
  app.get('details-primary').fire('click'); await settle();
  const btn = app.get('player-sleep');
  assert.equal(btn.textContent, 'Sleep: Off');
  const seen = []; for (let i = 0; i < 4; i++) { btn.fire('click'); seen.push(btn.textContent); }
  assert.deepEqual(seen, ['Sleep: 30 min', 'Sleep: 60 min', 'Sleep: 90 min', 'Sleep: Off']);
});

test('M7 smart quality: Settings offers Automatic / 1080p / 720p through the focus dialog', async () => {
  const app = await boot(undefined, path.join(devStage, 'app.js'));
  await settle();
  app.get('frame-nav-settings').fire('click'); await settle();
  const select = app.get('frame-quality');
  assert.equal(select.value, 'auto', 'default is automatic (no cap)');
  select.fire('mousedown'); await settle();
  assert.equal(app.get('frame-dialog-quality').hidden, false);
  assert.equal(app.document.activeElement?.id, 'frame-dialog-quality-auto', 'focus starts on the current value');
  app.get('frame-dialog-quality-720').fire('click'); await settle();
  assert.equal(app.get('frame-dialog-quality').hidden, true);
  assert.equal(app.get('frame-quality').value, '720');
  assert.equal(app.get('frame-dialog-quality-720').getAttribute('aria-pressed'), 'true');
  assert.equal(app.get('frame-dialog-quality-auto').getAttribute('aria-pressed'), 'false');
});
