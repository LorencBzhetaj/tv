// Package 3, W2: one title across sources. Host tests with fixture catalog parts (no real provider).
import test from 'node:test';
import assert from 'node:assert/strict';
import { loadTs } from './ts-load.mjs';
const T = await loadTs('src/catalog/title-match.ts');
const { createCatalogService } = await loadTs('src/app/catalog-service.ts');
const { MemoryStore } = await loadTs('src/storage/kv.ts');

const entry = (workKey, title, year, x = {}) => ({ workKey, kind: 'movie', title, titles: { en: title }, aliases: [], description: '', year, genres: [], people: [], posterUrl: null, rating: null,
  availability: 'playable', sourceCount: 1, lanes: ['catalog'], offers: [], series: null, ...x });
const cand = (id, workKey, lane = 'user') => ({ stableSourceId: id, workKey, providerId: lane === 'user' ? 'src-xt' : 'lori', lane, name: id, url: `https://x.example/${id}.mp4`, format: 'mp4', kind: 'vod',
  qualityLabel: null, groupLabel: null, audioLanguages: [], subtitles: [], refresh: 'static', credentialRef: null, countryWhitelist: null, catalogSourceId: lane === 'catalog' ? id : null });
const laneA = () => ({ id: 'lori', entries: [entry('m:tmdb:10378', 'Big Buck Bunny', 2008, { runtimeMin: 10 }), entry('m:tmdb:45745', 'Sintel', 2010)],
  candidates: new Map([['m:tmdb:10378', [cand('bbb-a', 'm:tmdb:10378', 'catalog')]], ['m:tmdb:45745', [cand('sintel-a', 'm:tmdb:45745', 'catalog')]]]), report: [], imdb: new Map([['tt1254207', 'm:tmdb:10378']]) });
const userPart = entries => ({ id: 'src-xt', entries: entries.map(e => ({ ...e, lanes: ['user'] })), candidates: new Map(), report: [] });
const libCandidates = k => (k.startsWith('m:p:src-xt:') ? [cand(`u-${k}`, k)] : []); // a library answers only for its own titles

test('W2: same normalised title and year joins the existing title: one tile, both sources play it', () => {
  const svc = createCatalogService([laneA()]);
  svc.attachUser('src-xt', userPart([entry('m:p:src-xt:21', 'Big Buck Bunny (2008)', 2008, { runtimeMin: 10 })]), libCandidates);
  assert.equal(svc.entries.filter(e => /big buck/i.test(e.title)).length, 1, 'one tile');
  assert.equal(svc.get('m:p:src-xt:21'), undefined);
  assert.deepEqual(svc.candidates('m:tmdb:10378').map(c => [c.stableSourceId, c.workKey]), [['bbb-a', 'm:tmdb:10378'], ['u-m:p:src-xt:21', 'm:tmdb:10378']], 'the user source plays the same title');
  assert.deepEqual(svc.get('m:tmdb:10378').lanes.sort(), ['catalog', 'user']);
  assert.deepEqual(svc.linkedTo('m:tmdb:10378').map(x => x.workKey), ['m:p:src-xt:21']);
});

test('W2: never on title alone: other year, no year, length over 5 %, ambiguous targets stay separate', () => {
  const svc = createCatalogService([laneA(), { id: 'other', entries: [entry('m:tmdb:1', 'Twin', 1999), entry('m:tmdb:2', 'Twin', 1999)], candidates: new Map(), report: [] }]);
  svc.attachUser('src-xt', userPart([entry('m:p:src-xt:1', 'Big Buck Bunny', 2009), entry('m:p:src-xt:2', 'Big Buck Bunny', null),
    entry('m:p:src-xt:3', 'Big Buck Bunny', 2008, { runtimeMin: 95 }), entry('m:p:src-xt:4', 'Twin', 1999)]), libCandidates);
  for (const k of ['m:p:src-xt:1', 'm:p:src-xt:2', 'm:p:src-xt:3', 'm:p:src-xt:4']) assert.ok(svc.get(k), `${k} stays its own title`);
  assert.equal(svc.candidates('m:tmdb:10378').length, 1);
  assert.equal(T.normalTitle('Amélie & Co. (2001)'), 'amelie and co');
});

test('W2: "Not the same title" survives a refresh; a manual join links what the rules would not', async () => {
  const store = T.createTitleLinkStore(new MemoryStore());
  const svc = createCatalogService([laneA()], [], { links: await store.load() });
  const part = userPart([entry('m:p:src-xt:21', 'Big Buck Bunny', 2008), entry('m:p:src-xt:30', 'Sintel Directors Cut', 2010)]);
  svc.attachUser('src-xt', part, libCandidates);
  assert.equal(svc.get('m:p:src-xt:21'), undefined, 'linked automatically');
  svc.setLinks(await store.split('m:p:src-xt:21', 'm:tmdb:10378'));
  assert.ok(svc.get('m:p:src-xt:21'), 'split: its own tile again'); assert.equal(svc.candidates('m:tmdb:10378').length, 1);
  svc.attachUser('src-xt', part, libCandidates); // refresh of the same library
  assert.ok(svc.get('m:p:src-xt:21'), 'the split survives a refresh');
  const again = createCatalogService([laneA()], [], { links: await store.load() }); again.attachUser('src-xt', part, libCandidates);
  assert.ok(again.get('m:p:src-xt:21'), 'and a restart (stored)');
  svc.setLinks(await store.join('m:p:src-xt:30', 'm:tmdb:45745'));
  assert.equal(svc.get('m:p:src-xt:30'), undefined); assert.deepEqual(svc.candidates('m:tmdb:45745').map(c => c.stableSourceId), ['sintel-a', 'u-m:p:src-xt:30']);
  await assert.rejects(store.join('m:tmdb:1', 'm:tmdb:2'), /NOT_LINKABLE/, 'a TMDB-identified title is never re-linked by hand');
});

test('W2: IMDb ids from the verified publication map to the same title (AC-ADD-3)', () => {
  const svc = createCatalogService([laneA()]);
  assert.equal(svc.byImdb('tt1254207'), 'm:tmdb:10378'); assert.equal(svc.byImdb('tt0000001'), null);
});

test('W2: detaching the library removes its linked sources and keeps the title', () => {
  const svc = createCatalogService([laneA()]);
  svc.attachUser('src-xt', userPart([entry('m:p:src-xt:21', 'Big Buck Bunny', 2008)]), libCandidates);
  svc.detachUser('src-xt');
  assert.deepEqual(svc.candidates('m:tmdb:10378').map(c => c.stableSourceId), ['bbb-a']); assert.deepEqual(svc.get('m:tmdb:10378').lanes, ['catalog']);
});
