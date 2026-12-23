// Daily-use fixes of the stabilization (2026-12-23): screensaver calls, next episode, original titles, hundreds of
// seasons, Favourites. The same flows in a real browser: integration-app.test.mjs.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { build } from 'esbuild';
import { boot } from './dom-helper.mjs';
import { loadTs } from './ts-load.mjs';
const root = path.resolve(import.meta.dirname, '..'), dir = fs.mkdtempSync(path.join(os.tmpdir(), 'lori-stab-ui-')), out = path.join(dir, 'app.js');
await build({ entryPoints: [path.join(root, 'tests', 'fixtures', 'browse-app.ts')], outfile: out, bundle: true, format: 'iife', platform: 'browser', target: 'chrome130', logLevel: 'silent' });
test.after(() => fs.rmSync(dir, { recursive: true, force: true }));
const settle = async (n = 30) => { for (let i = 0; i < n; i++) await new Promise(r => setTimeout(r, 0)); };
const buttons = app => app.document.body.querySelectorAll('button');

test('screensaver: only changes are sent, one after the other; a failed or missing call never breaks playback', async () => {
  const { createScreenSaverGuard, platformScreenSaver } = await loadTs('src/player/screen-saver.ts');
  const sent = []; let done = [], g = createScreenSaverGuard({ set: (on, ok, bad) => { sent.push(on); done.push({ ok, bad }); } });
  g.playing(true); g.playing(true); assert.deepEqual(sent, [false]); g.playing(false); assert.deepEqual(sent, [false], 'waits for the answer'); done.shift().ok(); assert.deepEqual(sent, [false, true]); done.shift().ok(); assert.equal(g.state().off, false);
  g.playing(true); done.shift().bad('NotSupportedError'); assert.equal(sent.length, 3, 'no retry loop'); assert.equal(g.state().failure, 'NotSupportedError'); g.playing(false); assert.equal(sent.at(-1), true, 'switched back on whatever happened');
  g = createScreenSaverGuard({ set() { throw new TypeError('x'); } }); g.playing(true); assert.equal(g.state().failure, 'TypeError');
  assert.equal(platformScreenSaver({}), null); const none = createScreenSaverGuard(null); none.playing(true); assert.equal(none.state().supported, false);
  const calls = []; platformScreenSaver({ webapis: { appcommon: { setScreenSaver: (v, ok) => { calls.push(v); ok(); } } } }).set(false, () => calls.push('ok'), () => {}); assert.deepEqual(calls, [0, 'ok']);
});

test('next episode: the following one, then the next season; never an unaired one, one without a way to play it, or one after a special', async () => {
  const { nextEpisodeFor } = await loadTs('src/app/next-episode.ts');
  const ep = (number, airDate = '2020-01-01') => ({ number, airDate, title: '', overview: '', runtimeMin: null });
  const seasons = [{ number: 0, episodeCount: 1, episodes: [ep(1)] }, { number: 1, episodeCount: 2, episodes: [ep(1), ep(2)] }, { number: 3, episodeCount: 3, airDate: '2021-01-01', episodes: [] }, { number: 4, episodeCount: 2, episodes: [ep(1), ep(2, '2099-01-01')] }];
  const next = (k, canFind = () => true) => nextEpisodeFor(k, { episodes: [], extras: x => (x === 's:tmdb:9' ? { seasons } : null) }, { canFind, today: '2026-12-23' })?.workKey ?? null;
  assert.equal(next('e:tmdb:9:1:1'), 'e:tmdb:9:1:2'); assert.equal(next('e:tmdb:9:1:2'), 'e:tmdb:9:3:1'); assert.equal(next('e:tmdb:9:3:2'), 'e:tmdb:9:3:3', 'a season that is not loaded counts by its length'); assert.equal(next('e:tmdb:9:3:3'), 'e:tmdb:9:4:1');
  assert.equal(next('e:tmdb:9:4:1'), null, 'not aired yet'); assert.equal(next('e:tmdb:9:0:1'), null); assert.equal(next('e:tmdb:9:1:1', () => false), null); assert.equal(next('m:tmdb:9'), null); assert.equal(next('e:tmdb:8:1:1'), null);
});

test('a title is found by its original name, and the packed catalog carries it', async () => {
  const { packPublication } = await import('../../../services/catalog-publisher/src/pack.mjs'), P = await loadTs('src/content/packaged-catalog.ts'), S = await loadTs('src/app/catalog-service.ts');
  const doc = { schema: 1, source: 'tmdb', generatedAt: '2026-12-01T00:00:00Z', attribution: 'x', rows: [], works: [
    { workKey: 'm:tmdb:637', kind: 'movie', title: 'Life Is Beautiful', originalTitle: 'La vita è bella', year: 1997, playable: false }, { workKey: 'm:tmdb:2', kind: 'movie', title: 'Same', originalTitle: 'Same', year: 1998, playable: false }] };
  const index = packPublication(doc).get('index.json'); assert.equal(JSON.parse(index).works[1].originalTitle, undefined, 'nothing stored twice');
  const r = P.parsePackagedIndex(index, Date.parse('2026-12-02')); assert.equal(r.ok, true, r.reason); const c = S.createCatalogService([r.index.part]);
  for (const q of ['La vita', 'bella vita', 'life is']) assert.equal(c.index.search(q).hits[0]?.entry.workKey, 'm:tmdb:637', q);
});

test('556 seasons: a bounded number of buttons, every season reachable, focus kept', async () => {
  const app = await boot(undefined, out, { window: { __seasons: 556 } }); await settle();
  app.get('frame-nav-series').fire('click'); await settle(); buttons(app).find(b => /^grid-series-/.test(b.id)).fire('click'); await settle();
  const shown = () => buttons(app).filter(b => /^season-\d+$/.test(b.id)).map(b => b.id), ranges = buttons(app).filter(b => /^seasons-\d+$/.test(b.id));
  assert.equal(ranges.length, 24); assert.equal(shown().length, 24); assert.ok(buttons(app).length < 110, `${buttons(app).length} buttons`); assert.equal(ranges[0].textContent, 'Seasons 1–24');
  app.get('seasons-528').fire('click'); await settle(); assert.equal(app.document.activeElement.id, 'seasons-528'); assert.deepEqual([shown()[0], shown().at(-1), shown().length], ['season-529', 'season-551', 24].map((x, i) => (i === 1 ? 'season-552' : x))); assert.match(app.get('season-529').className, /selected/);
  app.get('seasons-552').fire('click'); await settle(); assert.equal(shown().at(-1), 'season-0', 'specials last'); app.get('season-556').fire('click'); await settle(); assert.match(app.get('episode-1').children.map(c => c.textContent).join(), /Episode of 556/); assert.equal(app.document.activeElement.id, 'season-556');
});

test('Favourites: added on Details, listed on their own screen, removed with the focus on what is left', async () => {
  const app = await boot(undefined, out); await settle();
  assert.equal(app.get('frame-nav-favorites').disabled, false); app.get('frame-nav-favorites').fire('click'); await settle(); assert.ok(app.document.body.querySelectorAll('p').some(p => /no favourites yet/.test(p.textContent)));
  for (const t of ['Alpha', 'Beta']) { app.get('frame-nav-movies').fire('click'); await settle(); buttons(app).find(b => /^grid-movies-/.test(b.id) && b.querySelectorAll('span').some(x => x.textContent === t)).fire('click'); await settle(); app.get('details-favorite').fire('click'); await settle(); assert.match(app.get('details-favorite').textContent, /^Remove/); }
  app.get('frame-nav-favorites').fire('click'); await settle(); assert.ok(app.get('grid-favorites-1')); app.get('grid-favorites-1').focus(); app.get('grid-favorites-1').fire('click'); await settle();
  app.get('details-favorite').fire('click'); await settle(); app.get('details-favorite').fire('keydown', { key: 'Escape' }); await settle(); assert.equal(app.get('grid-favorites-1'), null); assert.equal(app.document.activeElement.id, 'grid-favorites-0');
});
