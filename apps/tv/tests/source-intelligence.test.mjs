// Provider hierarchy and intelligent fallback (resolver/intelligence.ts): upstream alias folding,
// measured vs declared quality, codec learning on this TV, last-good source per profile and title,
// and the learning loop through the playback engine on the strict AVPlay mock. Host-only.
import test from 'node:test';
import assert from 'node:assert/strict';
import { loadTs, fakeClock } from './ts-load.mjs';
import { strictAvPlay, run } from './avplay-mock.mjs';
const I = await loadTs('src/resolver/intelligence.ts');
const R = await loadTs('src/resolver/resolver.ts');
const m = await loadTs('src/app/playback.ts');
const svc = await loadTs('src/app/catalog-service.ts');
const player = await loadTs('src/player/index.ts');
const { createStores, DEFAULT_RANKING } = await loadTs('src/storage/stores.ts');
const { MemoryStore } = await loadTs('src/storage/kv.ts');

const NOW = Date.parse('2026-12-05T12:00:00Z');
const WK = 'tmdb:movie:1';
const cand = (id, o = {}) => ({ stableSourceId: id, workKey: WK, providerId: o.provider ?? 'p1', lane: 'catalog', name: o.name ?? id, url: o.url ?? `https://${id}.example/v.m3u8`,
  format: 'hls', kind: 'vod', qualityLabel: o.q ?? null, groupLabel: o.group ?? null, audioLanguages: [], subtitles: [], refresh: 'static', credentialRef: null, countryWhitelist: null, catalogSourceId: null });
const base = (o = {}) => ({ prefs: { ...DEFAULT_RANKING, ...(o.prefs ?? {}) }, health: o.health ?? new Map(), nowMs: NOW, preferredAudio: [], individualEvidence: new Set(), providerPriority: new Map() });
const intel = (o = {}) => ({ observations: new Map(o.obs ?? []), codecs: o.codecs ?? {}, lastGood: o.lastGood ?? null });
const ids = r => r.ranked.map(c => c.stableSourceId);

test('upstream hierarchy: the same stream through two providers is tried once; tokens do not make a new upstream', () => {
  const a = cand('a', { url: 'https://CDN.example/live/ch1/index.m3u8?token=1', q: '1080p', provider: 'p1' });
  const b = cand('b', { url: 'https://cdn.example/live//ch1/index.m3u8?token=2', q: '1080p', provider: 'p2' });
  const c = cand('c', { url: 'https://other.example/ch1.m3u8', q: '720p' });
  const r = I.intelligentRank([b, c, a], base(), intel());
  assert.deepEqual(ids(r), ['a', 'c'], 'best-ranked alias kept (stable id order breaks the tie), the other folded');
  assert.deepEqual([...r.aliases], [['a', ['b']]]);
  assert.deepEqual(r.notes.get('a'), ['ALIASES_1']);
  assert.equal(I.upstreamKey('file:///x'), null); assert.equal(I.upstreamKey('nope'), null);
});

test('declared vs measured: a "4K" that measured 720p ranks as 720p and is flagged; the quality cap uses the measurement', () => {
  const fake4k = cand('fake', { q: '4k' }), real1080 = cand('real', { q: '1080p' });
  const obs = [['fake', { stableSourceId: 'fake', height: 720, codec: 'avc', bitrateKbps: 2500, at: '2026-12-01T00:00:00Z' }]];
  assert.deepEqual(ids(I.intelligentRank([fake4k, real1080], base(), intel())), ['fake', 'real'], 'without evidence the label wins');
  const r = I.intelligentRank([fake4k, real1080], base(), intel({ obs }));
  assert.deepEqual(ids(r), ['real', 'fake']);
  assert.deepEqual(r.notes.get('fake'), ['LABEL_OVERSTATES_QUALITY', 'MEASURED_720p']);
  // A 4K label over a 720p cap would be demoted by the label; measured 720p is within the cap.
  const sd = cand('sd', { q: '480p' });
  assert.deepEqual(ids(I.intelligentRank([fake4k, sd], base({ prefs: { qualityCap: 720 } }), intel())), ['sd'], 'label 4K is over the 720p cap');
  assert.deepEqual(ids(I.intelligentRank([fake4k, sd], base({ prefs: { qualityCap: 720 } }), intel({ obs }))), ['fake', 'sd'], 'measured 720p fits the cap and beats 480p');
  assert.equal(I.labelMismatch(real1080, { height: 1080 }), false);
});

test('codec learning: two decoder failures for HEVC on this TV demote HEVC sources; one success restores them', () => {
  const hevc = cand('hevc', { name: 'Film 2160p HEVC', q: '2160p' }), avc = cand('avc', { name: 'Film 1080p x264', q: '1080p' });
  assert.deepEqual(I.codecHints(hevc), ['hevc']); assert.deepEqual(I.codecHints({ name: 'Theavc1 show', groupLabel: null }), [], 'not inside a word'); assert.deepEqual(I.codecHints({ name: 'Movie DDP5.1 H.265', groupLabel: null }), ['hevc', 'eac3']);
  let stats = {};
  stats = I.recordCodecOutcome(stats, ['hevc'], false);
  assert.deepEqual(ids(I.intelligentRank([avc, hevc], base(), intel({ codecs: stats }))), ['hevc', 'avc'], 'one failure is not enough');
  stats = I.recordCodecOutcome(stats, ['hevc'], false);
  const r = I.intelligentRank([avc, hevc], base(), intel({ codecs: stats }));
  assert.deepEqual(ids(r), ['avc', 'hevc']); assert.ok(r.notes.get('hevc').includes('CODEC_FAILED_ON_DEVICE'));
  stats = I.recordCodecOutcome(stats, ['hevc'], true);
  assert.deepEqual(ids(I.intelligentRank([avc, hevc], base(), intel({ codecs: stats }))), ['hevc', 'avc']);
  assert.equal(I.isDecodeFailure('NATIVE_ERROR', 'PLAYER_ERROR_NOT_SUPPORTED_FORMAT'), true);
  assert.equal(I.isDecodeFailure('NATIVE_ERROR', 'PLAYER_ERROR_CONNECTION_FAILED'), false, 'network is not a codec problem');
  assert.equal(I.isDecodeFailure('OPEN_FAILED', 'x'), false); assert.equal(I.isDecodeFailure('FROZEN_FRAME', ''), true);
  let many = {}; for (let i = 0; i < 30; i++) many = I.recordCodecOutcome(many, [`c${i}`], true);
  assert.equal(Object.keys(many).length, I.LEARNING_LIMITS.maxCodecs, 'bounded');
  assert.deepEqual(I.recordCodecOutcome({}, ['../x'], false), {}, 'only plain codec names');
});

test('automatic selection: last good source first among equal quality, unless it has failed recently', () => {
  const a = cand('a', { q: '1080p' }), b = cand('b', { q: '1080p' });
  assert.deepEqual(ids(I.intelligentRank([a, b], base(), intel({ lastGood: 'b' }))), ['b', 'a']);
  const failing = new Map([['b', { stableSourceId: 'b', lastSuccessAt: null, lastFailureAt: null, lastFailureClass: null, failures: Array(3).fill('2026-12-05T11:00:00Z') }]]);
  assert.deepEqual(ids(I.intelligentRank([a, b], base({ health: failing }), intel({ lastGood: 'b' }))), ['a', 'b']);
});

test('measureVideo parses AVPlay VIDEO extra_info defensively', () => {
  assert.deepEqual(I.measureVideo([{ type: 'VIDEO', index: 0, extra_info: '{"fourCC":"HEVC","Width":"3840","Height":"2160","Bit_rate":"15000000"}' }]), { height: 2160, codec: 'hevc', bitrateKbps: 15000 });
  assert.equal(I.measureVideo([{ type: 'AUDIO', index: 0, extra_info: '{}' }]), null);
  assert.equal(I.measureVideo([{ type: 'VIDEO', index: 0, extra_info: 'not json' }]), null);
  assert.deepEqual(I.measureVideo([{ type: 'VIDEO', index: 0, extra_info: '{"Height":"99999","fourCC":"zzz"}' }]), { height: null, codec: null, bitrateKbps: null });
});

test('resolver reports every start outcome to observe(); a throwing observer never breaks playback', async () => {
  const seen = [];
  const results = { a: { ok: false, failure: 'NATIVE_ERROR', code: 'PLAYER_ERROR_NOT_SUPPORTED_FORMAT' }, b: { ok: true, generation: 1 } };
  const resolver = R.createResolver({
    collect: async () => [cand('a'), cand('b')], gate: () => ({ ok: true }), rank: l => l,
    controller: { start: async r => results[r.stableSourceId], onEvent: () => () => {} },
    health: { success: async () => {}, failure: async () => {} }, now: () => NOW,
    observe: (c, r) => { seen.push([c.stableSourceId, r.ok]); throw new Error('observer bug'); },
  });
  const out = await resolver.resolve({ workKey: WK, kind: 'vod', startPositionMs: null });
  assert.equal(out.kind, 'playing'); assert.equal(out.stableSourceId, 'b');
  assert.deepEqual(seen, [['a', false], ['b', true]]);
});

test('playback engine learns: measured height and codec stored, codec success counted, last good source remembered', async () => {
  const clock = fakeClock();
  const mock = strictAvPlay(clock, { tracks: [{ type: 'VIDEO', index: 0, extra_info: '{"fourCC":"H264","Width":"1280","Height":"720","Bit_rate":"3000000"}' }, { type: 'AUDIO', index: 1, extra_info: 'en' }] });
  const controller = player.createSessionController(mock.av, { scheduler: clock });
  const catalog = svc.createCatalogService([svc.localClips([{ id: 'clip', title: 'Clip', description: '', year: 2026, genres: [], uri: 'media/clip.mp4' }])]);
  const stores = createStores(new MemoryStore());
  const engine = m.createPlaybackEngine({ controller, catalog, stores, profileId: () => 'default', nowMs: () => clock.now() + NOW });
  const key = catalog.entries[0].workKey;
  const pending = engine.play(key, 0);
  await run(clock, mock, 5000);
  const out = await pending;
  assert.equal(out.kind, 'playing');
  await run(clock, mock, 100);
  const obs = await stores.learning.observation(out.stableSourceId);
  assert.deepEqual([obs.height, obs.codec, obs.bitrateKbps], [720, 'avc', 3000]);
  assert.deepEqual(await stores.learning.codecs(), { avc: { ok: 1, fail: 0 } });
  assert.equal(await stores.learning.lastGood('default', key), out.stableSourceId);
  await assert.rejects(stores.learning.lastGood('../x', key), /INVALID_PROFILE/);
  const stopping = engine.stop(); await run(clock, mock, 1000); assert.equal(await stopping, 'released');
});

test('a transient failure does not keep a title on a lower rendition: the better proven source returns after an hour', () => {
  const a = cand('a', { q: '1080p' }), b = cand('b', { q: '720p' });
  const h = failedAt => new Map([['a', { stableSourceId: 'a', lastSuccessAt: '2026-12-05T08:00:00Z', lastFailureAt: failedAt, lastFailureClass: 'NATIVE_ERROR', failures: [failedAt] }], ['b', { stableSourceId: 'b', lastSuccessAt: '2026-12-05T11:30:00Z', lastFailureAt: null, lastFailureClass: null, failures: [] }]]);
  const rank = (at, prefs) => ids(I.intelligentRank([a, b], base({ health: h(at), prefs }), intel({ lastGood: 'b' })));
  assert.deepEqual(rank('2026-12-05T11:30:00Z'), ['b', 'a'], 'failed half an hour ago: stay on the source that works');
  assert.deepEqual(rank('2026-12-05T10:30:00Z'), ['a', 'b'], 'healthy again: back to the better quality');
  assert.deepEqual(rank('2026-12-05T10:30:00Z', { qualityCap: 720 }), ['b'], 'never above the viewer\'s cap');
});

test('the quality setting decides on every start, also after a title has played (TV run 2026-12-10)', () => {
  const hi = cand('hi', { q: '1080p' }), mid = cand('mid', { q: '720p' }), low = cand('low', { q: '480p' });
  const ok = id => [id, { stableSourceId: id, lastSuccessAt: '2026-12-05T11:30:00Z', lastFailureAt: null, lastFailureClass: null, failures: [] }];
  const first = (health, lastGood, qualityCap, obs) => ids(I.intelligentRank([low, hi, mid], base({ health: new Map(health), prefs: { qualityCap } }), intel({ lastGood, ...(obs ? { obs } : {}) })))[0];
  assert.equal(first([ok('mid')], 'mid', 1080), 'hi', '1080p chosen after 720p played');
  assert.equal(first([ok('mid')], 'mid', null), 'hi', 'automatic: a better file that was never tried is tried');
  assert.equal(first([ok('hi')], 'hi', 720), 'mid', '720p chosen after 1080p played');
  assert.equal(first([ok('hi'), ok('low')], 'hi', 720), 'mid', 'the best file inside the setting, not the proven low one');
  assert.equal(first([ok('hi'), ok('mid')], 'mid', 1080), 'hi');
  const failed = at => ['hi', { stableSourceId: 'hi', lastSuccessAt: null, lastFailureAt: at, lastFailureClass: 'NATIVE_ERROR', failures: [at] }];
  assert.equal(first([ok('mid'), failed('2026-12-05T10:00:00Z')], 'mid', 1080), 'mid', 'one failed try: back to the file that works, for a day');
  assert.equal(first([ok('mid'), failed('2026-12-04T10:00:00Z')], 'mid', 1080), 'hi', 'a day later it is tried again');
});

test('the quality limit also holds for fallback: files above it are never offered, unless the title has nothing else', () => {
  const k4 = cand('k4', { q: '2160p' }), hi = cand('hi', { q: '1080p' }), mid = cand('mid', { q: '720p' }), low = cand('low', { q: '480p' }), unknown = cand('unknown');
  const rank = (list, qualityCap, o = {}) => ids(I.intelligentRank(list, base({ prefs: { qualityCap }, health: o.health }), intel({ lastGood: o.lastGood })));
  assert.deepEqual(rank([hi, low, k4, mid], 720), ['mid', 'low']);
  assert.deepEqual(rank([hi, low, k4, mid], 1080), ['hi', 'mid', 'low']);
  assert.deepEqual(rank([hi, low, k4, mid], null), ['k4', 'hi', 'mid', 'low']);
  const bad = id => [id, { stableSourceId: id, lastSuccessAt: null, lastFailureAt: null, lastFailureClass: null, failures: Array(3).fill('2026-12-05T11:00:00Z') }];
  assert.deepEqual(rank([hi, mid, low], 720, { lastGood: 'hi', health: new Map([bad('mid'), bad('low')]) }).sort(), ['low', 'mid'], 'also when everything inside the limit has failed');
  assert.deepEqual(rank([k4, hi], 720), ['hi', 'k4'], 'nothing inside the limit: the lowest first');
  assert.deepEqual(rank([unknown, hi], 720), ['unknown'], 'a file of unknown size may be inside the limit');
});
