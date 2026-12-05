// M4 Live integration: channel merging, EPG matching, zapping over canonical channels, quality-variant
// fallback and the persistent guide cache wired through the live service and loader.
// Host-only: no network and no player (fallback uses fake ports).
import test from 'node:test';
import assert from 'node:assert/strict';
import { loadTs } from './ts-load.mjs';
const ls = await loadTs('src/live/live-service.ts');
const { loadGuides } = await loadTs('src/live/live-loader.ts');
const { playWithFallback } = await loadTs('src/live/variant-fallback.ts');
const { createZapper } = await loadTs('src/live/zapping.ts');
const { manualMerge, manualUnmerge } = await loadTs('src/live/channel-merge.ts');
const { MemoryStore } = await loadTs('src/storage/kv.ts');

const NOW = Date.parse('2026-12-05T10:10:00Z'), H = 3600000;
const prog = (channelId, title, start = NOW - H / 2, stop = NOW + H / 2) => ({ channelId, startMs: start, stopMs: stop, title, description: '' });
const guide = (channels, programmes, truncated = false) => ({ ok: true, channels, programmes, quarantined: [], truncated });
const CH = [
  { id: 'a1', name: 'Sport 1 HD', url: 'https://ok.test/s1-hd', group: 'Sport', tvgId: null },
  { id: 'a2', name: 'News 24', url: 'https://ok.test/news', group: 'News', tvgId: 'news24.x' },
  { id: 'a3', name: 'Sport 1 FHD', url: 'https://ok.test/s1-fhd', group: 'Sport', tvgId: null },
  { id: 'a4', name: 'SPORT 1 ᴴᴰ', url: 'https://blocked.test/s1', group: 'Sport', tvgId: null },
  { id: 'a5', name: 'Sport 1 4K', url: 'https://ok.test/s1-4k', group: 'Sport', tvgId: null },
  { id: 'a6', name: 'Sport 1 +1', url: 'https://ok.test/s1-plus1', group: 'Sport', tvgId: null },
];
const playable = u => u.startsWith('https://ok.test/');

test('service: duplicates merge into one canonical channel; numbering and lookups by head, member and canonical id', () => {
  const svc = ls.createLiveService({ channels: CH, playable, origin: 'user', nowMs: NOW });
  const list = svc.channels();
  assert.deepEqual([...list].map(c => [c.number, c.id, c.variants.length]), [[1, 'a1', 4], [2, 'a2', 1], [3, 'a6', 1]], '"+1" stays a separate channel');
  const s1 = list[0];
  assert.match(s1.canonicalId, /^canon:/);
  assert.equal(s1.name, 'Sport 1 HD', 'head keeps its playlist name and position');
  assert.deepEqual(s1.variants.map(v => v.id), ['a5', 'a3', 'a1', 'a4'], 'best declared quality first');
  assert.equal(s1.url, 'https://ok.test/s1-4k');
  for (const k of ['a1', 'a3', 'a4', 'a5', s1.canonicalId]) assert.equal(svc.get(k), s1, k);
  assert.equal(s1.variants.find(v => v.id === 'a4').playable, false, 'merging never makes a variant playable');
});

test('service: variants in fallback order respect the quality cap; unplayable members excluded', () => {
  const svc = ls.createLiveService({ channels: CH, playable, origin: 'user', nowMs: NOW });
  assert.deepEqual(svc.variants('a1').map(v => v.id), ['a5', 'a3', 'a1']);
  assert.deepEqual(svc.variants('a1', 1080).map(v => v.id), ['a3', 'a1', 'a5'], 'over-cap 4K only after every in-cap variant');
  assert.deepEqual(svc.variants('a1', 720).map(v => v.id), ['a1', 'a5', 'a3']);
  const none = ls.createLiveService({ channels: [{ id: 'x', name: 'X', url: 'https://blocked.test/x' }], playable, origin: 'user' });
  assert.equal(none.channels()[0].playable, false); assert.deepEqual(none.variants('x'), []);
});

test('service: manual merge/unmerge win; merge disabled keeps every entry', () => {
  let m = { merges: [], unmerged: new Set() };
  m = manualMerge(m, 'a2', ['a6']);
  const svc = ls.createLiveService({ channels: CH, playable, origin: 'user', merge: { manual: m }, nowMs: NOW });
  const news = svc.get('a2'); assert.equal(news.manual, true); assert.deepEqual(news.variants.map(v => v.id).sort(), ['a2', 'a6']);
  const groupFor = (s, id) => { const c = s.get(id); return { canonicalId: c.canonicalId, head: c.id, members: c.variants.map(v => v.id), key: '', manual: c.manual }; };
  m = manualUnmerge(m, groupFor(ls.createLiveService({ channels: CH, playable, origin: 'user', nowMs: NOW }), 'a1'), 'a5');
  const svc2 = ls.createLiveService({ channels: CH, playable, origin: 'user', merge: { manual: m }, nowMs: NOW });
  assert.equal(svc2.get('a5').id, 'a5', '4K split out stands alone'); assert.equal(svc2.get('a1').variants.length, 3);
  assert.equal(ls.createLiveService({ channels: CH, playable, origin: 'user', merge: false }).channels().length, 6);
});

test('service: EPG ladder across prioritised guides; manual correction wins; suggestions surfaced, never applied', () => {
  const g1 = guide([{ id: 'sport1.de', name: 'Sport 1' }, { id: 'news24.x', name: 'News 24' }], [prog('sport1.de', 'Match A'), prog('news24.x', 'Headlines')]);
  const g2 = guide([{ id: 'n24.alt', name: 'News 24' }, { id: 's1plus', name: 'Sport 1 +1' }, { id: 'news-24', name: 'Newz 24' }], [prog('n24.alt', 'Alt News'), prog('s1plus', 'Match A (+1)')]);
  const svc = ls.createLiveService({ channels: CH, guides: [{ id: 'low', priority: 5, guide: g2 }, { id: 'high', priority: 1, guide: g1 }], playable, origin: 'user', nowMs: NOW });
  assert.equal(svc.nowNext('a1', NOW).now.title, 'Match A', 'merged channel uses the normalised name match');
  assert.equal(svc.get('a1').epg.method, 'normalized');
  assert.equal(svc.nowNext('a2', NOW).now.title, 'Headlines', 'tvg-id in the higher-priority source wins');
  assert.equal(svc.nowNext('a6', NOW).now.title, 'Match A (+1)', '"+1" matches its own guide');
  const fixed = ls.createLiveService({ channels: CH, guides: [{ id: 'low', priority: 5, guide: g2 }, { id: 'high', priority: 1, guide: g1 }], playable, origin: 'user', nowMs: NOW, epgManual: new Map([['a2', { sourceId: 'low', guideId: 'n24.alt' }]]) });
  assert.equal(fixed.nowNext('a2', NOW).now.title, 'Alt News'); assert.equal(fixed.get('a2').epg.method, 'manual');
  // An expired guide in the preferred source gives way to the next source.
  const old = guide([{ id: 'news24.x', name: 'News 24' }], [prog('news24.x', 'Old', NOW - 3 * H, NOW - 2 * H)]);
  const fall = ls.createLiveService({ channels: CH, guides: [{ id: 'high', priority: 1, guide: old }, { id: 'low', priority: 5, guide: g2 }], playable, origin: 'user', nowMs: NOW });
  assert.equal(fall.nowNext('a2', NOW).now.title, 'Alt News');
  assert.ok(Array.isArray(svc.suggestions()));
});

test('zapping walks canonical channels: merged duplicates are one stop, unplayable skipped', async () => {
  const svc = ls.createLiveService({ channels: [...CH, { id: 'b1', name: 'Blocked', url: 'https://blocked.test/b' }], playable, origin: 'user', nowMs: NOW });
  const timers = []; const scheduler = { set: (f) => { timers.push(f); return timers.length; }, clear: () => {} };
  const opened = [];
  const z = createZapper({ channels: () => svc.channels(), eligible: id => !!svc.get(id)?.playable, open: async id => { opened.push(id); }, scheduler });
  await z.watch('a1');
  const seen = [];
  for (let i = 0; i < 3; i++) { seen.push(z.step(1)); timers.splice(0).forEach(f => f()); await new Promise(r => setTimeout(r, 0)); }
  assert.deepEqual(seen, ['a2', 'a6', 'a1'], 'wraps past the blocked channel; Sport 1 variants never appear as stops');
  assert.deepEqual(opened, ['a1', 'a2', 'a6', 'a1']);
});

test('variant fallback: first variant that starts wins; release between attempts; gate refusal stops; cancel releases a late start', async () => {
  const log = [];
  const ports = (results, current = () => true) => ({ play: async v => { log.push(`play ${v.id}`); return results.shift(); }, release: async () => { log.push('release'); return 'released'; }, current, onTry: (n, of) => log.push(`try ${n}/${of}`) });
  const V = [{ id: 'a5', url: 'u5' }, { id: 'a3', url: 'u3' }, { id: 'a1', url: 'u1' }];
  assert.deepEqual(await playWithFallback(V, ports([{ ok: false, reason: 'NETWORK' }, { ok: true }])), { kind: 'playing', index: 1 });
  assert.deepEqual(log.splice(0), ['play a5', 'try 2/3', 'release', 'play a3']);
  assert.deepEqual(await playWithFallback(V, ports([{ ok: false, reason: 'MEDIA_ORIGIN_NOT_APPROVED' }])), { kind: 'failed', reason: 'MEDIA_ORIGIN_NOT_APPROVED' });
  log.splice(0);
  assert.deepEqual(await playWithFallback(V, ports([{ ok: false, reason: 'A' }, { ok: false, reason: 'B' }, { ok: false, reason: 'C' }])), { kind: 'failed', reason: 'C' });
  log.splice(0);
  let alive = true;
  const p = ports([{ ok: true }], () => alive); const slow = p.play; p.play = async v => { const r = await slow(v); alive = false; return r; };
  assert.deepEqual(await playWithFallback(V, p), { kind: 'cancelled' });
  assert.deepEqual(log.splice(0), ['play a5', 'release'], 'a session that started after the user moved on is released');
  assert.deepEqual(await playWithFallback([], ports([])), { kind: 'failed', reason: 'NO_VARIANT' });
  const stuck = ports([{ ok: false, reason: 'X' }]); stuck.release = async () => 'stuck';
  assert.deepEqual(await playWithFallback(V, stuck), { kind: 'stuck' });
});

test('guide loader: fresh guide persisted; later starts use last-known-good; a partial guide never replaces a complete one', async () => {
  const kv = new MemoryStore(), now = () => NOW;
  const g = guide([{ id: 'sport1.de', name: 'Sport 1' }], [prog('sport1.de', 'Match A'), prog('sport1.de', 'Match B', NOW + H / 2, NOW + H)]);
  let r = await loadGuides(kv, [{ id: 'main', priority: 0, fresh: () => g }], { nowMs: now });
  assert.deepEqual(r.report, { main: 'fresh' });
  r = await loadGuides(kv, [{ id: 'main', priority: 0, fresh: async () => { throw new Error('offline'); } }, { id: 'other', priority: 1, fresh: () => null }], { nowMs: now });
  assert.deepEqual(r.report, { main: 'cached', other: 'none' });
  assert.equal(r.guides[0].guide.programmes.length, 2); assert.deepEqual([...r.guides[0].guide.channels], [{ id: 'sport1.de', name: 'Sport 1' }]);
  const partial = guide(g.channels, [prog('sport1.de', 'Only one')], true);
  r = await loadGuides(kv, [{ id: 'main', priority: 0, fresh: () => partial }], { nowMs: now });
  assert.deepEqual(r.report, { main: 'cached' }); assert.equal(r.guides[0].guide.programmes.length, 2, 'last-known-good kept');
  const svc = ls.createLiveService({ channels: CH, guides: r.guides, playable, origin: 'user', nowMs: NOW });
  assert.equal(svc.nowNext('a1', NOW).now.title, 'Match A', 'cached guide drives Now/Next');
});

test('programme search: folded match, airing now first, word starts before mid-word, bounded window and query', () => {
  const g = guide([{ id: 'news24.x', name: 'News 24' }, { id: 's1', name: 'Sport 1' }], [
    prog('news24.x', 'Évening Headlines', NOW + H, NOW + 2 * H), prog('news24.x', 'Headlines', NOW - H / 2, NOW + H / 2),
    prog('s1', 'Football Headlines Show', NOW + H / 2, NOW + H), prog('s1', 'Subheadlines', NOW + 2 * H, NOW + 3 * H),
    prog('s1', 'Headlines far away', NOW + 3 * 86400000, NOW + 3 * 86400000 + H), prog('s1', 'Headlines past', NOW - 2 * H, NOW - H) ]);
  const svc = ls.createLiveService({ channels: CH, guides: [{ id: 'g', priority: 1, guide: g }], playable, origin: 'user', nowMs: NOW });
  const hits = svc.searchProgrammes('HEADLINES', NOW);
  assert.deepEqual(hits.map(h => [h.programme.title, h.live]), [['Headlines', true], ['Football Headlines Show', false], ['Évening Headlines', false], ['Subheadlines', false]]);
  assert.equal(hits[0].channelName, 'News 24');
  assert.deepEqual(svc.searchProgrammes('evening', NOW).map(h => h.programme.title), ['Évening Headlines'], 'accents folded');
  assert.equal(svc.searchProgrammes('h', NOW).length, 0, 'at least two characters');
  assert.equal(svc.searchProgrammes('headlines', NOW, { windowMs: 4 * 86400000 }).length, 5, 'longer window reaches later airings');
  assert.equal(svc.searchProgrammes('headlines', NOW, { limit: 2 }).length, 2);
  assert.deepEqual(ls.createLiveService({ channels: CH, playable, origin: 'user', nowMs: NOW }).searchProgrammes('headlines', NOW), [], 'no guide, no hits');
});
