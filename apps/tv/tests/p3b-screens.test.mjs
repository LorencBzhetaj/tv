// Package 3B / B3 screens (DOM double; TV checks are separate): filters and "What tonight?", availability
// badges, upcoming dates, collections, specials, new-episode label, "Look for a source" for films and
// episodes (never labelled Play), subtitle priority in Settings, search scope note.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { build } from 'esbuild';
import { boot } from './dom-helper.mjs';

const root = path.resolve(import.meta.dirname, '..');
const out = path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'lori-browse-app-')), 'app.js');
await build({ entryPoints: [path.join(root, 'tests', 'fixtures', 'browse-app.ts')], outfile: out, bundle: true, format: 'iife', platform: 'browser', target: 'chrome130', logLevel: 'silent' });
const settle = async (n = 30) => { for (let i = 0; i < n; i++) await new Promise(r => setTimeout(r, 0)); };
async function start() { const app = await boot(undefined, out); await settle(); return { app, ctl: app.window.__browse }; }
const buttons = app => app.document.body.querySelectorAll('button');
const gridTitles = (app, screen = 'movies') => buttons(app).filter(b => (b.id ?? '').startsWith(`grid-${screen}-`)).map(b => b.querySelectorAll('span').find(s => s.className === 'card-title').textContent);
const text = app => app.document.body.querySelectorAll('p,span,h2,h3').map(x => x.textContent).join('|');

test('movies: filter chips filter the grid; focus starts on the first card; clear restores', async () => {
  const { app } = await start();
  app.get('frame-nav-movies').fire('click'); await settle();
  assert.ok(app.get('flt-playable') && app.get('flt-genre') && app.get('flt-decade') && app.get('flt-tonight'));
  assert.ok(!/^flt-/.test(app.document.activeElement?.id ?? ''), 'initial focus is content, not the filter row');
  assert.deepEqual(gridTitles(app), ['Delta Mine', 'Alpha', 'Beta', 'Coming Soon Film']);
  app.get('flt-playable').fire('click'); await settle();
  assert.deepEqual(gridTitles(app), ['Delta Mine'], 'only a title with a verified source');
  assert.equal(app.document.activeElement?.id, 'flt-playable');
  app.get('flt-clear').fire('click'); await settle();
  app.get('flt-genre').fire('click'); await settle();
  assert.match(app.get('flt-genre').textContent, /Genre: Drama/);
  assert.deepEqual(gridTitles(app), ['Delta Mine', 'Alpha', 'Coming Soon Film']);
  app.get('flt-decade').fire('click'); app.get('flt-decade'); await settle();
  assert.match(app.get('flt-decade').textContent, /2020s/);
  assert.deepEqual(gridTitles(app), ['Coming Soon Film']);
});

test('movies: badges and rows — "Your source", coming date, named rows, localized standard rows; nothing unplayable gets Play', async () => {
  const { app } = await start();
  app.get('frame-nav-movies').fire('click'); await settle();
  const t = text(app);
  assert.match(t, /Your source/); assert.match(t, /Coming 2099-01-01/);
  assert.match(t, /Coming soon\|/, 'upcoming row title'); assert.match(t, /Alpha Saga/); assert.match(t, /Drama/);
  app.get('flt-tonight').fire('click'); await settle();
  assert.ok(app.get('details-primary'), 'What tonight opens a playable title');
  assert.match(app.get('details-primary').textContent, /Play|Continue/);
});

test('details: a film without a source offers "Look for a source" (not Play); none found says so; collection rail shown', async () => {
  const { app, ctl } = await start();
  app.get('frame-nav-movies').fire('click'); await settle();
  buttons(app).find(b => /^grid-movies-/.test(b.id) && b.querySelectorAll('span').some(x => x.textContent === 'Alpha')).fire('click'); await settle();
  assert.equal(app.get('details-primary'), null, 'no Play for metadata');
  const find = app.get('details-find');
  assert.equal(find.textContent, 'Look for a source');
  find.fire('click'); await settle();
  assert.deepEqual([...ctl.asked], ['m:tmdb:1']);
  assert.match(text(app), /No playable source was found/);
  assert.match(text(app), /Part of Alpha Saga/);
  assert.ok(app.get('coll-0'), 'collection mate card');
});

test('series: specials listed last, new-episode label, episode OK looks for that exact episode', async () => {
  const { app, ctl } = await start();
  app.get('frame-nav-series').fire('click'); await settle();
  buttons(app).find(b => /^grid-series-/.test(b.id)).fire('click'); await settle();
  const chips = buttons(app).filter(b => /^season-/.test(b.id)).map(b => b.textContent);
  assert.deepEqual(chips, ['Season 1', 'Specials']);
  assert.match(text(app), /New episode: S1 E2/);
  app.get('episode-2').fire('click'); await settle();
  assert.deepEqual([...ctl.asked], ['e:tmdb:9:1:2']);
  app.get('season-0').fire('click'); await settle();
  app.get('episode-1').fire('click'); await settle();
  assert.deepEqual([...ctl.asked], ['e:tmdb:9:1:2', 'e:tmdb:9:0:1'], 'specials are season 0');
});

test('settings: subtitle language priority cycles through presets; search says it covers this TV only without the service', async () => {
  const { app, ctl } = await start();
  app.get('frame-nav-settings').fire('click'); await settle();
  assert.match(app.get('settings-subtitles').textContent, /Shqip → English → Italiano/);
  app.get('settings-subtitles').fire('click'); await settle();
  assert.deepEqual([...ctl.subtitles], ['en', 'sq', 'it']);
  assert.match(app.get('settings-subtitles').textContent, /English → Shqip → Italiano/);
  app.get('frame-header-search').fire('click'); await settle();
  assert.match(text(app), /Searching the titles on this TV/);
});

test('B4 regression: a screen the size of the real publication (26 rows of 20, 500 titles) stays usable with the remote', async () => {
  const app = await boot(undefined, out, { window: { __large: true } }); await settle();
  app.get('frame-nav-movies').fire('click'); await settle(60);
  const at = () => app.document.activeElement?.id ?? '';
  assert.equal(at(), 'disc-genre-movies-1-0', 'focus enters the content, not the Menu button');
  const key = (k, code) => { app.document.activeElement.fire('keydown', { key: k, keyCode: code }); app.document.activeElement.fire('keyup', { key: k, keyCode: code }); app.tick(400); };
  const rails = () => app.document.body.querySelectorAll('section').filter(x => x.className === 'rail').length;
  assert.ok(rails() <= 6, `only the first rows are built (${rails()})`);
  assert.equal(gridTitles(app).length, 0, 'the grid is built when the focus comes near');
  key('ArrowDown', 40); assert.equal(at(), 'disc-genre-movies-2-0');
  key('ArrowRight', 39); assert.equal(at(), 'disc-genre-movies-2-1');
  // Fast presses: every press moves, rows are built ahead, and no row is skipped.
  for (let r = 3; r <= 26; r++) { key('ArrowDown', 40); assert.equal(at(), `disc-genre-movies-${r}-1`); }
  key('ArrowDown', 40); assert.equal(at(), 'grid-movies-1');
  for (let r = 1; r < 10; r++) { key('ArrowDown', 40); assert.equal(at(), `grid-movies-${r * 6 + 1}`); }
  key('ArrowDown', 40); assert.equal(at(), 'grid-more-movies'); await settle(60);
  assert.equal(gridTitles(app).length, 60, 'the grid is paged');
  key('ArrowUp', 38); assert.match(at(), /^grid-movies-5[4-9]$/, 'and back up'); key('ArrowDown', 40);
  const press = async () => { app.get('grid-more-movies').fire('click'); await settle(60); };
  await press(); assert.equal(at(), 'grid-movies-60', 'focus continues at the first new title');
  const toEnd = async () => { for (let n = 0; n < 80 && !app.get('grid-more-movies') && /^grid-movies-/.test(at()); n++) { const was = at(); key('ArrowDown', 40); await settle(3); if (at() === was) break; } };
  await toEnd(); assert.equal(gridTitles(app).length, 120);
  for (let n = 0; n < 8 && app.get('grid-more-movies'); n++) { await press(); await toEnd(); }
  assert.equal(gridTitles(app).length, 360, 'bounded'); assert.match(text(app), /360 of 50\d titles shown/);
  assert.ok(/^grid-movies-/.test(at()), 'still navigable at the largest page');
  // Coming back from Details: everything up to the card is built again and the card has the focus.
  const last = at(); app.get(last).fire('click'); await settle(60);
  assert.ok(app.get('details-watchlist')); app.document.activeElement.fire('keydown', { key: 'Escape' }); app.tick(1000); await settle(60);
  assert.equal(at(), last);
});

test('B5: a season of hundreds of episodes is shown in ranges; every episode is reachable', async () => {
  const app = await boot(undefined, out, { window: { __large: true } }); await settle();
  app.get('frame-nav-series').fire('click'); await settle(60);
  buttons(app).find(b => /^grid-series-/.test(b.id) && b.querySelectorAll('span').some(x => x.textContent === 'Long Show')).fire('click'); await settle(60);
  const rows = () => buttons(app).filter(x => /^episode-/.test(x.id ?? '')).map(x => x.id);
  assert.equal(rows().length, 50); assert.equal(rows()[0], 'episode-1');
  const ranges = buttons(app).filter(b => /^episodes-/.test(b.id)).map(b => b.textContent);
  assert.equal(ranges.length, 25); assert.equal(ranges[0], '1–50'); assert.equal(ranges.at(-1), '1201–1234');
  app.get('episodes-1200').fire('click'); await settle(60);
  assert.deepEqual([rows()[0], rows().at(-1), rows().length], ['episode-1201', 'episode-1234', 34]);
  assert.equal(app.document.activeElement.id, 'episodes-1200', 'focus stays on the range');
});

async function startWith(window) { const app = await boot(undefined, out, { window }); await settle(); return { app, ctl: app.window.__browse }; }
const spans = b => b.querySelectorAll('span').map(x => x.textContent).join(' ');
const openShow = async app => { app.get('frame-nav-series').fire('click'); await settle(); buttons(app).find(b => /^grid-series-/.test(b.id)).fire('click'); await settle(60); };

test('B5: the open season loads with Details; a failed load says so and Try again loads it', async () => {
  const { app, ctl } = await startWith({ __feed: true });
  await openShow(app);
  assert.deepEqual([...ctl.seasons], ['s:tmdb:9/1'], 'asked without pressing the season');
  assert.match(app.document.body.querySelectorAll('li').map(x => x.textContent).join('|'), /could not be loaded/);
  ctl.loads = true;
  app.get('season-retry').fire('click'); await settle(60);
  assert.ok(app.get('episode-1')); assert.equal(app.get('season-retry'), null);
  assert.equal(app.document.activeElement?.id, 'season-1');
});

test('B5: Details opens on the season last watched and marks the episode; Home keeps the card of a title found on demand', async () => {
  const { app } = await startWith({ __progress: [{ workKey: 'e:tmdb:9:0:1', positionMs: 600000, durationMs: 2400000, state: 'started', updatedAt: new Date().toISOString() },
    { workKey: 'm:tmdb:1', positionMs: 1200000, durationMs: 6000000, state: 'started', updatedAt: new Date().toISOString() }] });
  app.get('frame-nav-home').fire('click'); await settle(60);
  const cards = buttons(app).filter(b => /^rail-continue-/.test(b.id)).map(spans);
  assert.equal(cards.length, 2, 'the film and the series'); assert.ok(cards.every(c => /Look for a source/.test(c)), 'never shown as ready to play: ' + cards);
  await openShow(app);
  assert.match(app.get('season-0').className, /selected/);
  assert.match(spans(app.get('episode-1')), /9:50/);
});

test('B5 restart with existing progress restores special, focus and resume from storage', async () => {
  const first = await startWith({ __progress: [{ workKey: 'e:tmdb:9:0:1', positionMs: 600000, durationMs: 2400000,
    state: 'started', updatedAt: new Date().toISOString() }] });
  const { app } = await startWith({ __restartStore: first.ctl.kv });
  await openShow(app);
  assert.match(app.get('season-0').className, /selected/);
  assert.equal(app.document.activeElement.id, 'episode-1');
  assert.match(spans(app.get('episode-1')), /9:50/);
});

test('B5: search tells "service did not answer" from "nothing found", and offers further pages', async () => {
  const { app, ctl } = await startWith({ __feed: true });
  ctl.reachable = false;
  app.get('frame-header-search').fire('click'); await settle();
  const type = async q => { const i = app.get('search-input'); i.value = q; i.fire('input'); await new Promise(r => setTimeout(r, 400)); await settle(); };
  await type('zzz');
  assert.match(app.get('search-remote').textContent, /did not answer/);
  ctl.reachable = true; ctl.more = true;
  await type('alpha');
  assert.equal(app.get('search-remote').textContent, '');
  app.get('search-more').fire('click'); await settle(60);
  assert.equal(app.get('search-more'), null);
  await type('casa');
  const hits = buttons(app).filter(b => /^result-/.test(b.id));
  assert.equal(hits.length, 1, 'a title the service found under another name is shown'); assert.match(spans(hits[0]), /Show/);
});
