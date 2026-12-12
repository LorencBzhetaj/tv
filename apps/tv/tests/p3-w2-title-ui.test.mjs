// Package 3, W2: "Not the same title" on Details (DOM double with the real screens; fixture library, not a real source).
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { build } from 'esbuild';
import { boot } from './dom-helper.mjs';

const root = path.resolve(import.meta.dirname, '..');
const out = path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'lori-links-app-')), 'app.js');
await build({ entryPoints: [path.join(root, 'tests', 'fixtures', 'links-app.ts')], outfile: out, bundle: true, format: 'iife', platform: 'browser', target: 'chrome130', logLevel: 'silent' });
const settle = async (n = 30) => { for (let i = 0; i < n; i++) await new Promise(r => setTimeout(r, 0)); };

test('W2 UI: one tile with two sources; "Not the same title" separates them and the choice is stored', async () => {
  const app = await boot(undefined, out); await settle();
  const { catalog, titleLinks } = app.window.__links;
  assert.equal(catalog.entries.length, 1, 'one tile before');
  app.get('frame-nav-movies').fire('click'); await settle();
  const card = app.document.body.querySelectorAll('button').find(b => /^grid-movie/.test(b.id) || /^card-/.test(b.id));
  assert.ok(card, 'movie card'); card.fire('click'); await settle();
  assert.match(app.get('details-sources').textContent, /\(2\)/, 'both sources listed');
  const split = app.get('details-split-0');
  assert.match(split.textContent, /Not the same title: Alpha \(2000\)/);
  split.fire('click'); await settle();
  assert.deepEqual([...catalog.entries.map(e => e.workKey)].sort(), ['m:p:src-x:9', 'm:tmdb:1'], 'two tiles after');
  assert.equal((await titleLinks.load()).splits.size, 1, 'stored');
  assert.equal(app.get('details-split-0'), null, 'button gone');
});
