// Package 3, W7: official-app handoff after every source failed (DOM double, strict AVPlay mock, stub app list).
// SIMULATED: opening real Samsung apps from LORI is checked on the TV.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { build } from 'esbuild';
import { boot } from './dom-helper.mjs';
import { loadTs } from './ts-load.mjs';

const root = path.resolve(import.meta.dirname, '..');
const out = path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'lori-handoff-app-')), 'app.js');
await build({ entryPoints: [path.join(root, 'tests', 'fixtures', 'handoff-app.ts')], outfile: out, bundle: true, format: 'iife', platform: 'browser', target: 'chrome130', logLevel: 'silent' });
const settle = async (n = 40) => { for (let i = 0; i < n; i++) await new Promise(r => setTimeout(r, 0)); };
const H = await loadTs('src/home/handoff.ts');

test('W7: when every source fails, "Watch on <app>" is offered; nothing opens by itself and focus stays on Close', async () => {
  const app = await boot(undefined, out); await settle();
  app.get('frame-nav-movies').fire('click'); await settle();
  app.document.body.querySelectorAll('button').find(b => /^grid-movies/.test(b.id)).fire('click'); await settle();
  app.get('details-primary').fire('click'); await settle(200);
  const { launched } = app.window.__handoff;
  const h = app.get('player-handoff');
  assert.equal(h.hidden, false); assert.equal(h.textContent, 'Watch on Netflix');
  assert.equal(app.document.activeElement?.id, 'player-close', 'Close keeps focus (AC-HND-3)');
  assert.equal(launched.length, 0, 'never automatic');
  h.fire('click'); await settle();
  assert.deepEqual([...launched], ['Netflix']);
});

test('W7: installed-app filter: provider names match installed apps; an unreadable list filters nothing', async () => {
  const port = apps => ({ list: async () => apps, launch: async () => ({ ok: true }), control: async () => ({ ok: true }) });
  const h = H.createHandoff(port([{ id: 'n.netflix', name: 'Netflix', show: true }]));
  assert.deepEqual([...await h.installedNames(['Netflix basic with Ads', 'Disney Plus'])], ['Netflix basic with Ads']);
  assert.equal(await H.createHandoff(port([])).installedNames(['Netflix']), null);
  assert.equal(await H.createHandoff(null).installedNames(['Netflix']), null);
});
