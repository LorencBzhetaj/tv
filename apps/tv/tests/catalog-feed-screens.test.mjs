// Screen hooks for the dynamic catalog feed (DOM double; TV checks are separate). Catalog updates must
// never recreate the Search field (IME target), never swap results under a focused card, never rebuild
// a screen the user is on, and Details/Seasons load before their single render.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { build } from 'esbuild';
import { boot } from './dom-helper.mjs';

const root = path.resolve(import.meta.dirname, '..');
const out = path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'lori-feed-app-')), 'app.js');
await build({ entryPoints: [path.join(root, 'tests', 'fixtures', 'feed-app.ts')], outfile: out, bundle: true, format: 'iife', platform: 'browser', target: 'chrome130', logLevel: 'silent' });
const settle = async (n = 30) => { for (let i = 0; i < n; i++) await new Promise(r => setTimeout(r, 0)); };
const wait = ms => new Promise(r => setTimeout(r, ms));
const titles = (app, id = 'search-results') => (app.get(id)?.querySelectorAll('span') ?? []).filter(s => s.className === 'card-title').map(s => s.textContent);
const type = (input, text) => { input.value = text; input.fire('input'); };

async function start() { const app = await boot(undefined, out); await settle(); return { app, feed: app.window.__feed }; }
async function openSearch() {
  const s = await start();
  s.app.get('frame-header-search').fire('click'); await settle();
  const input = s.app.get('search-input'); input.focus();
  return { ...s, input };
}

test('search: remote results swap only the results area; the field stays mounted and focused', async () => {
  const { app, feed, input } = await openSearch();
  const results = app.get('search-results');
  let blurred = 0; input.addEventListener('focusout', () => { blurred++; });
  type(input, 'nebula'); await wait(220); await settle();
  assert.deepEqual([...feed.searches], ['nebula'], 'remote search after the local debounce');
  assert.deepEqual(titles(app), [], 'not local');
  feed.flush(); await settle();
  assert.deepEqual(titles(app), ['Nebula Remote']);
  assert.equal(app.get('search-input'), input, 'field never recreated'); assert.equal(app.get('search-results'), results);
  assert.equal(app.document.activeElement, input); assert.equal(blurred, 0);
  assert.equal(input.value, 'nebula');
});

test('search: an answer for a superseded query never replaces the newer results', async () => {
  const { app, feed, input } = await openSearch();
  type(input, 'orbit'); await wait(220); await settle();
  type(input, 'comet'); await wait(220); await settle();
  assert.deepEqual([...feed.searches], ['orbit', 'comet']);
  feed.flush(true); await settle(); // newest answer first, then the stale one
  assert.deepEqual(titles(app), ['Comet Remote']);
  assert.equal(app.document.activeElement, input);
});

test('search: an answer arriving while a result card has focus waits; it applies when focus returns to the field', async () => {
  const { app, feed, input } = await openSearch();
  type(input, 'gamma'); await wait(220); await settle();
  assert.deepEqual([...feed.searches], ['gamma']);
  input.fire('keydown', { keyCode: 65376, key: 'Select' }); await settle();
  const focused = app.document.activeElement;
  assert.match(focused?.id ?? '', /^(result-|suggest-)/, 'Done moved focus to the results');
  const before = titles(app);
  feed.flush(); await settle();
  assert.equal(app.document.activeElement, focused, 'focus not pulled away');
  assert.equal(app.get(focused.id), focused, 'focused card not removed');
  assert.deepEqual(titles(app), before, 'swap deferred while a card has focus');
  app.get('search-input').focus(); await settle();
  assert.equal(app.get('search-input'), input, 'same field');
  assert.ok(titles(app).includes('Gamma Remote Special'), titles(app).join('|'));
});

test('details and seasons: dynamic metadata loads before the single render; episodes load on demand', async () => {
  const { app, feed } = await start();
  app.get('frame-nav-series').fire('click'); await settle();
  const card = app.document.body.querySelectorAll('button').find(b => /^(grid-series|disc-)/.test(b.id));
  card.fire('click'); await settle();
  assert.deepEqual([...feed.details], ['s:tmdb:3']);
  const text = () => app.document.body.querySelectorAll('p').map(p => p.textContent).join('|');
  assert.match(text(), /Remote Director/, 'director from the feed on first render');
  app.get('season-2').fire('click'); await settle();
  assert.deepEqual([...feed.seasons], ['s:tmdb:3#2'], 'empty season fetched once on demand');
  assert.ok(app.get('episode-2'), 'remote episodes rendered');
  assert.equal(app.document.activeElement?.id, 'season-2', 'focus stays on the chosen season');
  app.get('season-1').fire('click'); await settle();
  assert.deepEqual([...feed.seasons], ['s:tmdb:3#2'], 'season with episodes is not refetched');
});

test('rows: a catalog update never rebuilds the screen under focus; it shows on the next visit', async () => {
  const { app, feed } = await start();
  app.get('frame-nav-movies').fire('click'); await settle();
  const first = app.document.body.querySelectorAll('button').find(b => /^disc-trending-movies-/.test(b.id));
  first.focus(); await settle();
  assert.equal(feed.rows(), true);
  await settle();
  assert.equal(app.get(first.id), first, 'same element, not rebuilt'); assert.equal(app.document.activeElement, first);
  assert.equal(app.get('disc-popular-movies-0'), null, 'new rail deferred');
  app.get('frame-nav-home').fire('click'); await settle();
  app.get('frame-nav-movies').fire('click'); await settle();
  assert.ok(app.get('disc-popular-movies-0'), 'new rail on the next visit');
});

test('where to watch: Details lists region offers with attribution; Movies gets a streaming-service rail (subscription only)', async () => {
  const { app } = await start();
  app.get('frame-nav-movies').fire('click'); await settle();
  const ids = app.document.body.querySelectorAll('button').map(b => b.id ?? '');
  assert.ok(ids.some(i => i.startsWith('svc-movies-0')), 'Netflix rail (two titles on a flatrate offer)');
  assert.ok(!ids.some(i => i.startsWith('svc-movies-1')), 'buy-only Apple TV is not a service category');
  const card = app.document.body.querySelectorAll('button').find(b => (b.id ?? '').startsWith('svc-movies-0'));
  card.fire('click'); await settle();
  const chips = app.document.body.querySelectorAll('button').filter(b => (b.id ?? '').startsWith('wtw-'));
  assert.equal(chips.length, 2);
  const text = app.document.body.querySelectorAll('span,p,h2').map(x => x.textContent).join('|');
  assert.match(chips.map(b => b.textContent).join('|'), /Netflix · Subscription\|Apple TV · Buy/); assert.match(text, /\(GB\)/);
  assert.match(text, /JustWatch/, 'attribution shown');
});
