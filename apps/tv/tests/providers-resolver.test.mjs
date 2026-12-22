// Provider contracts, Stremio-compatible add-on client, DEC-28 stream filter, EPG mapping,
// eligibility gate, ranking and the sequential-fallback resolver driving the REAL session
// controller against the strict AVPlay mock. Fixture and mock evidence only.
import test from 'node:test';
import assert from 'node:assert/strict';
import { loadTs, fakeClock } from './ts-load.mjs';
import { strictAvPlay, run } from './avplay-mock.mjs';

const c = await loadTs('src/core/index.ts');
const player = await loadTs('src/player/index.ts');
const enc = o => new TextEncoder().encode(typeof o === 'string' ? o : JSON.stringify(o));

function fixtureTransport(routes) {
  const seen = [];
  return { seen, async get(url, limits) { seen.push(url); const body = routes[url]; if (body === undefined) throw new Error('404'); const bytes = enc(body); if (bytes.byteLength > limits.maxBytes) throw new Error('SIZE_LIMIT'); return bytes; } };
}
const BASE = 'https://addon.example/lori';
const manifest = { id: 'org.example.pd', version: '1.0.0', name: 'Example PD', types: ['movie', 'tv'], resources: ['catalog', { name: 'meta', types: ['movie'], idPrefixes: ['tt'] }, 'stream'],
  catalogs: [{ type: 'movie', id: 'pd', extra: [{ name: 'search' }] }, { type: 'tv', id: 'guide', extra: [{ name: 'date' }] }], behaviorHints: { epgProvider: true } };

test('add-on client: manifest, routes with encoded ids and extras, bounded JSON, no code', async () => {
  const t = fixtureTransport({
    [`${BASE}/manifest.json`]: manifest,
    [`${BASE}/catalog/movie/pd/search=night%20of.json`]: { metas: [{ id: 'tt0063350', type: 'movie', name: 'Night of the Living Dead', poster: 'javascript:alert(1)', releaseInfo: '1968' }, { id: 'bad id', type: 'movie', name: 'x' }] },
    [`${BASE}/meta/movie/tt0063350.json`]: { meta: { id: 'tt0063350', type: 'movie', name: 'Night‮ of', description: '<script>x</script>', cast: ['Duane Jones'], imdbRating: '7.8', videos: [] } },
    [`${BASE}/stream/movie/tt0063350.json`]: { streams: [{ url: 'https://media.example/n.mp4' }] },
  });
  const client = c.createAddonClient({ manifestUrl: `${BASE}/manifest.json`, transport: t });
  const m = await client.manifest();
  assert.equal(m.epgProvider, true);
  assert.equal(await client.supports('meta', 'movie', 'tt0063350'), true);
  assert.equal(await client.supports('meta', 'movie', 'yt:1'), false, 'idPrefixes respected');
  const metas = await client.catalog('movie', 'pd', { search: 'night of' });
  assert.equal(metas.length, 1);
  assert.equal(metas[0].poster, null, 'non-HTTPS artwork dropped');
  const meta = await client.meta('movie', 'tt0063350');
  assert.equal(meta.description, '<script>x</script>', 'kept as inert text, never rendered as HTML');
  assert.doesNotMatch(meta.name, /‮/, 'bidi override stripped');
  assert.equal(meta.imdbRating, 7.8);
  assert.equal((await client.streams('movie', 'tt0063350')).length, 1);
  assert.throws(() => c.addonBase('http://addon.example/manifest.json'), /SCHEME/);
  assert.equal(c.addonBase('http://192.168.0.20:7000/manifest.json', true), 'http://192.168.0.20:7000');
  assert.throws(() => c.addonBase('https://u:p@addon.example/manifest.json'), /INVALID/);
  assert.throws(() => c.routeUrl(BASE, 'stream', 'movie', '../../etc'), /ROUTE/);
  const big = fixtureTransport({ [`${BASE}/manifest.json`]: 'x'.repeat(2097153) });
  await assert.rejects(c.createAddonClient({ manifestUrl: `${BASE}/manifest.json`, transport: big }).manifest(), /SIZE_LIMIT/);
});

test('shared resolver preserves unknown slots, independently ranked candidates and final fallback',async()=>{
  const reviewedPaths=new Map(['a','b','c'].map(id=>[id,{resolver:id==='c'?'separate':'shared',origin:id,cdn:id}]));
  const starts=[];
  const controller={onEvent:()=>()=>{},start:async ({stableSourceId:id})=>{
    starts.push(id);
    return id==='b'?{ok:true,generation:1}:{ok:false,failure:'OPEN_FAILED',code:'preflight:INVALID_MEDIA'};
  }};
  const s=resolverSetup({},['a','unknown','b','c'].map(id=>cand(id,{providerId:id,url:'https://'+id+'.example/movie.mp4'})),
    {deps:{controller,reviewedPaths,budget:{maxAttempts:4,totalMs:45000,midstreamMax:2},gate:()=>({ok:true})}});
  assert.equal((await resolve(s)).stableSourceId,'b');
  assert.deepEqual(starts,['a','unknown','c','b']);
});

test('resolver measures a simulated slow preparation budget and respects cancellation',async()=>{
  for(const cancel of [false,true]){
    let clock=0;
    const starts=[];
    const controller={onEvent:()=>()=>{},start:async ({stableSourceId:id})=>{
      starts.push(id); clock+=16000;
      return {ok:false,failure:cancel?'CANCELLED':'OPEN_FAILED',code:'preflight:TIMEOUT'};
    }};
    const s=resolverSetup({},['a','b','c','d'].map(id=>cand(id)),{deps:{controller,now:()=>clock}});
    const result=await resolve(s);
    assert.equal(result.message,cancel?'CANCELLED':'OFFLINE');
    assert.equal(starts.length,cancel?1:3);
    assert.equal(clock,cancel?16000:48000); // Budget checks occur between attempts.
  }
});

test('resolver diversifies equivalent reviewed paths, expires penalties and keeps shared fallback', async () => {
  const paths = new Map(['a','b','c'].map(id => [id, { resolver: id, origin: id, cdn: id === 'c' ? 'other' : 'common' }]));
  let now = 0;
  const starts = [], fail = new Set(['a']);
  const controller = { onEvent: () => () => {}, start: async ({stableSourceId: id}) => {
    starts.push(id);
    return fail.has(id) ? {ok:false, failure:'NATIVE_ERROR'} : {ok:true, generation:1};
  }};
  const make = quality => resolverSetup({}, ['a','b','c'].map(id => cand(id, {
    url: 'https://' + id + '.example/movie.mp4', qualityLabel: id === 'c' ? quality : '1080p'
  })), {deps:{controller, reviewedPaths:paths, now:()=>now}});
  const s = make('1080p');
  await resolve(s);
  assert.deepEqual(starts.splice(0), ['a','c']);
  fail.clear();
  await resolve(s);
  assert.deepEqual(starts.splice(0), ['c']);
  now += 30001;
  await resolve(s);
  assert.deepEqual(starts.splice(0), ['a']);
  fail.add('a'); fail.add('c');
  await resolve(s);
  assert.deepEqual(starts.splice(0), ['a','c','b']);
  await resolve(make('480p'));
  assert.deepEqual(starts, ['a','b']);
});

test('stream filter (DEC-28, AC-ADD-4): only HTTPS HLS/MP4 on approved origins; externalUrl is handoff', () => {
  const policy = { addonId: 'org.example.pd', lane: 'user', workKey: 'm:tmdb:10331', kind: 'vod', approvedMediaOrigins: new Set(['https://media.example']), approvedSubtitleOrigins: new Set(['https://subs.example']), allowPrivateHttp: false };
  const reason = s => { const r = c.filterStream(s, policy); return r.accept === false ? r.reason : (r.accept ? 'ACCEPT' : 'HANDOFF'); };
  assert.equal(reason({ url: 'https://media.example/a.m3u8', name: '1080p', subtitles: [{ lang: 'en', url: 'https://subs.example/a.vtt' }, { lang: 'sq', url: 'https://evil.example/b.vtt' }] }), 'ACCEPT');
  const ok = c.filterStream({ url: 'https://media.example/a.m3u8', name: 'HD 1080p', subtitles: [{ lang: 'en', url: 'https://subs.example/a.vtt' }, { lang: 'sq', url: 'https://evil.example/b.vtt' }] }, policy);
  assert.equal(ok.candidate.qualityLabel, '1080p');
  assert.deepEqual(ok.candidate.subtitles.map(s => s.language), ['en'], 'subtitles only from approved origins');
  for (const [stream, why] of [
    [{ infoHash: 'abc', fileIdx: 1 }, 'FORBIDDEN_INFOHASH'], [{ nzbUrl: 'https://x/y.nzb' }, 'FORBIDDEN_NZBURL'], [{ ytId: 'abc' }, 'FORBIDDEN_YTID'],
    [{ url: 'https://media.example/a.zip', rarUrls: [] }, 'FORBIDDEN_RARURLS'],
    [{ url: 'https://media.example/a.mp4', behaviorHints: { proxyHeaders: { request: { Referer: 'x' } }, notWebReady: true } }, 'PROXY_HEADERS'],
    [{ url: 'https://media.example/a.mp4', behaviorHints: { notWebReady: true } }, 'NOT_WEB_READY'],
    [{ url: 'http://media.example/a.mp4' }, 'HTTP_PUBLIC_HOST'], [{ url: 'https://other.example/a.mp4' }, 'ORIGIN_NOT_APPROVED'],
    [{ url: 'https://u:p@media.example/a.mp4' }, 'URL_CREDENTIALS'], [{ url: 'https://media.example/a.mkv' }, 'FORMAT_UNKNOWN'], [{ url: 'magnet:?xt=urn:btih:abc' }, 'SCHEME'],
  ]) assert.equal(reason(stream), why, JSON.stringify(stream));
  const h = c.filterStream({ name: 'Plex', externalUrl: 'https://watch.plex.tv/movie/x' }, policy);
  assert.equal(h.handoff.url, 'https://watch.plex.tv/movie/x');
  assert.equal(reason({ externalUrl: 'javascript:alert(1)' }), 'EXTERNAL_URL_INVALID');
  const lan = c.filterStream({ url: 'http://192.168.0.20:8096/v.m3u8' }, { ...policy, approvedMediaOrigins: new Set(['http://192.168.0.20:8096']), allowPrivateHttp: true });
  assert.equal(lan.accept, true, 'private-range HTTP only after acknowledgement');
});

test('EPG mapping: UTC programmes in the 48 h window; invalid times quarantined', () => {
  const now = '2026-12-01T12:00:00.000Z';
  const channels = [{ id: 'ch1', type: 'tv', name: 'News', poster: null, releaseInfo: null, genres: [], description: '', cast: [], imdbRating: null, runtime: null, videos: [
    { id: 'p1', title: 'Now', season: null, episode: null, released: null, startTime: '2026-12-01T11:30:00.000Z', endTime: '2026-12-01T12:30:00.000Z' },
    { id: 'p2', title: 'Bad', season: null, episode: null, released: null, startTime: '2026-12-01T13:00:00.000Z', endTime: '2026-12-01T12:00:00.000Z' },
    { id: 'p3', title: 'Far', season: null, episode: null, released: null, startTime: '2026-12-05T10:00:00.000Z', endTime: '2026-12-05T11:00:00.000Z' },
    { id: 'p4', title: 'Old', season: null, episode: null, released: null, startTime: '2026-11-30T10:00:00.000Z', endTime: '2026-11-30T11:00:00.000Z' } ] }];
  const r = c.guideProgrammes(channels, id => (id === 'ch1' ? 'c:lori-live:ch1' : null), now);
  assert.deepEqual(r.accepted.map(p => p.id), ['p1']);
  assert.deepEqual(r.quarantined.map(q => q.reason), ['END_NOT_AFTER_START']);
});

const descriptor = (over = {}) => ({ id: 'lori-archive', lane: 'catalog', kind: 'addon', contentTypes: ['movie'], capabilities: ['catalog', 'resolve'], formats: ['mp4'], auth: 'none', idTriggers: ['tmdb'], origins: { api: ['https://lori.example'], media: ['https://archive.org'], artwork: [], subtitles: [] }, ...over });
test('provider engine rejects declaration mismatches and missing capabilities (AC-PRV-1, AC-LANE-3)', () => {
  const engine = new c.ProviderEngine();
  const adapter = { catalog: async () => [], resolve: async () => [] };
  engine.register(descriptor(), adapter, descriptor({ capabilities: ['resolve', 'catalog'] }));
  assert.equal(engine.resolvers('m:tmdb:10331').length, 1);
  assert.equal(engine.resolvers('c:lori-live:x').length, 0, 'content type respected');
  assert.throws(() => engine.register(descriptor({ id: 'b' }), adapter, descriptor({ id: 'b', formats: ['hls'] })), /DESCRIPTOR_MISMATCH/);
  assert.throws(() => engine.register(descriptor({ id: 'c', capabilities: ['epg'] }), adapter, descriptor({ id: 'c', capabilities: ['epg'] })), /CAPABILITY_NOT_IMPLEMENTED:epg/);
  assert.equal(c.validateDescriptor(descriptor({ auth: 'user-token' })).ok, false, 'catalog lane may not carry secrets');
  assert.equal(c.validateDescriptor(descriptor({ lane: 'user', auth: 'user-token', origins: { api: ['http://192.168.0.20:8096'], media: [], artwork: [], subtitles: [] } })).ok, true);
  assert.equal(c.validateDescriptor(descriptor({ origins: { api: ['http://public.example'], media: [], artwork: [], subtitles: [] } })).ok, false);
});

const cand = (id, over = {}) => ({ stableSourceId: id, workKey: 'm:tmdb:10331', providerId: 'lori-archive', lane: 'catalog', name: id, url: `https://media.example/${id}.mp4`, format: 'mp4', kind: 'vod', qualityLabel: null, groupLabel: null, audioLanguages: [], subtitles: [], refresh: 'static', credentialRef: null, countryWhitelist: null, catalogSourceId: `src:${id}`, ...over });
function gateCtx(over = {}) {
  return { laneA: id => (id === 'src:revoked' ? { eligible: false, reasons: ['SOURCE_REVOKED'] } : { eligible: true, reasons: [] }),
    userSource: id => (id === 'addon:user1' || id === 'xtream:1' ? { enabled: true, approvedOrigins: new Set(['https://user.example']), allowPrivateHttp: false } : null),
    credentialAvailable: ref => ref === 'cred-aaaaaaaaaaaa', userAddonsAllowed: true,
    revoked: { urls: new Set(['https://user.example/revoked.mp4']), stableIds: new Set() }, countryAlpha3: 'alb', formats: new Set(['hls', 'mp4']), ...over };
}
test('gate: Lane A defers to sourceDecision; Lane B kill switch, credentials, territory, no cross-lane revival', () => {
  const g = (x, o) => { const r = c.gateCandidate(x, gateCtx(o)); return r.ok ? 'OK' : r.reason; };
  assert.equal(g(cand('a')), 'OK');
  assert.equal(g(cand('revoked')), 'SOURCE_REVOKED');
  assert.equal(g(cand('a', { format: 'ts' })), 'FORMAT_UNSUPPORTED', 'TS waits for H10-2');
  const user = cand('u', { lane: 'user', providerId: 'addon:user1', url: 'https://user.example/u.mp4', catalogSourceId: null });
  assert.equal(g(user), 'OK');
  assert.equal(g(user, { userAddonsAllowed: false }), 'USER_ADDONS_DISABLED', 'DEC-32 kill switch');
  assert.equal(g({ ...user, url: 'https://user.example/revoked.mp4' }), 'CROSS_LANE_REVOKED');
  assert.equal(g({ ...user, url: 'https://elsewhere.example/u.mp4' }), 'ORIGIN_NOT_APPROVED');
  assert.equal(g({ ...user, providerId: 'xtream:1', credentialRef: 'cred-missing00000' }), 'CREDENTIAL_MISSING');
  assert.equal(g({ ...user, countryWhitelist: ['deu'] }), 'TERRITORY');
  assert.equal(g({ ...user, countryWhitelist: ['alb'] }, { countryAlpha3: null }), 'TERRITORY', 'unknown country fails closed');
});

test('ranking (AC-RNK-1..3): deterministic order, user preferences, failure demotion', () => {
  const now = Date.parse('2026-12-01T00:00:00Z');
  const base = { prefs: { ...c.DEFAULT_RANKING }, health: new Map(), nowMs: now, preferredAudio: ['sq', 'en'], individualEvidence: new Set(), providerPriority: new Map() };
  const list = [cand('mp4-720', { qualityLabel: '720p' }), cand('hls-1080', { format: 'hls', qualityLabel: '1080p' }), cand('hls-sq', { format: 'hls', audioLanguages: ['sq'] }), cand('user', { lane: 'user', providerId: 'addon:user1' })];
  const ids = r => r.map(x => x.stableSourceId);
  const first = ids(c.rankCandidates(list, base));
  for (let i = 0; i < 100; i++) assert.deepEqual(ids(c.rankCandidates([...list].reverse(), base)), first);
  assert.equal(first[0], 'hls-1080');
  assert.equal(first.at(-1), 'user', 'catalog lane before user lane by default');
  // §7 step 8: the lane preference decides between otherwise-equal candidates; explicit source order (step 3) is stronger.
  const twins = [cand('cat'), cand('mine', { lane: 'user', providerId: 'addon:user1' })];
  assert.equal(ids(c.rankCandidates(twins, base))[0], 'cat');
  assert.equal(ids(c.rankCandidates(twins, { ...base, prefs: { ...base.prefs, preferUserSources: true } }))[0], 'mine');
  assert.equal(ids(c.rankCandidates(list, { ...base, prefs: { ...base.prefs, sourceOrder: ['addon:user1'] } }))[0], 'user', 'explicit source order wins');
  assert.equal(ids(c.rankCandidates(list, { ...base, prefs: { ...base.prefs, qualityCap: 720 } }))[0], 'mp4-720', 'quality cap');
  assert.equal(ids(c.rankCandidates(list, { ...base, prefs: { ...base.prefs, preferredLabels: ['sq'] } }))[0], 'hls-sq');
  const failing = { stableSourceId: 'hls-1080', lastSuccessAt: null, lastFailureAt: null, lastFailureClass: 'STALL', failures: ['2026-11-30T20:00:00Z', '2026-11-30T21:00:00Z', '2026-11-30T22:00:00Z'] };
  assert.equal(ids(c.rankCandidates(list, { ...base, health: new Map([['hls-1080', failing]]) })).at(-1), 'hls-1080', '≥ 3 failures in 24 h demoted');
  const verified = { stableSourceId: 'mp4-720', lastSuccessAt: '2026-11-25T00:00:00Z', lastFailureAt: null, lastFailureClass: null, failures: [] };
  assert.equal(ids(c.rankCandidates(list, { ...base, health: new Map([['mp4-720', verified]]) }))[0], 'mp4-720', 'previously verified first (AC-RES-4)');
});

function resolverSetup(behaviour, candidates, over = {}) {
  const clock = fakeClock();
  const mock = strictAvPlay(clock, behaviour);
  const controller = player.createSessionController(mock.av, { policy: { ...player.PROPOSED_POLICY }, scheduler: clock });
  const statuses = [], healthLog = [];
  const resolver = c.createResolver({
    collect: async () => candidates, gate: x => c.gateCandidate(x, gateCtx(over.gate)), rank: xs => xs,
    controller, health: { success: async id => { healthLog.push(`ok ${id}`); }, failure: async (id, f) => { healthLog.push(`fail ${id} ${f}`); } },
    offers: async () => [{ workKey: 'm:tmdb:10331', appName: 'Tubi', appId: null, url: null, offerType: 'free', sourceRef: 'test' }],
    now: clock.now, onStatus: s => statuses.push(s), ...(over.deps ?? {}),
  });
  return { clock, mock, controller, resolver, statuses, healthLog };
}
async function resolve(s, request = { workKey: 'm:tmdb:10331', kind: 'vod', startPositionMs: null }, ms = 60000) {
  const p = s.resolver.resolve(request);
  await run(s.clock, s.mock, ms);
  return p;
}

test('resolver (AC-RES-2/3/5/6): 404, hang and bad playlist fail in order, the good source plays', async () => {
  const urls = { s1: 'https://media.example/s1.mp4', s2: 'https://media.example/s2.mp4', s3: 'https://media.example/s3.mp4', s4: 'https://media.example/s4.mp4' };
  const s = resolverSetup({ openThrows: u => u === urls.s1, prepare: u => (u === urls.s2 ? 'hang' : u === urls.s3 ? 'error' : 'ready') },
    ['s1', 's2', 's3', 's4'].map(id => cand(id)), {});
  const out = await resolve(s, undefined, 30000);
  assert.equal(out.kind, 'unavailable', 'budget of 3 attempts: s4 is never reached');
  assert.equal(out.message, 'ALL_SOURCES_FAILED');
  assert.deepEqual(out.reasons.map(r => r.code.split(':')[0]), ['OPEN_FAILED', 'PREPARE_TIMEOUT', 'NATIVE_ERROR']);
  assert.equal(out.offers[0].appName, 'Tubi', 'handoff offer on the all-failed screen (AC-HND-3)');
  const two = resolverSetup({ prepare: u => (u === urls.s2 ? 'hang' : 'ready') }, ['s2', 's4'].map(id => cand(id)));
  const ok = await resolve(two);
  assert.deepEqual([ok.kind, ok.stableSourceId, ok.attempt], ['playing', 's4', 2]);
  const trying = two.statuses.filter(x => x.type === 'trying');
  assert.deepEqual(trying.map(t => [t.attempt, t.of, t.name]), [[2, 2, 's4']], 'announced, without URL (AC-RES-6)');
  assert.doesNotMatch(JSON.stringify(two.statuses), /https?:/, 'no URL in any status');
  const log = two.controller.generationLog();
  for (let i = 1; i < log.length; i++) if (log[i].event === 'open') assert.equal(log[i - 1].event, 'native-none', 'release to NONE before every open (AC-REC-5)');
  assert.deepEqual(two.healthLog, ['fail s2 PREPARE_TIMEOUT', 'ok s4']);
});

test('resolver: ineligible sources are never attempted; revoked between collect and attempt is skipped (AC-RES-1, AC-RES-10)', async () => {
  let revokeNow = false;
  const s = resolverSetup({}, [cand('revoked'), cand('late'), cand('good')], { gate: { laneA: id => (id === 'src:revoked' || (revokeNow && id === 'src:late') ? { eligible: false, reasons: ['SOURCE_REVOKED'] } : { eligible: true, reasons: [] }) } });
  revokeNow = true;
  const out = await resolve(s);
  assert.equal(out.stableSourceId, 'good');
  assert.ok(!s.mock.calls.some(x => x.includes('revoked') || x.includes('late')), 'denied sources never reach AVPlay');
});

test('resolver: stuck player stops everything (AC-RES-9); offline stops early (AC-RES-8); no eligible source', async () => {
  const stuck = resolverSetup({ prepare: () => 'hang', closeStuck: true }, [cand('a'), cand('b')]);
  const r1 = await resolve(stuck);
  assert.equal(r1.message, 'PLAYER_STUCK');
  assert.equal(stuck.mock.calls.filter(x => x.startsWith('open')).length, 1);
  const off = resolverSetup({}, [cand('a'), cand('b')], { deps: { isOnline: () => false } });
  assert.equal((await resolve(off)).message, 'OFFLINE');
  assert.equal(off.mock.calls.filter(x => x.startsWith('open')).length, 0);
  const none = resolverSetup({}, [cand('revoked')]);
  const r3 = await resolve(none);
  assert.equal(r3.message, 'NO_ELIGIBLE_SOURCE');
});

test('resolver: midstream failure after the ladder falls back to the next source at position − 10 s', async () => {
  const s = resolverSetup({}, [cand('first'), cand('second')]);
  const out = await resolve(s, undefined, 6000);
  assert.equal(out.stableSourceId, 'first');
  await run(s.clock, s.mock, 60000);
  for (let i = 0; i < 2; i++) { s.mock.emit('onbufferingstart'); await s.clock.advance(31000); await run(s.clock, s.mock, 7000); }
  assert.equal(s.resolver.session().current, 'second', 'fell back after the VOD reopen budget');
  const seeks = s.mock.calls.filter(x => x.startsWith('seek ')).map(x => Number(x.split(' ')[1]));
  assert.ok(seeks.length >= 2 && seeks.every(ms => ms > 0), 'resumed near the last position');
  assert.ok(s.statuses.some(x => x.type === 'trying' && x.name === 'second'));
});

test('ranking (M7 smart quality): a per-profile cap demotes sources above it but never removes them', () => {
  const base = { prefs: { ...c.DEFAULT_RANKING }, health: new Map(), nowMs: Date.parse('2026-12-01T00:00:00Z'), preferredAudio: [], individualEvidence: new Set(), providerPriority: new Map() };
  const list = [cand('q1080', { qualityLabel: '1080p' }), cand('q720', { qualityLabel: '720p' })];
  const ids = r => r.map(x => x.stableSourceId);
  assert.equal(ids(c.rankCandidates(list, base))[0], 'q1080', 'automatic prefers the highest quality');
  const capped = ids(c.rankCandidates(list, { ...base, prefs: { ...base.prefs, qualityCap: 720 } }));
  assert.deepEqual(capped, ['q720', 'q1080'], 'capped: 720p first, 1080p kept as a fallback');
});

test('resolver: after a failure another server is tried before more files on the same one; a silent server is penalised only if another answers', async () => {
  const at = (id, host) => cand(id, { url: `https://${host}/${id}.mp4` });
  const make = results => { const starts = []; const controller = { start: async r => { starts.push(r.stableSourceId); return results[r.stableSourceId] ?? { ok: true, generation: 1 }; }, onEvent: () => () => {} };
    const s = resolverSetup({}, [at('a', 'one.example'), at('b', 'one.example'), at('c', 'two.example')], { deps: { controller } }); return { s, starts }; };
  const silent = { ok: false, failure: 'OPEN_FAILED', code: 'preflight:TIMEOUT' }, broken = { ok: false, failure: 'NATIVE_ERROR', code: 'x' };
  const one = make({ a: silent, c: broken });
  assert.equal((await resolve(one.s)).stableSourceId, 'b'); assert.deepEqual(one.starts, ['a', 'c', 'b']);
  assert.deepEqual(one.s.healthLog, ['fail c NATIVE_ERROR', 'fail a OPEN_FAILED', 'ok b']);
  const all = make({ a: silent, b: silent, c: silent });
  assert.equal((await resolve(all.s)).message, 'OFFLINE'); assert.deepEqual(all.s.healthLog, []);
  const mixed = make({ a: silent, b: silent, c: broken });
  assert.equal((await resolve(mixed.s)).message, 'ALL_SOURCES_FAILED'); assert.equal(mixed.s.healthLog.length, 3);
});
