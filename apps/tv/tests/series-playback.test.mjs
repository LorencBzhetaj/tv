// Series from publications (roadmap 12b): the TV reads series and their episodes from a verified bundle;
// an episode is playable only with a verified, approved-origin, unrevoked stream; metadata-only episodes
// stay unplayable. Details lists episodes (OK plays), Continue Watching shows the series card and the
// primary action resumes or moves to the next episode. Host + DOM double (packaged test series).
import test from 'node:test';
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import path from 'node:path';
import { loadTs } from './ts-load.mjs';
import { boot } from './dom-helper.mjs';
import { devStage } from '../scripts/build-dev-stage.mjs';
const svc = await loadTs('src/app/catalog-service.ts');
const vm = await loadTs('src/ui/view-models.ts');
const { sha256Text } = await loadTs('src/util/sha256.ts');
const { buildStaticAddon } = await loadTs('src/publisher/static-addon.ts');
const nodeSha = t => crypto.createHash('sha256').update(t, 'utf8').digest('hex');
const settle = async (n = 30) => { for (let i = 0; i < n; i++) await new Promise(r => setTimeout(r, 0)); };

const rights = { status: 'approved', evidenceRef: 'review:test-1', license: 'CC-BY 4.0 (test)' };
const seed = { addonId: 'lori-series-test', name: 'LORI Series Test', version: '0.1.0', description: 'test', mediaOrigins: ['https://media.example'], items: [
  { providerRecordId: 'open-show', tmdb: 4242, imdb: 'tt0123456', type: 'series', title: 'Open Show', year: 2020, description: 'An openly licensed series.', genres: ['Drama'], poster: null, rights,
    episodes: [
      { season: 1, episode: 1, title: 'Pilot', sources: [{ url: 'https://media.example/s1e1.mp4', quality: '720p' }] },
      { season: 1, episode: 2, title: 'Second', sources: [{ url: 'https://media.example/s1e2.mp4', quality: '720p' }] },
      { season: 1, episode: 3, title: 'Elsewhere', sources: [{ url: 'https://other.example/s1e3.mp4', quality: '720p' }] },
      { season: 2, episode: 1, title: 'No source', sources: [] } ] },
  { providerRecordId: 'pending-show', tmdb: null, imdb: null, type: 'series', title: 'Pending Show', year: 2021, description: 'Rights pending.', genres: [], poster: null,
    rights: { status: 'pending-review', evidenceRef: null, license: 'unreviewed' },
    episodes: [{ season: 1, episode: 1, title: 'One', sources: [{ url: 'https://media.example/p1.mp4', quality: '720p' }] }] } ] };
const publish = (s = seed) => { const r = buildStaticAddon(s, { policySequence: 1, generatedAt: '2026-12-05T00:00:00Z', userAddonsAllowed: false, includePending: false, sha256: nodeSha,
  sign: p => ({ scheme: 'test-only', keyId: 'test:unsigned-stub', value: 'TEST-NOT-A-SIGNATURE:' + nodeSha(p) }) }); return { files: Object.fromEntries(r.files), report: r.report }; };
const trust = { allowTestSignature: true, approvedMediaOrigins: new Set(['https://media.example']), sha256: sha256Text };

test('publisher accepts a series with an IMDB id (the id check had lost its \\d)', () => {
  const { report } = publish();
  assert.ok(!report.rejected.some(r => r.reason === 'IMDB_ID'), JSON.stringify(report.rejected));
  assert.ok(report.published.includes('tt0123456:1:1'));
});

test('bundled series: episodes keyed by TMDB, playable only with verified approved-origin streams; pending rights stay metadata only', async () => {
  const r = await svc.loadBundledCatalog({ files: publish().files }, trust);
  assert.ok(r.ok, r.reason);
  const show = r.part.entries.find(e => e.title === 'Open Show');
  assert.equal(show.workKey, 's:tmdb:4242'); assert.equal(show.kind, 'series'); assert.equal(show.availability, 'playable'); assert.equal(show.sourceCount, 2);
  const eps = r.part.episodes.filter(e => e.seriesKey === 's:tmdb:4242').map(e => [e.workKey, e.eligible, e.title]);
  assert.deepEqual(eps, [['e:tmdb:4242:1:1', true, 'Pilot'], ['e:tmdb:4242:1:2', true, 'Second'], ['e:tmdb:4242:1:3', false, 'Elsewhere'], ['e:tmdb:4242:2:1', false, 'No source']]);
  assert.equal(r.part.candidates.get('e:tmdb:4242:1:1')[0].url, 'https://media.example/s1e1.mp4');
  assert.equal(r.part.candidates.has('e:tmdb:4242:1:3'), false, 'unapproved origin dropped');
  const pending = r.part.entries.find(e => e.title === 'Pending Show');
  assert.equal(pending.availability, 'unavailable', 'rights pending: metadata never playable');
  assert.ok(r.part.episodes.filter(e => e.seriesKey === pending.workKey).every(e => !e.eligible));
  assert.match(pending.workKey, /^s:p:lori-series-test:/);
});

test('revoked episode source is dropped; the catalog service lists episodes in order and feeds the series primary action', async () => {
  const pub = publish();
  const control = JSON.parse(pub.files['control.json']); const payload = JSON.parse(control.payload);
  const first = await svc.loadBundledCatalog({ files: pub.files }, trust);
  const revokedId = first.part.candidates.get('e:tmdb:4242:1:1')[0].stableSourceId;
  const r = await svc.loadBundledCatalog({ files: pub.files }, { ...trust, revoked: new Set([revokedId]) });
  assert.equal(r.part.candidates.has('e:tmdb:4242:1:1'), false); assert.ok(r.part.report.some(x => /REVOKED/.test(x)));
  const cat = svc.createCatalogService([first.part]);
  assert.deepEqual(cat.episodesOf('s:tmdb:4242').map(e => `${e.season}:${e.number}`), ['1:1', '1:2', '1:3', '2:1']);
  const show = cat.get('s:tmdb:4242');
  const p0 = vm.primaryAction(show, { locale: 'en', progress: [], episodes: cat.episodes });
  assert.equal(p0.workKey, 'e:tmdb:4242:1:1'); assert.equal(p0.label, 'Play S1 E1');
  const done = [{ workKey: 'e:tmdb:4242:1:1', positionMs: 1000, durationMs: 1000, state: 'completed', updatedAt: '2026-12-05T10:00:00Z', lastSourceStableId: null }];
  assert.equal(vm.primaryAction(show, { locale: 'en', progress: done, episodes: cat.episodes }).label, 'Play S1 E2', 'next episode after a completed one');
  assert.ok(payload.files, 'control lists files');
});

test('Continue Watching shows an in-progress episode as its series card, once', () => {
  const show = { workKey: 's:tmdb:4242', kind: 'series', title: 'Open Show', availability: 'playable', posterUrl: null };
  const episodes = [{ workKey: 'e:tmdb:4242:1:1', seriesKey: 's:tmdb:4242', season: 1, number: 1, eligible: true }, { workKey: 'e:tmdb:4242:1:2', seriesKey: 's:tmdb:4242', season: 1, number: 2, eligible: true }];
  const progress = [{ workKey: 'e:tmdb:4242:1:1', positionMs: 300000, durationMs: 1200000, state: 'started', updatedAt: '2026-12-05T10:00:00Z', lastSourceStableId: null },
    { workKey: 'e:tmdb:4242:1:2', positionMs: 100000, durationMs: 1200000, state: 'started', updatedAt: '2026-12-05T11:00:00Z', lastSourceStableId: null }];
  const cw = progress.map(p => ({ workKey: p.workKey, kind: 'resume', positionMs: p.positionMs, updatedAt: p.updatedAt }));
  const m = vm.homeModel([show], { continueWatching: cw, progress, watchlist: [], episodes });
  const cont = m.rails.find(r => r.id === 'continue');
  assert.deepEqual(cont.cards.map(c => c.workKey), ['s:tmdb:4242']);
  assert.equal(vm.homeModel([show], { continueWatching: cw, progress, watchlist: [] }).rails.find(r => r.id === 'continue'), undefined, 'without episode data nothing is invented');
});

test('dev app: packaged test series lists episodes; OK on an episode plays that episode in the single player', async () => {
  const app = await boot(undefined, path.join(devStage, 'app.js'));
  await settle();
  app.get('frame-nav-series').fire('click'); await settle();
  const ids = []; for (let i = 0; app.get(`grid-series-${i}`); i++) ids.push(i);
  const idx = ids.find(i => (app.get(`grid-series-${i}`).children[1]?.textContent ?? '').includes('LORI Test Series [Test]'));
  assert.notEqual(idx, undefined, 'test series in the Series grid');
  app.get(`grid-series-${idx}`).fire('click'); await settle();
  assert.equal(app.get('details-primary').textContent, 'Play S1 E1');
  for (const id of ['pubep-1-1', 'pubep-1-2', 'pubep-1-3']) assert.ok(app.get(id), id);
  const text = n => [n.textContent, ...n.children.map(text)].join(' ');
  assert.match(text(app.get('pubep-1-2')), /S1 E2 · Tracks/);
  app.get('pubep-1-2').fire('click'); await settle();
  assert.equal(app.get('player').hidden, false, 'episode opens the player');
  assert.match(text(app.get('player')), /LORI Test Series \[Test\] · S1 E2/);
});

test('dev app: the series primary action plays its episode with the episode tag in the player title (TV run 2026-12-06)', async () => {
  const app = await boot(undefined, path.join(devStage, 'app.js'));
  await settle();
  app.get('frame-nav-series').fire('click'); await settle();
  let idx = 0; while (app.get(`grid-series-${idx}`) && !(app.get(`grid-series-${idx}`).children[1]?.textContent ?? '').includes('LORI Test Series [Test]')) idx++;
  app.get(`grid-series-${idx}`).fire('click'); await settle();
  assert.equal(app.get('details-primary').textContent, 'Play S1 E1');
  app.get('details-primary').fire('click'); await settle();
  const text = n => [n.textContent, ...n.children.map(text)].join(' ');
  assert.equal(app.get('player').hidden, false);
  assert.ok(text(app.get('player')).includes('LORI Test Series [Test] · S1 E1'), 'episode tag in the player title');
});
