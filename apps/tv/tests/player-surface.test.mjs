// M1 slowdown (TV 2026-12-09): showing the AVPlay <object> after display:none creates a new native plugin
// instance each time and the cost accumulates per playback. Regression: the surface is created once, sits in its
// own layer outside the overlay (never under a [hidden] ancestor), and survives open/close cycles unchanged.
import test from 'node:test';
import assert from 'node:assert/strict';
import path from 'node:path';
import fs from 'node:fs';
import { boot } from './dom-helper.mjs';
import { devStage } from '../scripts/build-dev-stage.mjs';
const settle = async (n = 30) => { for (let i = 0; i < n; i++) await new Promise(r => setTimeout(r, 0)); };
const hiddenAncestor = n => { for (let x = n; x; x = x.parent) if (x.hidden) return true; return false; };

test('player surface is created once, outside the overlay, and is never hidden across open/close cycles', async () => {
  const app = await boot(undefined, path.join(devStage, 'app.js'));
  await settle();
  const surfaces = () => app.document.body.querySelectorAll('video');
  assert.equal(surfaces().length, 1);
  const surface = surfaces()[0];
  assert.match(surface.className, /player-surface/);
  assert.match(surface.parent.className, /player-plane/);
  assert.equal(app.get('player').contains(surface), false, 'surface is not inside the overlay');
  assert.equal(hiddenAncestor(surface), false, 'rendered while the player is closed');
  for (let cycle = 0; cycle < 3; cycle++) {
    app.get('frame-nav-movies').fire('click'); await settle();
    let i = 0; while (app.get(`grid-movies-${i}`) && !(app.get(`grid-movies-${i}`).children[1]?.textContent ?? '').includes('LORI Test Clip')) i++;
    app.get(`grid-movies-${i}`).fire('click'); await settle();
    app.get('details-primary').fire('click'); await settle(2);
    assert.equal(app.get('player').hidden, false, 'overlay opens');
    assert.equal(hiddenAncestor(surface), false);
    app.get('player-close').fire('click'); await settle(60);
    assert.equal(app.get('player').hidden, true, 'overlay closes');
    assert.equal(hiddenAncestor(surface), false, 'still rendered after close');
    assert.equal(surfaces().length, 1); assert.equal(surfaces()[0], surface, 'same element, never recreated');
  }
});

test('the surface layer sits behind the app and never takes input', () => {
  const css = fs.readFileSync(new URL('../src/boot.css', import.meta.url), 'utf8');
  assert.match(css, /\.player-plane \{ position:fixed; inset:0; z-index:-1; pointer-events:none; \}/);
  assert.match(css, /html\[data-player='open'\],html\[data-player='open'\] body,\.app-frame\[data-player='open'\] \{ background:transparent; \}/);
});
