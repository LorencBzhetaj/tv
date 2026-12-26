// B6a: Jellyfin negotiation, conversion fallback, audio, subtitles and sign-out. SIMULATED: the server below answers in
// this process with the shapes of the Jellyfin 12.4 source. No real Jellyfin, no media decoding and no TV is involved.
import test from 'node:test';
import assert from 'node:assert/strict';
import { loadTs, fakeClock } from './ts-load.mjs';
import { strictAvPlay, run } from './avplay-mock.mjs';
const { createSourceConnector } = await loadTs('src/sources/connector.ts');
const { createSourceRegistry } = await loadTs('src/sources/source-registry.ts');
const { createCatalogService } = await loadTs('src/app/catalog-service.ts');
const { createJellyfinLibrary } = await loadTs('src/sources/jellyfin-library.ts');
const { DEVICE_PROFILE, likelyWay } = await loadTs('src/sources/jellyfin-playback.ts');
const { LibraryFailure } = await loadTs('src/sources/user-library.ts');
const { MemoryStore } = await loadTs('src/storage/kv.ts');
const { SessionCredentialStore } = await loadTs('src/storage/credentials.ts');
const { createStores } = await loadTs('src/storage/stores.ts');
const pb = await loadTs('src/app/playback.ts');
const player = await loadTs('src/player/index.ts');
const R = await loadTs('src/resolver/resolver.ts');
const P = await loadTs('src/net/media-preflight.ts');

const health = { failure: async () => {}, success: async () => {}, get: async () => null, map: async () => ({}) };
const ORIGIN = 'https://jf.example', TOKEN = 'T'.repeat(32), USER = 'a'.repeat(32), DEVICE = 'dev1234567890abc', id = n => String(n).padStart(32, '0');
const V = (o = {}) => ({ Type: 'Video', Index: 0, Codec: 'h264', Profile: 'High', Level: 41, BitDepth: 8, Height: 1080, ...o });
const A = (Index, Language, Codec = 'aac', Channels = 2, o = {}) => ({ Type: 'Audio', Index, Language, Codec, Channels, ...o });
const S = (Index, Language, o = {}) => ({ Type: 'Subtitle', Index, Language, Codec: 'subrip', IsTextSubtitleStream: true, ...o });
const src = (n, Container, MediaStreams, o = {}) => ({ Id: id(n), Container, MediaStreams, DefaultAudioStreamIndex: MediaStreams.find(s => s.Type === 'Audio')?.Index, ...o });
const film = (n, title, ...sources) => ({ Id: id(n), Type: 'Movie', Name: title, ProductionYear: 2010, ProviderIds: { Tmdb: String(n) }, MediaSources: sources });
const FULL = { EnableMediaPlayback: true, EnablePlaybackRemuxing: true, EnableAudioPlaybackTranscoding: true, EnableVideoPlaybackTranscoding: true };
const MP4 = film(1, 'Plain', src(1, 'mov,mp4,m4a,3gp,3g2,mj2', [V(), A(1, 'eng')]));
const MKV = film(2, 'Matroska', src(2, 'mkv', [V({ Codec: 'hevc', Profile: 'Main 10', BitDepth: 10 }), A(1, 'eng', 'eac3', 6), A(2, 'alb', 'ac3', 6), S(3, 'eng', { IsForced: true }), S(4, 'eng'), S(5, 'alb'), S(6, 'fre', { Codec: 'pgssub', IsTextSubtitleStream: false })]));

/** Jellyfin's rules in short: original file if the profile takes it, else HLS when the account may convert, else an error. */
function server(o = {}) {
  const st = { items: o.items ?? [MP4, MKV], policy: o.policy ?? FULL, calls: [], token: TOKEN, plays: 0, tweak: null, approved: true };
  const reply = (v, status = 200) => ({ status, text: v === undefined ? '' : JSON.stringify(v) });
  const http = async (url, init = {}) => {
    const u = new URL(url), body = init.body ? JSON.parse(init.body) : null, call = { method: init.method ?? 'GET', path: u.pathname, query: u.search, body, auth: init.headers?.Authorization ?? '' };
    st.calls.push(call);
    if (init.signal?.aborted) throw new Error('aborted');
    const special = await st.hook?.(call, init); if (special) return special;
    if (u.pathname === '/QuickConnect/Initiate') return reply({ Code: '482913', Secret: 'S'.repeat(64) });
    if (u.pathname === '/QuickConnect/Connect') return reply({ Authenticated: st.approved });
    if (u.pathname === '/Users/AuthenticateWithQuickConnect') { st.token = TOKEN; return reply({ AccessToken: TOKEN, User: { Id: USER } }); }
    if (!st.token || !call.auth.includes(st.token)) return reply(undefined, 401);
    if (u.pathname === '/Users/Me') return st.policy ? reply({ Id: USER, Policy: st.policy }) : reply(undefined, 404);
    if (u.pathname === '/Items') return reply({ Items: st.items, TotalRecordCount: st.items.length });
    if (/^\/Shows\/\w+\/Episodes$/.test(u.pathname)) return reply({ Items: st.episodes ?? [], TotalRecordCount: (st.episodes ?? []).length });
    if (u.pathname === '/Sessions/Logout') { st.token = null; return { status: 204, text: '' }; }
    if (u.pathname === '/Videos/ActiveEncodings') return { status: 204, text: '' };
    const m = /^\/Items\/(\w+)\/PlaybackInfo$/.exec(u.pathname);
    if (m) {
      const file = [...st.items, ...(st.episodes ?? [])].find(i => i.Id === m[1])?.MediaSources.find(s => s.Id === body.MediaSourceId);
      if (!file) return reply({ MediaSources: [], ErrorCode: 'NoCompatibleStream' });
      const direct = body.EnableDirectPlay && likelyWay(file, { play: true, remux: false, audio: false, video: false }) === 'direct', session = `session${++st.plays}`;
      const out = { ...file, SupportsDirectPlay: direct, SupportsDirectStream: direct, SupportsTranscoding: true, DefaultAudioStreamIndex: body.AudioStreamIndex ?? file.DefaultAudioStreamIndex,
        MediaStreams: file.MediaStreams.map(s => (s.Type === 'Subtitle' && s.IsTextSubtitleStream ? { ...s, DeliveryMethod: 'External', IsExternalUrl: false, DeliveryUrl: `/Videos/${m[1]}/${file.Id}/Subtitles/${s.Index}/0/Stream.srt?ApiKey=${TOKEN}` } : s)) };
      if (!direct) Object.assign(out, { TranscodingSubProtocol: 'hls', TranscodingContainer: 'ts', TranscodingUrl: `/videos/${m[1].replace(/^(.{8})(.{4})(.{4})(.{4})(.{12})$/, '$1-$2-$3-$4-$5')}/master.m3u8?DeviceId=${DEVICE}&MediaSourceId=${file.Id}&AudioStreamIndex=${out.DefaultAudioStreamIndex}&PlaySessionId=${session}&ApiKey=${TOKEN}` });
      const answer = { MediaSources: [out], PlaySessionId: session };
      return reply(st.tweak?.(answer) ?? answer);
    }
    return reply(undefined, 404);
  };
  const count = p => st.calls.filter(c => p.test(`${c.method} ${c.path}`)).length;
  return { st, http, count };
}
function library(s) {
  return createJellyfinLibrary({ sourceId: 'jf', name: 'Home', credentialRef: 'cred', origin: ORIGIN, client: { deviceId: DEVICE, version: '1' }, session: { token: TOKEN, userId: USER }, http: s.http, conversions: true });
}
const failsWith = (p, reason) => assert.rejects(p, e => e instanceof LibraryFailure || e.reason === reason ? (assert.equal(e.reason, reason), assert.ok(!String(e.stack).includes(TOKEN)), true) : false);
const until = async f => { for (let i = 0; i < 200; i++) { if (f()) return true; await new Promise(r => setTimeout(r, 2)); } return false; };

/** The real connector, resolver, playback engine and session controller; only the server and AVPlay are simulated. */
async function app(o = {}) {
  const s = server(o), kv = new MemoryStore(), credentials = new SessionCredentialStore(), origins = new Set([ORIGIN]);
  const registry = createSourceRegistry({ kv, credentials, networkAllowed: () => true, allowPrivateHttp: () => false, now: () => '2026-12-26T00:00:00Z' });
  const catalog = createCatalogService([]);
  const connector = createSourceConnector({ registry, credentials, kv, http: s.http, catalog, buildOrigins: origins, mediaOrigins: origins, allowPrivateHttp: () => false, nowMs: () => 0, randomId: () => DEVICE, sleep: async () => {}, subtitlePriority: () => ['sq', 'en'] });
  const { source } = await registry.addJellyfin('Home', ORIGIN); await connector.approve(source.id);
  const signIn = async () => { const r = await connector.jellyfinSignIn(source.id, new AbortController().signal); return r.done; };
  assert.equal((await signIn()).ok, true);
  const clock = fakeClock(), mock = strictAvPlay(clock, { ...o.behaviour }), controller = player.createSessionController(mock.av, { scheduler: clock });
  const checked = [];
  const engine = pb.createPlaybackEngine({ controller, catalog, stores: createStores(kv), profileId: () => 'default', nowMs: clock.now, mediaOrigins: origins,
    preflight: { check: async (url, x) => { checked.push({ url, x }); return { ok: true, url, kind: 'file', checkedUris: 1 }; } },
    userSource: x => connector.userSource(x), credentialAvailable: r => connector.credentialAvailable(r), resolveSource: (c, x) => connector.resolve(c, x) });
  const play = async (key, at = 0) => { const p = engine.play(key, at); await run(clock, mock, 6000); return p; };
  return { ...s, kv, credentials, registry, catalog, connector, source, signIn, clock, mock, engine, play, checked };
}

test('B6a formats: only what this TV has played is declared, and the way is chosen from file and account rights', () => {
  const text = JSON.stringify(DEVICE_PROFILE).toLowerCase();
  for (const no of ['mkv', 'hevc', 'av1', 'vp9', 'ac3', 'dts', 'truehd']) assert.ok(!text.includes(no), no);
  assert.ok(DEVICE_PROFILE.MaxStaticBitrate > 8_000_000, 'the server default would convert ordinary films');
  const all = { play: true, remux: true, audio: true, video: true }, none = { play: true, remux: false, audio: false, video: false };
  const way = (c, streams, r) => likelyWay(src(1, c, streams), r);
  assert.equal(way('mp4', [V(), A(1, 'eng')], none), 'direct');
  assert.equal(way('mp4', [{ Type: 'Video', Height: 720 }], none), 'direct', 'an unnamed codec does not rule out MP4');
  assert.equal(way('mkv', [V(), A(1, 'eng')], none), null); assert.equal(way('mkv', [V(), A(1, 'eng')], { ...none, remux: true }), 'server');
  assert.equal(way('mp4', [V(), A(1, 'eng', 'dts')], { ...none, remux: true }), null); assert.equal(way('mp4', [V(), A(1, 'eng', 'dts')], { ...none, audio: true }), 'server');
  for (const bad of [{ Codec: 'hevc' }, { BitDepth: 10 }, { Level: 52 }]) { assert.equal(way('mp4', [V(bad), A(1, 'eng')], { ...all, video: false }), null); assert.equal(way('mp4', [V(bad), A(1, 'eng')], all), 'server'); }
  assert.equal(way('mp4', [V()], { ...all, play: false }), null);
});

test('B6a discovery: films and episodes of other formats are offered only when the account may convert them', async () => {
  const s = server(), lib = library(s), show = { Id: id(50), Type: 'Series', Name: 'Show', ProviderIds: { Tmdb: '50' } };
  s.st.items = [MP4, MKV, show]; s.st.episodes = [{ Id: id(51), ParentIndexNumber: 1, IndexNumber: 1, Name: 'One', MediaSources: [src(51, 'mkv', [V(), A(1, 'eng')])] }];
  let { part } = await lib.load(); assert.deepEqual(part.entries.map(e => e.availability), ['playable', 'playable', 'playable']); assert.deepEqual(part.report, []);
  const [ep] = await lib.episodes('s:tmdb:50'); assert.equal(ep.eligible, true);
  assert.equal((await lib.resolve(lib.candidates(ep.workKey)[0])).format, 'hls');
  assert.deepEqual(lib.candidates('m:tmdb:1').map(c => [c.format, !!c.converted]), [['mp4', false], ['hls', true]]);
  assert.deepEqual(lib.candidates('m:tmdb:2').map(c => c.format), ['hls']); assert.ok(!lib.candidates('m:tmdb:2')[0].url.includes(TOKEN));
  for (const policy of [{ EnableMediaPlayback: true }, null]) {
    s.st.policy = policy; ({ part } = await lib.load());
    assert.notEqual(part.entries[1].availability, 'playable'); assert.match(part.report[0], /^1 movies .* may not convert/);
    assert.equal(lib.candidates('m:tmdb:1').length, 1); assert.equal((await lib.episodes('s:tmdb:50'))[0].eligible, false);
  }
});

test('B6a negotiation: direct file, converted stream, audio track, text subtitles; the request says exactly what is wanted', async () => {
  const s = server(), lib = library(s); await lib.load();
  const direct = await lib.resolve(lib.candidates('m:tmdb:1')[0]);
  assert.equal(direct.format, 'mp4'); assert.equal(direct.converted, undefined); assert.equal(direct.release, undefined); assert.equal(new URL(direct.url).searchParams.get('static'), 'true');
  const b = s.st.calls.at(-1).body; assert.equal(b.MediaSourceId, id(1)); assert.equal(b.SubtitleStreamIndex, -1); assert.equal(b.EnableDirectPlay, true); assert.equal('AudioStreamIndex' in b, false);
  const same = await lib.resolve(lib.candidates('m:tmdb:1')[1]); assert.equal(s.st.calls.at(-1).body.EnableDirectPlay, false); assert.equal(same.format, 'hls');
  const [c] = lib.candidates('m:tmdb:2'), got = await lib.resolve(c, { audioIndex: 2 });
  assert.equal(new URL(got.url).searchParams.get('AudioStreamIndex'), '2'); assert.deepEqual(got.audioChoices, [{ index: 2, label: 'alb' }, { index: 1, label: 'eng' }]);
  assert.deepEqual(got.subtitles.map(x => [x.language, x.format, /Subtitles\/(\d+)/.exec(x.url)[1]]), [['eng', 'srt', '4'], ['alb', 'srt', '5'], ['eng', 'srt', '3']], 'pictures left out, forced last');
  got.release(); got.release(); assert.equal(s.count(/^DELETE \/Videos\/ActiveEncodings$/), 1); assert.match(s.st.calls.at(-1).query, /playSessionId=session3/);
  assert.ok(!s.st.calls.some(x => x.query.includes(TOKEN)), 'API calls carry the login in a header only');
});

test('B6a invalid answers: another server, file, item, path or login is refused, and errors are named without secrets', async () => {
  const s = server(), lib = library(s); await lib.load(); const [c] = lib.candidates('m:tmdb:2');
  const url = f => a => { const m = a.MediaSources[0]; m.TranscodingUrl = f(m.TranscodingUrl); return a; };
  for (const f of [u => `https://evil.example${u}`, u => `//evil.example${u}`, u => u.replace('master.m3u8', '../../System/Info'), u => u.replace(/^\/videos\/[^/]+/, `/videos/${id(9)}`), u => u.replace(`MediaSourceId=${id(2)}`, `MediaSourceId=${id(9)}`),
    u => u.replace(TOKEN, 'X'.repeat(32)), u => u.replace(/&ApiKey=.*/, ''), u => `${u}&api_key=other`, () => 7, () => 'x'.repeat(5000)]) { s.st.tweak = url(f); await failsWith(lib.resolve(c), 'INVALID_RESPONSE'); }
  s.st.tweak = a => ({ ...a, MediaSources: [{ ...a.MediaSources[0], Id: id(9) }] }); await failsWith(lib.resolve(c), 'INVALID_RESPONSE');
  for (const [code, reason] of [['NotAllowed', 'NOT_ALLOWED'], ['NoCompatibleStream', 'NO_COMPATIBLE_STREAM'], ['RateLimitExceeded', 'RATE_LIMITED']]) { s.st.tweak = () => ({ MediaSources: [], ErrorCode: code }); await failsWith(lib.resolve(c), reason); }
  s.st.tweak = a => { delete a.MediaSources[0].TranscodingUrl; return a; }; await failsWith(lib.resolve(c), 'NO_COMPATIBLE_STREAM');
  s.st.tweak = a => { const t = a.MediaSources[0].MediaStreams.filter(x => x.Type === 'Subtitle'); t[0].DeliveryUrl = `https://evil.example/a.srt?ApiKey=${TOKEN}`; t[1].DeliveryUrl = t[1].DeliveryUrl.replace(id(2), id(9)); t[2].IsExternalUrl = true; return a; };
  assert.deepEqual((await lib.resolve(c)).subtitles, [], 'a subtitle address elsewhere is dropped, the film still plays');
  s.st.tweak = null; s.st.hook = c2 => (c2.path.endsWith('PlaybackInfo') ? { status: 200, text: '<html>' } : null); await failsWith(lib.resolve(c), 'INVALID_RESPONSE');
  s.st.hook = c2 => (c2.path.endsWith('PlaybackInfo') ? { status: 500, text: '' } : null); await failsWith(lib.resolve(c), 'HTTP_STATUS');
  s.st.hook = null; s.st.token = null; await failsWith(lib.resolve(c), 'UNAUTHORIZED'); assert.deepEqual(lib.candidates('m:tmdb:2'), []);
});

test('B6a playback: Play alone picks the original file; when it fails the server version follows, with its own limits', async () => {
  const s = await app({ behaviour: { openThrows: u => u.includes('static=true') } });
  const r = await s.play('m:tmdb:1'); assert.equal(r.kind, 'playing');
  assert.equal(s.checked[0].x.longPlaylist, false); assert.equal(s.checked[1].x.longPlaylist, true); assert.match(s.mock.url(), /master\.m3u8/);
  assert.equal(s.count(/PlaybackInfo$/), 2, 'asked once per attempt');
  const stop = s.engine.stop(); await run(s.clock, s.mock, 1000); await stop; await until(() => s.count(/^DELETE/) === 1); assert.equal(s.count(/^DELETE/), 1, 'the conversion is freed on Back');
  const plain = await app(); assert.equal((await plain.play('m:tmdb:1')).kind, 'playing'); assert.match(plain.mock.url(), /static=true/); assert.equal(plain.count(/PlaybackInfo$/), 1);
});

test('B6a audio and subtitles: a converted stream lists every track; another one restarts the same file with it', async () => {
  const s = await app(); assert.equal((await s.play('m:tmdb:2')).kind, 'playing');
  assert.deepEqual(s.engine.tracks().audio.map(a => a.label), ['eng', 'alb']);
  assert.equal(s.engine.selectAudio(1), true, 'already playing'); assert.equal(s.engine.selectAudio(99), false);
  assert.equal(s.engine.selectAudio(2), 'restart');
  assert.equal((await s.play('m:tmdb:2', 60000)).kind, 'playing');
  assert.equal(new URL(s.mock.url()).searchParams.get('AudioStreamIndex'), '2'); assert.deepEqual(s.engine.tracks().audio.map(a => a.label), ['alb', 'eng']); assert.ok(s.mock.calls.some(c => c === 'seek 60000'));
  await until(() => s.count(/^DELETE/) === 1); assert.match(s.st.calls.find(c => c.method === 'DELETE').query, /session1/, 'only the replaced stream is freed');
  const got = await s.connector.resolve(s.catalog.candidates('m:tmdb:2')[0]); assert.deepEqual(got.subtitles.map(x => x.language), ['alb', 'eng', 'eng'], 'the owner’s language first');
  const stop = s.engine.stop(); await run(s.clock, s.mock, 1000); await stop;
  await s.play('m:tmdb:2'); assert.equal(new URL(s.mock.url()).searchParams.get('AudioStreamIndex'), '1', 'the choice ends with the title');
});

test('B6a recovery: a server that refuses hands over to another source; an ended login disconnects and asks for sign-in', async () => {
  const s = await app(), other = { ...s.catalog.candidates('m:tmdb:2')[0], stableSourceId: 'z', providerId: 'z', url: `${ORIGIN}/z.mp4`, upstream: undefined, converted: undefined, format: 'mp4', refresh: 'static' };
  const deps = extra => ({ health, now: () => Date.now(), collect: x => extra.candidates(x), gate: () => ({ ok: true }), rank: c => c, ...extra });
  const go = async (refresh, list) => { const opened = []; const r = await R.createResolver(deps({ candidates: async () => list, refresh, controller: { onEvent: () => () => {}, start: async q => { opened.push(q.stableSourceId); return { ok: true }; } } })).resolve({ workKey: 'm:tmdb:2', kind: 'vod', startPositionMs: null }); return { r, opened }; };
  const mine = s.catalog.candidates('m:tmdb:2')[0], twin = { ...mine, stableSourceId: 'twin' };
  s.st.tweak = () => ({ MediaSources: [], ErrorCode: 'NoCompatibleStream' });
  let x = await go((c, o) => s.connector.resolve(c, o), [mine, other]); assert.deepEqual(x.opened, ['z']);
  s.st.token = null; const asked = s.count(/PlaybackInfo$/);
  x = await go((c, o) => s.connector.resolve(c, o), [mine, twin, other]); assert.deepEqual(x.opened, ['z']); assert.equal(s.count(/PlaybackInfo$/), asked + 1, 'the same server is not asked twice after a refused login');
  const status = await s.connector.status(s.source); assert.equal(status, 'failed'); assert.deepEqual(s.catalog.candidates('m:tmdb:2'), []);
  assert.equal((await s.connector.connectAll())[s.source.id], 'failed', 'no automatic retry with a dead login');
  assert.equal((await s.signIn()).ok, true); assert.equal(await s.connector.status(s.source), 'connected');
});

test('B6a time limit and cancellation: a silent server ends on time with its request aborted; Back frees a late answer', async t => {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  const s = server(), lib = library(s); await lib.load(); const [c] = lib.candidates('m:tmdb:2'); let aborted = 0;
  s.st.hook = (call, init) => (call.path.endsWith('PlaybackInfo') ? new Promise((_, no) => init.signal.addEventListener('abort', () => { aborted++; no(new Error('aborted')); })) : null);
  const resolver = R.createResolver({ health, now: () => Date.now(), collect: async () => [c], gate: () => ({ ok: true }), rank: x => x, refresh: (x, o) => lib.resolve(x, o), controller: { onEvent: () => () => {}, start: async () => assert.fail('nothing to open') } });
  const p = resolver.resolve({ workKey: 'm:tmdb:2', kind: 'vod', startPositionMs: null });
  for (let i = 0; i < 20; i++) await Promise.resolve(); await new Promise(r => setImmediate(r)); t.mock.timers.tick(R.REFRESH_LIMIT_MS + 1);
  const r = await p; assert.equal(r.kind, 'unavailable'); assert.equal(r.reasons[0].code, 'RESOLVE_FAILED:TIMEOUT'); assert.equal(aborted, 1);
  t.mock.timers.reset();
  const a = await app(); let open; a.st.hook = async call => { if (call.path.endsWith('PlaybackInfo')) await new Promise(ok => { open = ok; }); return null; };
  const playing = a.engine.play('m:tmdb:2', 0); await until(() => open); const stop = a.engine.stop(); open(); await run(a.clock, a.mock, 1000); await stop;
  assert.equal((await playing).message, 'CANCELLED'); assert.equal(await until(() => a.count(/^DELETE/) === 1), true); assert.equal(a.mock.url(), null, 'nothing opened');
});

test('B6a sign-out: the login goes from the TV first and ends on the server; an unreachable server is reported', async () => {
  const s = await app(), secret = async () => (await s.credentials.get(s.source.credentialRef)) ?? '';
  let during; s.st.hook = async call => { if (call.path === '/Sessions/Logout') during = await secret(); return null; };
  assert.equal(await s.connector.signOut(s.source.id), true); assert.equal(s.count(/^POST \/Sessions\/Logout$/), 1); assert.ok(!during.includes(TOKEN)); assert.equal(s.st.token, null);
  assert.equal(await s.connector.status(s.source), 'needs-sign-in'); assert.deepEqual(s.catalog.candidates('m:tmdb:1'), []);
  assert.equal(await s.connector.signOut(s.source.id), true); assert.equal(s.count(/Logout$/), 1, 'nothing left to end');
  await s.signIn(); s.connector.disconnect(s.source.id); assert.equal(await s.connector.signOut(s.source.id), true); assert.equal(s.count(/Logout$/), 2, 'also when not connected');
  await s.signIn(); s.st.hook = call => { if (call.path === '/Sessions/Logout') throw new LibraryFailure('NETWORK'); return null; };
  assert.equal(await s.connector.signOut(s.source.id), false); assert.ok(!(await secret()).includes(TOKEN));
  s.st.hook = null; await s.signIn(); await s.connector.revoke(s.source.id); assert.equal(s.count(/Logout$/), 4, 'removing the source ends the session too');
});

test('B6a credentials: the login reaches only its own server and never the stored data or the reasons', async () => {
  const s = await app({ behaviour: { openThrows: () => true } }); const r = await s.play('m:tmdb:1');
  assert.equal(r.kind, 'unavailable'); assert.ok(!JSON.stringify(r).includes(TOKEN));
  for (const k of await s.kv.keys('')) assert.ok(!JSON.stringify(await s.kv.get(k)).includes(TOKEN), k);
  assert.ok(s.checked.every(c => new URL(c.url).origin === ORIGIN));
});

test('B6a playlist size: a long film from the server fits its own bounded limit; the ordinary limit is unchanged', async () => {
  const list = n => '#EXTM3U\n' + Array.from({ length: n }, (_, i) => `#EXTINF:6,\nmain/${i}.ts?${'q'.repeat(700)}`).join('\n') + '\n#EXT-X-ENDLIST\n';
  const check = (n, x) => P.createMediaPreflight({ gateOpen: () => true, allowed: u => u.startsWith(ORIGIN), revoked: () => false,
    fetch: async url => ({ ok: true, status: 200, url, headers: { get: k => (k === 'content-type' ? 'application/vnd.apple.mpegurl' : null) }, text: async () => list(n) }) }).check(`${ORIGIN}/videos/1/master.m3u8`, x);
  assert.equal((await check(1800, { longPlaylist: true })).ok, true, 'three hours'); assert.equal((await check(1800)).reason, 'PLAYLIST_TOO_LARGE');
  assert.equal((await check(4900, { longPlaylist: true })).ok, true); assert.equal((await check(6500, { longPlaylist: true })).reason, 'PLAYLIST_TOO_LARGE');
});
