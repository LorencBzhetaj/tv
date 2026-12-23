// Package 2 (owner-approved 2026-12-09): the reviewed open seed, remote sidecar subtitles and the networked
// Dev build. Host evidence only: online playback on the UE50M70HAUXXH is recorded separately (TV runs).
import test from 'node:test';
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import fs from 'node:fs';
import { loadTs, fakeClock } from './ts-load.mjs';
import { strictAvPlay, run } from './avplay-mock.mjs';

const svc = await loadTs('src/app/catalog-service.ts');
const { sha256Text } = await loadTs('src/util/sha256.ts');
const { buildStaticAddon } = await loadTs('src/publisher/static-addon.ts');
const sub = await loadTs('src/player/sidecar-subtitles.ts');
const player = await loadTs('src/player/index.ts');
const nodeSha = t => crypto.createHash('sha256').update(t, 'utf8').digest('hex');
const seed = JSON.parse(fs.readFileSync(new URL('../publisher/seeds/lori-open.seed.json', import.meta.url), 'utf8'));
const profile = JSON.parse(fs.readFileSync(new URL('../net-profiles/package2.json', import.meta.url), 'utf8'));
const { intelligentRank } = await loadTs('src/resolver/intelligence.ts');
const { DEFAULT_RANKING } = await loadTs('src/storage/stores.ts');
const publish = s => buildStaticAddon(s, { policySequence: 1, generatedAt: '2026-12-09T00:00:00Z', userAddonsAllowed: false, includePending: false, sha256: nodeSha,
  sign: p => ({ scheme: 'test-only', keyId: 'test:unsigned-stub', value: 'TEST-NOT-A-SIGNATURE:' + nodeSha(p) }) });

test('package-2 profile: only the two Blender servers and NASA; archive.org and the lab origin stay closed', () => {
  assert.deepEqual(profile.origins.map(o => o.origin).sort(), ['https://download.blender.org', 'https://images-assets.nasa.gov', 'https://video.blender.org']);
  assert.deepEqual(seed.mediaOrigins.slice().sort(), profile.origins.map(o => o.origin).sort(), 'seed origins == profile origins');
  for (const i of seed.items) for (const s of i.sources) assert.ok(!/archive\.org/.test(s.url), i.title);
});

test('open seed: approved items stream, every rendition is a source, unverified soundtrack stays metadata only', () => {
  const out = publish(seed);
  assert.deepEqual(out.report.published.sort(), ['lori:apollo-11-restored-moonwalk', 'lori:big-buck-bunny', 'lori:caminandes-llamigos', 'lori:charge', 'lori:cosmos-laundromat', 'lori:elephants-dream', 'lori:glass-half', 'lori:sintel', 'lori:spring', 'lori:sprite-fright', 'lori:tears-of-steel', 'lori:wing-it'], 'package 2 films plus the six shorts approved 2026-12-12 (A2)');
  assert.equal(out.report.metadataOnly.find(m => m.id === 'lori:the-apollo-11-mission').reason, 'RIGHTS_PENDING_REVIEW');
  const ed = JSON.parse(out.files.get('stream/movie/lori%3Aelephants-dream.json')).streams;
  assert.equal(ed.length, 4);
  const tos = JSON.parse(out.files.get('stream/movie/lori%3Atears-of-steel.json')).streams;
  for (const s of tos) assert.deepEqual(s.subtitles.map(x => [x.lang, new URL(x.url).origin]), ['en', 'de', 'it', 'es'].map(l => [l, 'https://download.blender.org']));
  const bad = structuredClone(seed); bad.items[1].sources[0].subtitles = [{ url: 'https://evil.example/x.srt', lang: 'en' }, { url: 'https://download.blender.org/x.ass', lang: 'en' }];
  assert.equal(JSON.parse(publish(bad).files.get('stream/movie/lori%3Atears-of-steel.json')).streams[0].subtitles, undefined, 'off-origin or unknown sidecars are dropped');
});

test('catalog: multi-source titles become independent candidates; subtitles carried only from approved origins', async () => {
  const files = Object.fromEntries(publish(seed).files);
  const loaded = await svc.loadBundledCatalog({ files }, { allowTestSignature: true, approvedMediaOrigins: new Set(seed.mediaOrigins), sha256: sha256Text });
  assert.equal(loaded.ok, true);
  const byTitle = Object.fromEntries(loaded.part.entries.map(e => [e.title, e]));
  assert.equal(byTitle['Elephants Dream'].availability, 'playable');
  assert.equal(byTitle['The Apollo 11 Mission'].availability, 'unavailable');
  const service = svc.createCatalogService([loaded.part]);
  const ed = service.candidates(byTitle['Elephants Dream'].workKey);
  assert.equal(new Set(ed.map(c => c.stableSourceId)).size, 4, 'four distinct stable sources (fallback and quality)');
  assert.ok(ed.every(c => c.format === 'mp4'));
  assert.equal(service.candidates(byTitle['Apollo 11 Restored Moonwalk'].workKey).length, 3);
  const tos = service.candidates(byTitle['Tears of Steel'].workKey);
  assert.deepEqual(tos[0].subtitles.map(s => [s.language, s.format]), ['en', 'de', 'it', 'es'].map(l => [l, 'srt']));
  assert.deepEqual(service.candidates(byTitle['Sprite Fright'].workKey)[0].subtitles.map(s => s.format), Array(4).fill('webvtt'));
  // Two servers for both films; the best file is on the new one (trying the other server next is the resolver's rule).
  for (const [title, first, second] of [['Elephants Dream', 'video.blender.org', 'download.blender.org'], ['Tears of Steel', 'video.blender.org', 'download.blender.org']]) {
    const { ranked } = intelligentRank(service.candidates(byTitle[title].workKey), { prefs: DEFAULT_RANKING, health: new Map(), nowMs: 0, preferredAudio: [], individualEvidence: new Set(), providerPriority: new Map() }, { observations: new Map(), codecs: {}, lastGood: null });
    assert.equal(new URL(ranked[0].url).hostname, first, title); assert.ok(ranked.some(c => new URL(c.url).hostname === second), title);
  }
  const capped = intelligentRank(service.candidates(byTitle['Sintel'].workKey), { prefs: { ...DEFAULT_RANKING, qualityCap: 720 }, health: new Map(), nowMs: 0, preferredAudio: [], individualEvidence: new Set(), providerPriority: new Map() }, { observations: new Map(), codecs: {}, lastGood: null });
  assert.match(capped.ranked[0].url, /-720\.mp4$/, 'the 720p setting starts the 720p file');
  const closed = await svc.loadBundledCatalog({ files }, { allowTestSignature: true, approvedMediaOrigins: new Set(), sha256: sha256Text });
  assert.ok(closed.part.entries.every(e => e.availability === 'unavailable'), 'offline build: nothing playable');
});

test('sidecar parser: SRT and VTT, CRLF, markup stripped, bounds enforced, binary search', () => {
  const srt = '﻿1\r\n00:00:23,000 --> 00:00:24,500\r\nYou\'re a <i>jerk</i>, Thom.\r\n\r\n2\r\n00:00:25,000 --> 00:00:27,000\r\nLook {\\an8}Celia\r\n';
  assert.deepEqual(sub.parseSidecar(srt), [{ startMs: 23000, endMs: 24500, text: "You're a jerk, Thom." }, { startMs: 25000, endMs: 27000, text: 'Look Celia' }]);
  const vtt = 'WEBVTT\n\n00:01.000 --> 00:02.500 align:start\n<v Bob>Hi</v>\n\nNOTE x\n\n01:00:00.000 --> 01:00:01.000\nLate';
  assert.deepEqual(sub.parseSidecar(vtt).map(c => [c.startMs, c.text]), [[1000, 'Hi'], [3600000, 'Late']]);
  assert.equal(sub.parseSidecar('x'.repeat(sub.SIDECAR_LIMITS.maxChars + 1)), null);
  assert.equal(sub.parseSidecar('00:00:05,000 --> 00:00:04,000\nbackwards'), null);
  assert.equal(sub.parseSidecar('00:00:01,000 --> 00:10:00,000\nlong')[0].endMs, 1000 + sub.SIDECAR_LIMITS.maxCueMs);
  const many = Array.from({ length: 6000 }, (_, i) => `${i}\n00:00:${String(i % 60).padStart(2, '0')},000 --> 00:00:${String(i % 60).padStart(2, '0')},500\nx`).join('\n\n');
  assert.equal(sub.parseSidecar(many).length, sub.SIDECAR_LIMITS.maxCues);
  const cues = sub.parseSidecar(srt);
  assert.deepEqual([0, 23000, 24000, 24600, 25500, 30000].map(t => sub.cueIndexAt(cues, t)), [-1, 0, 0, -1, 1, -1]);
});

test('fetchSidecar: credentials omitted, redirects refused, size bounded, failures are null', async () => {
  let init = null;
  const ok = async (_u, i) => { init = i; return { ok: true, headers: { get: () => null }, text: async () => '1\n00:00:01,000 --> 00:00:02,000\nhi' }; };
  assert.equal((await sub.fetchSidecar('https://download.blender.org/a.srt', ok)).length, 1);
  assert.equal(init.credentials, 'omit'); assert.equal(init.redirect, 'error');
  assert.equal(await sub.fetchSidecar('u', async () => ({ ok: false, headers: { get: () => null }, text: async () => '' })), null);
  assert.equal(await sub.fetchSidecar('u', async () => ({ ok: true, headers: { get: () => String(1e7) }, text: async () => '' })), null);
  assert.equal(await sub.fetchSidecar('u', async () => { throw new TypeError('redirect'); }, 100, [1, 1]), null);
  let n = 0; assert.equal((await sub.fetchSidecar('u', async (...a) => { if (++n < 3) throw new TypeError('reset'); return ok(...a); }, 100, [1, 1])).length, 1);
  n = 0; assert.equal(await sub.fetchSidecar('u', async () => { n++; return { ok: false, headers: { get: () => null }, text: async () => '' }; }, 100, [1, 1]), null); assert.equal(n, 1, 'a refusal is final');
});

test('controller: a remote SRT is listed as a track, hidden until chosen, rendered from the media clock, gated by allowUrl', async () => {
  const clock = fakeClock(); const mock = strictAvPlay(clock, {});
  const loads = [];
  const cues = sub.parseSidecar('1\n00:00:12,000 --> 00:00:14,000\nHello\n\n2\n00:00:16,000 --> 00:00:17,000\nWorld');
  const c = player.createSessionController(mock.av, { policy: { ...player.PROPOSED_POLICY }, scheduler: clock,
    allowUrl: u => u.startsWith('https://download.blender.org/'), loadSidecar: async u => { loads.push(u); return cues; } });
  const events = []; c.onEvent(e => { if (e.type === 'subtitle') events.push(e.text); });
  const p = c.start({ stableSourceId: 's', url: 'https://download.blender.org/v.mov', kind: 'vod', startPositionMs: null, externalSubtitle: { url: 'https://download.blender.org/s.srt', language: 'en' } });
  await run(clock, mock, 5000); assert.equal((await p).ok, true);
  const t = c.tracks().text; assert.equal(t.length, 1); assert.equal(t[0].label, 'en');
  assert.deepEqual(events, [], 'hidden until the viewer turns it on');
  assert.equal(c.selectSubtitle(t[0].index), true);
  await run(clock, mock, 14000);
  assert.ok(events.includes('Hello') && events.includes('World'), JSON.stringify(events));
  assert.equal(c.selectSubtitle('off'), true); assert.equal(events.at(-1), '');
  assert.deepEqual(loads, ['https://download.blender.org/s.srt'], 'fetched once');
  const blocked = player.createSessionController(strictAvPlay(clock, {}).av, { scheduler: clock, allowUrl: u => u.includes('blender'), loadSidecar: async u => { loads.push(u); return cues; } });
  void blocked.start({ stableSourceId: 's', url: 'https://download.blender.org/v.mov', kind: 'vod', startPositionMs: null, externalSubtitle: { url: 'https://evil.example/s.srt', language: 'en' } });
  await clock.advance(10);
  assert.equal(loads.length, 1, 'an unapproved sidecar is never fetched');
});

test('controller: several subtitle languages; a file is fetched when chosen, switching clears the old text, a failed file can be retried', async () => {
  const clock = fakeClock(), mock = strictAvPlay(clock, {}), loads = [], H = 'https://video.blender.org/'; let deFails = true;
  const cue = t => sub.parseSidecar(`1\n00:00:02,000 --> 00:00:59,000\n${t}`);
  const c = player.createSessionController(mock.av, { policy: { ...player.PROPOSED_POLICY }, scheduler: clock, allowUrl: u => u.startsWith(H),
    loadSidecar: async u => { loads.push(u.split('/').pop()); return u.endsWith('de.vtt') && deFails ? null : cue(u.slice(-6, -4)); } });
  const events = []; c.onEvent(e => { if (e.type === 'subtitle') events.push(e.text); });
  const p = c.start({ stableSourceId: 's', url: H + 'v.mp4', kind: 'vod', startPositionMs: null, externalSubtitle: { url: H + 'en.vtt', language: 'en' },
    moreSubtitles: [{ url: H + 'de.vtt', language: 'de' }, { url: 'https://evil.example/fr.vtt', language: 'fr' }, { url: H + 'it.vtt', language: 'it' }] });
  await run(clock, mock, 5000); assert.equal((await p).ok, true);
  const t = c.tracks().text; assert.deepEqual(t.map(x => x.label), ['en', 'de', 'it'], 'the unapproved file is not offered');
  assert.deepEqual(loads, ['en.vtt']);
  assert.equal(c.selectSubtitle(t[0].index), true); await run(clock, mock, 2000); assert.equal(events.at(-1), 'en');
  assert.equal(c.selectSubtitle(t[2].index), true); assert.equal(events.at(-1), '', 'old language cleared at once');
  await run(clock, mock, 2000); assert.equal(events.at(-1), 'it');
  assert.equal(c.selectSubtitle(t[1].index), true); await run(clock, mock, 2000); assert.equal(events.at(-1), '');
  deFails = false; c.selectSubtitle('off'); c.selectSubtitle(t[1].index); await run(clock, mock, 2000); assert.equal(events.at(-1), 'de');
  assert.deepEqual(loads, ['en.vtt', 'it.vtt', 'de.vtt', 'de.vtt']);
});

test('the quality setting on the real films, through the engine and its real stores: 720p, 1080p, automatic, and a failed 1080p', async () => {
  const pb = await loadTs('src/app/playback.ts'), { createStores } = await loadTs('src/storage/stores.ts'), { MemoryStore } = await loadTs('src/storage/kv.ts');
  const loaded = await svc.loadBundledCatalog({ files: Object.fromEntries(publish(seed).files) }, { allowTestSignature: true, approvedMediaOrigins: new Set(seed.mediaOrigins), sha256: sha256Text });
  const catalog = svc.createCatalogService([loaded.part]), stores = createStores(new MemoryStore());
  // Frame sizes as the TV reported them (2026-12-10); the controller is a stand-in, everything above it is the app's own code.
  const size = { '1080p': { 'Sprite Fright': 804, 'Tears of Steel': 800, 'Sintel': 818, 'Big Buck Bunny': 1080 }, '720p': { 'Sprite Fright': 720, 'Tears of Steel': 534, 'Sintel': 720, 'Big Buck Bunny': 720 } };
  let nowMs = Date.parse('2026-12-10T05:00:00Z'), opens = [], track = [], broken = [], title = '';
  const label = url => { const s = seed.items.find(i => i.title === title).sources.find(x => x.url === url); assert.ok(s, url); return s.quality; };
  const controller = { start: async r => { const q = label(r.url); opens.push(q); if (broken.includes(q)) return { ok: false, failure: 'NATIVE_ERROR', code: 'x' };
      track = [{ type: 'VIDEO', index: 0, extra_info: JSON.stringify({ fourCC: 'H264', Width: '1920', Height: String(size[q][title]), Bit_rate: '3000000' }) }]; return { ok: true, generation: 1 }; },
    onEvent: () => () => {}, state: () => 'idle', videoTrack: () => track, release: async () => 'released' };
  const engine = pb.createPlaybackEngine({ controller, catalog, stores, profileId: () => 'default', mediaOrigins: new Set(seed.mediaOrigins), preflight: { check: async url => ({ ok: true, url, kind: 'file', checkedUris: 1 }) }, nowMs: () => nowMs });
  const play = async cap => {
    await stores.ranking.put('default', { ...(await stores.ranking.get('default')), qualityCap: cap }); opens = [];
    const out = await engine.play(catalog.entries.find(e => e.title === title).workKey, 0); assert.equal(out.kind, 'playing', `${title} ${cap}`);
    await new Promise(r => setTimeout(r, 5)); nowMs += 60000; return opens;
  };
  for (title of ['Sprite Fright', 'Tears of Steel', 'Sintel', 'Big Buck Bunny']) {
    for (const [cap, want] of [[720, '720p'], [1080, '1080p'], [null, '1080p'], [720, '720p'], [720, '720p'], [1080, '1080p']]) assert.deepEqual(await play(cap), [want], `${title} at ${cap ?? 'automatic'}`);
  }
  title = 'Sprite Fright'; broken = ['1080p'];
  assert.deepEqual(await play(1080), ['1080p', '720p'], 'a failing 1080p file falls back');
  assert.deepEqual(await play(1080), ['720p'], 'and is not opened again straight away');
  broken = []; nowMs += 2 * 3600000;
  assert.deepEqual(await play(1080), ['1080p'], 'it returns once healthy');
  // Fallback inside the limit: 480p is the next step down; 1080p is never opened, even when nothing else is left.
  title = 'Big Buck Bunny'; nowMs += 86400000 * 2; size['480p'] = { 'Big Buck Bunny': 480 };
  broken = ['720p']; assert.deepEqual(await play(720), ['720p', '480p']);
  assert.deepEqual(await play(1080), ['1080p'], 'the wider limit opens the better file again');
  broken = ['720p', '480p']; nowMs += 86400000 * 2; opens = [];
  await stores.ranking.put('default', { ...(await stores.ranking.get('default')), qualityCap: 720 });
  const none = await engine.play(catalog.entries.find(e => e.title === title).workKey, 0);
  assert.equal(none.kind, 'unavailable'); assert.equal(none.message, 'ALL_SOURCES_FAILED'); assert.deepEqual(opens.slice().sort(), ['480p', '720p']);
});
