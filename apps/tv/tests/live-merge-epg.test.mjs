// Smart channel merging, ordered EPG matching and the atomic guide store (M4 Live; research 02 concepts,
// clean-room). Host tests; IndexedDB write speed for big playlists is a separate TV check.
import test from 'node:test';
import assert from 'node:assert/strict';
import { loadTs } from './ts-load.mjs';
const m = await loadTs('src/live/channel-merge.ts');
const e = await loadTs('src/live/epg-match.ts');
const g = await loadTs('src/live/guide-store.ts');
const { MemoryStore } = await loadTs('src/storage/kv.ts');
const arr = x => [...x];

test('merge key: quality tags, superscripts, number words, +1 and strip lists', () => {
  assert.equal(m.mergeKey('Sport 1 HD'), m.mergeKey('SPORT 1 ᴴᴰ'));
  assert.equal(m.mergeKey('Sport One FHD'), 'sport1');
  assert.equal(m.mergeKey('Sport 1 4K HDR'), 'sport1');
  assert.notEqual(m.mergeKey('Sport 1 +1'), m.mergeKey('Sport 11'), '+1 is a different channel');
  assert.equal(m.mergeKey('AL: Top Channel HD', ['AL:']), m.mergeKey('Top Channel'));
  assert.equal(m.mergeKey('HD'), '', 'tag-only names never merge');
  assert.deepEqual(['X 4K', 'X FHD', 'X HD', 'X', 'X SD'].map(m.qualityRank), [4, 3, 2, 1, 0]);
});

const CH = [
  { id: 'a', name: 'Sport 1 HD', group: 'Sport' }, { id: 'b', name: 'Sport 1 4K', group: 'Sport' }, { id: 'c', name: 'SPORT 1 ᴴᴰ', group: 'Sport' },
  { id: 'd', name: 'News', group: 'News' }, { id: 'e', name: 'Sport 1 FHD', group: 'Other' }, { id: 'f', name: 'HD', group: 'Sport' },
];
test('merging: canonical groups by declared quality, head keeps playlist position, empty keys alone', () => {
  const groups = m.mergeChannels(CH);
  const sport = groups.find(x => x.canonicalId === 'canon:Sport:sport1');
  assert.deepEqual(arr(sport.members), ['b', 'a', 'c'], '4K first, then HD in playlist order');
  assert.equal(sport.head, 'a', 'head = first listed');
  assert.ok(groups.some(x => x.canonicalId === 'chan:e'), 'other group stays separate by default');
  assert.ok(groups.some(x => x.canonicalId === 'chan:f'), 'tag-only name never merges');
  const across = m.mergeChannels(CH, { acrossGroups: true });
  assert.deepEqual(arr(across.find(x => x.key === 'sport1').members), ['b', 'e', 'a', 'c']);
  assert.equal(m.duplicates(groups).length, 1);
});

test('manual merges and unmerges win over automatic runs and survive re-imports', () => {
  let man = { merges: [], unmerged: new Set() };
  man = m.manualMerge(man, 'd', ['e']);
  man = m.manualUnmerge(man, m.mergeChannels(CH).find(x => x.key === 'sport1'), 'c');
  const groups = m.mergeChannels(CH, { manual: man });
  assert.deepEqual(arr(groups.find(x => x.canonicalId === 'manual:d').members), ['d', 'e']);
  assert.deepEqual(arr(groups.find(x => x.canonicalId === 'canon:Sport:sport1').members), ['b', 'a']);
  assert.ok(groups.some(x => x.canonicalId === 'chan:c'), 'unmerged member stands alone');
  // Re-import with a new 4K variant: manual decisions unchanged.
  const again = m.mergeChannels([...CH, { id: 'g', name: 'News 4K', group: 'News' }], { manual: man });
  assert.deepEqual(arr(again.find(x => x.canonicalId === 'manual:d').members), ['d', 'e']);
  const whole = m.manualUnmerge(man, groups.find(x => x.canonicalId === 'manual:d'));
  assert.equal(whole.merges.length, 0); assert.ok(whole.unmerged.has('d') && whole.unmerged.has('e'));
});

test('variant order: playable only, best within the cap first, over-cap last; merging never grants playback', () => {
  const grp = m.mergeChannels(CH).find(x => x.key === 'sport1');
  const name = id => CH.find(c => c.id === id).name;
  assert.deepEqual(arr(m.variantOrder(grp, name, () => true)), ['b', 'a', 'c']);
  assert.deepEqual(arr(m.variantOrder(grp, name, () => true, 1080)), ['a', 'c', 'b'], '4K over the cap goes last');
  assert.deepEqual(arr(m.variantOrder(grp, name, id => id !== 'b')), ['a', 'c'], 'unplayable member never offered');
  assert.deepEqual(arr(m.variantOrder(grp, name, () => false)), []);
});

const NOW = Date.UTC(2026, 11, 5, 20);
const src = (id, priority, channels, until = NOW + 3600e3) => ({ id, priority, channels, coverageUntil: new Map(channels.map(c => [c.id, until])) });
test('EPG ladder: manual, tvg-id by priority, name, normalised with +1 awareness; near names are suggestions only', () => {
  const a = src('a', 1, [{ id: 'top.al', name: 'Top Channel' }, { id: 'sp1', name: 'Sport 1' }, { id: 'sp1p', name: 'Sport 1 +1' }, { id: 'kl', name: 'Klan Kosova' }]);
  const b = src('b', 2, [{ id: 'top.al', name: 'Top Channel (B)' }, { id: 'news', name: 'News 24' }]);
  const chans = [
    { id: 'c1', name: 'Top Channel HD', tvgId: 'top.al' }, { id: 'c2', name: 'news 24', tvgId: null }, { id: 'c3', name: 'SPORT 1 FHD +1', tvgId: null },
    { id: 'c4', name: 'Sport 1 HD', tvgId: null }, { id: 'c5', name: 'Klan Kosov', tvgId: null }, { id: 'c6', name: 'Mine', tvgId: 'zzz' },
  ];
  const r = e.matchEpg(chans, [b, a], { nowMs: NOW, manual: new Map([['c6', { sourceId: 'b', guideId: 'news' }]]) });
  assert.deepEqual(r.links.get('c1'), { sourceId: 'a', guideId: 'top.al', method: 'tvg-id' }, 'priority 1 source first');
  assert.equal(r.links.get('c2').method, 'name');
  assert.deepEqual(r.links.get('c3'), { sourceId: 'a', guideId: 'sp1p', method: 'normalized' }, '+1 matches +1');
  assert.deepEqual(r.links.get('c4'), { sourceId: 'a', guideId: 'sp1', method: 'normalized' }, 'not the +1');
  assert.equal(r.links.get('c5'), undefined, 'near name never applied');
  assert.equal(r.suggestions.find(s => s.channelId === 'c5').candidates[0].reason, 'near-name');
  assert.equal(r.links.get('c6').method, 'manual');
});

test('EPG: guide ran out falls through to the next source; ambiguous names are suggestions', () => {
  const a = src('a', 1, [{ id: 'x', name: 'Film' }], NOW - 1);
  const b = src('b', 2, [{ id: 'y', name: 'Film' }]);
  assert.deepEqual(e.matchEpg([{ id: 'c', name: 'Film', tvgId: null }], [a, b], { nowMs: NOW }).links.get('c'), { sourceId: 'b', guideId: 'y', method: 'name' });
  const dup = src('d', 1, [{ id: 'f1', name: 'Film' }, { id: 'f2', name: 'FILM' }]);
  const r = e.matchEpg([{ id: 'c', name: 'Film', tvgId: null }], [dup], { nowMs: NOW });
  assert.equal(r.links.get('c'), undefined);
  assert.deepEqual(r.suggestions[0].candidates.map(x => x.reason), ['ambiguous', 'ambiguous']);
  assert.ok(e.oneEdit('premier', 'premiere') && !e.oneEdit('abc', 'xyz'));
  assert.deepEqual([...e.coverageOf([{ channelId: 'x', stopMs: 5 }, { channelId: 'x', stopMs: 9 }])], [['x', 9]]);
});

const prog = (n, ch = 'x') => Array.from({ length: n }, (_, i) => ({ channelId: ch, startMs: i * 1000, stopMs: i * 1000 + 999, title: `P${i}`, description: '' }));
test('guide store: atomic generation swap, last-known-good kept on failure, truncated never replaces a complete guide', async () => {
  let t = 1000; const kv = new MemoryStore(), store = g.createGuideStore(kv, { nowMs: () => t });
  assert.deepEqual(await store.replace('src1', prog(1200)), { ok: true, generation: 1, count: 1200 });
  assert.equal((await store.load('src1')).programmes.length, 1200);
  // A write failure mid-import keeps generation 1 and leaves no partial chunks.
  let fail = 0; const put = kv.put.bind(kv);
  kv.put = async (k, v) => { if (k.includes('/g2/') && ++fail === 2) throw new Error('quota'); return put(k, v); };
  const bad = await store.replace('src1', prog(1500));
  assert.deepEqual(bad, { ok: false, reason: 'WRITE_FAILED', kept: 1 });
  kv.put = put;
  assert.equal((await store.load('src1')).programmes.length, 1200, 'last-known-good');
  assert.deepEqual(await kv.keys('guide/src1/g2/'), []);
  assert.equal((await store.replace('src1', prog(10), { truncated: true })).reason, 'TRUNCATED_REFUSED');
  assert.equal((await store.replace('src1', [])).reason, 'EMPTY');
  assert.equal((await store.replace('../x', prog(1))).reason, 'BAD_SOURCE');
  const ok = await store.replace('src1', prog(600));
  assert.equal(ok.generation, 2);
  assert.ok((await kv.keys('guide/src1/g')).every(k => k.startsWith('guide/src1/g2/')), 'old generation swept');
  // Concurrent imports are serialized; the newest wins.
  await Promise.all([store.replace('src1', prog(3)), store.replace('src1', prog(4))]);
  assert.equal((await store.load('src1')).programmes.length, 4);
  // A pointer whose chunks are missing is never trusted.
  await kv.delete((await kv.keys('guide/src1/g'))[0]);
  assert.equal(await store.load('src1'), null);
});

test('guide store: overdue sources refresh on resume; failures and unreachable sources keep their guides', async () => {
  let t = 0; const kv = new MemoryStore(), store = g.createGuideStore(kv, { nowMs: () => t });
  await store.replace('a', prog(5)); await store.replace('b', prog(5));
  t = 13 * 3600e3;
  await store.replace('b', prog(6)); // b refreshed recently
  const r = await store.refreshOverdue(['a', 'b', 'c'], 12 * 3600e3, async s => (s === 'a' ? { programmes: prog(7), truncated: false } : null));
  assert.equal(r.a.ok, true); assert.equal(r.b, 'fresh'); assert.equal(r.c, 'unreachable');
  assert.equal((await store.load('a')).programmes.length, 7);
  t += 13 * 3600e3;
  const r2 = await store.refreshOverdue(['a'], 12 * 3600e3, async () => { throw new Error('offline'); });
  assert.equal(r2.a, 'unreachable'); assert.equal((await store.load('a')).programmes.length, 7, 'kept');
});
