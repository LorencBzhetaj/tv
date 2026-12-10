// Package 3 preparation: Xtream and Jellyfin libraries against FAKE loopback servers. Host tests only:
// no real provider, no Samsung playback, and the app does not connect them while the network is not approved.
import test from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import { loadTs } from './ts-load.mjs';
const { createXtreamLibrary } = await loadTs('src/sources/xtream-library.ts');
const { createJellyfinLibrary, jellyfinQuickConnect } = await loadTs('src/sources/jellyfin-library.ts');
const { createCatalogService } = await loadTs('src/app/catalog-service.ts');
const { gateCandidate } = await loadTs('src/resolver/gate.ts');

async function server(handler, run) {
  const calls = [];
  const s = http.createServer((req, res) => { let body = ''; req.on('data', d => { body += d; }); req.on('end', () => { const u = new URL(req.url, 'http://x'); calls.push({ method: req.method, path: u.pathname, q: u.searchParams, auth: req.headers.authorization ?? null, body });
    const r = handler(calls.at(-1)); res.writeHead(r.status ?? 200, { 'Content-Type': 'application/json' }).end(typeof r.raw === 'string' ? r.raw : JSON.stringify(r.json ?? null)); }); });
  await new Promise(r => s.listen(0, '127.0.0.1', r));
  const origin = `http://127.0.0.1:${s.address().port}`;
  const client = async (url, init = {}) => { const r = await fetch(url, { ...init, redirect: 'error', credentials: 'omit' }); return { status: r.status, text: await r.text() }; };
  try { await run(origin, client, calls); } finally { await new Promise(r => s.close(r)); }
}
const base = (key, x = {}) => ({ workKey: key, kind: 'movie', title: 'Known', titles: { en: 'Known' }, aliases: [], description: '', year: 2000, genres: [], people: [], posterUrl: null, rating: null, availability: 'unavailable', sourceCount: 0, lanes: [], offers: [], series: null, ...x });

const XT = { null: { user_info: { auth: 1, status: 'Active' } }, get_live_categories: [{ category_id: '3', category_name: 'Lajme' }],
  get_live_streams: [{ stream_id: 11, name: 'Kanali 1', category_id: '3', epg_channel_id: 'k1.al', stream_icon: 'javascript:alert(1)' }, { stream_id: 'x', name: 'bad' }, { stream_id: 12, name: '<b>Dy</b>' }],
  get_vod_streams: [{ stream_id: 21, name: 'Known (2000)', container_extension: 'mp4', tmdb: '603' }, { stream_id: 22, name: 'Only MKV', container_extension: 'mkv' }, { stream_id: 23, name: 'Local Film', container_extension: 'mp4' }],
  get_series: [{ series_id: 31, name: 'Show', tmdb: 1399, genre: 'Drama, Komedi', releaseDate: '2011-04-17' }],
  get_series_info: { episodes: { 1: [{ id: '311', episode_num: 1, season: 1, title: 'Pilot', container_extension: 'mp4' }, { id: '312', episode_num: 2, season: 1, container_extension: 'mkv' }] } } };
const xt = (origin, client) => createXtreamLibrary({ sourceId: 'src-xt', name: 'Box', credentialRef: 'cred-1', server: { origin }, credential: { username: 'bob', password: 'hunter2' }, http: client });

test('Xtream: channels, movies and series load; unsafe or incomplete entries are dropped; a known title gains a source', async () => {
  await server(c => ({ json: XT[c.q.get('action')] }), async (origin, client) => {
    const lib = xt(origin, client), r = await lib.load();
    assert.deepEqual(r.channels, [{ id: '11', name: 'Kanali 1', group: 'Lajme', tvgId: 'k1.al', logo: null }, { id: '12', name: 'b Dy /b', group: null, tvgId: null, logo: null }]);
    assert.deepEqual(r.part.entries.map(e => [e.workKey, e.availability]), [['m:tmdb:603', 'playable'], ['m:p:src-xt:22', 'unavailable'], ['m:p:src-xt:23', 'playable'], ['s:tmdb:1399', 'playable']]);
    assert.ok(!JSON.stringify(r).includes('hunter2'), 'no credential in catalog data');
    assert.equal(lib.channelUrl('11'), `${origin}/live/bob/hunter2/11.m3u8`); assert.equal(lib.channelUrl('99'), null);

    const service = createCatalogService([{ id: 'tmdb', entries: [base('m:tmdb:603')], candidates: new Map(), report: [] }]);
    service.attachUser('src-xt', r.part, lib.candidates);
    assert.equal(service.entries.filter(e => e.workKey === 'm:tmdb:603').length, 1, 'one tile');
    assert.deepEqual([service.get('m:tmdb:603').availability, service.get('m:tmdb:603').lanes], ['playable', ['user']]);
    const [c] = service.candidates('m:tmdb:603'); assert.equal(c.url, `${origin}/movie/bob/hunter2/21.mp4`); assert.equal(c.lane, 'user');

    const eps = await lib.episodes('s:tmdb:1399');
    assert.deepEqual(eps.map(e => [e.workKey, e.eligible, e.title]), [['e:tmdb:1399:1:1', true, 'Pilot'], ['e:tmdb:1399:1:2', false, '1x2']]);
    service.addUserEpisodes('src-xt', eps); assert.equal(service.episodesOf('s:tmdb:1399').length, 2);
    assert.equal(service.candidates('e:tmdb:1399:1:1')[0].url, `${origin}/series/bob/hunter2/311.mp4`);

    service.detachUser('src-xt');
    assert.equal(service.get('m:tmdb:603').availability, 'unavailable'); assert.equal(service.get('m:p:src-xt:23'), undefined, 'user-only titles leave with the source');
    assert.equal(service.candidates('m:tmdb:603').length, 0); assert.equal(service.episodesOf('s:tmdb:1399').length, 0);
  });
});

test('Xtream: wrong credentials (HTTP 200, auth 0), a web page and an outage have distinct reasons without the URL', async () => {
  const fail = async (handler, expected) => server(handler, async (origin, client) => { await assert.rejects(xt(origin, client).load(), e => e.reason === expected && !String(e.stack).includes('hunter2')); });
  await fail(() => ({ json: { user_info: { auth: 0 } } }), 'UNAUTHORIZED');
  await fail(() => ({ raw: '<html>login</html>' }), 'INVALID_RESPONSE');
  await fail(() => ({ status: 500 }), 'HTTP_STATUS');
  await assert.rejects(xt('http://127.0.0.1:1', async () => { throw new Error('x hunter2'); }).load(), e => e.reason === 'NETWORK' && !String(e.message).includes('hunter2'));
});

const U = 'a'.repeat(32), id = n => String(n).padStart(32, '0'), TOKEN = 'T'.repeat(32), client = { deviceId: 'lori-1', version: '0.1.0' };
const film = (n, x = {}) => ({ Id: id(n), Type: 'Movie', Name: `Film ${n}`, ProductionYear: 1999, ProviderIds: {}, Genres: ['Dramë'], MediaSources: [{ Id: id(n), Container: 'mov,mp4,m4a', MediaStreams: [{ Type: 'Video', Height: 1080 }, { Type: 'Audio', Language: 'sqi' }, { Type: 'Audio', Language: 'eng' }] }], ...x });

test('Jellyfin: Quick Connect signs in without a password; nothing is accepted before approval or from a bad answer', async () => {
  let approved = false, badUser = false;
  await server(c => c.path === '/QuickConnect/Initiate' ? { json: { Code: '482913', Secret: 'S'.repeat(64) } } : c.path === '/QuickConnect/Connect' ? { json: { Authenticated: approved } }
    : c.path === '/Users/AuthenticateWithQuickConnect' ? { json: { AccessToken: TOKEN, User: { Id: badUser ? '../x' : U } } } : { status: 404 }, async (origin, http, calls) => {
    const q = jellyfinQuickConnect({ origin, client, http }), { code, secret } = await q.begin();
    assert.equal(code, '482913'); assert.equal(await q.poll(secret), null);
    approved = true; assert.deepEqual(await q.poll(secret), { token: TOKEN, userId: U });
    assert.deepEqual([calls[0].method, calls.at(-1).method, JSON.parse(calls.at(-1).body)], ['POST', 'POST', { Secret: secret }]);
    assert.match(calls[0].auth, /^MediaBrowser Client="LORI TV"/); assert.ok(!calls[0].auth.includes('Token'));
    badUser = true; await assert.rejects(q.poll(secret), e => e.reason === 'INVALID_RESPONSE');
  });
});

test('Jellyfin: paged library, direct play only, token in the header for the API and in the media URL only at Play', async () => {
  const items = [film(1, { ProviderIds: { Tmdb: '603' } }), film(2, { MediaSources: [{ Id: id(2), Container: 'mkv' }] }), { Id: id(3), Type: 'Series', Name: 'Serial', ProviderIds: { Tmdb: '1399' } }, { Id: '../evil', Type: 'Movie', Name: 'x' }, film(4)];
  await server(c => {
    const at = Number(c.q.get('startIndex')), n = Number(c.q.get('limit'));
    if (c.path === '/Items') return { json: { Items: items.slice(at, at + n), TotalRecordCount: items.length } };
    if (c.path === `/Shows/${id(3)}/Episodes`) return { json: { Items: [film(5, { ParentIndexNumber: 1, IndexNumber: 1, Name: 'Fillimi' })].slice(at), TotalRecordCount: 1 } };
    return { status: 404 };
  }, async (origin, http, calls) => {
    const lib = createJellyfinLibrary({ sourceId: 'src-jf', name: 'Home', credentialRef: 'cred-2', origin, client, session: { token: TOKEN, userId: U }, http, pageSize: 2 });
    const r = await lib.load();
    assert.equal(calls.length, 3, 'three pages of two'); assert.ok(calls.every(c => c.auth.includes(`Token="${TOKEN}"`) && !c.q.has('ApiKey')));
    assert.deepEqual(r.part.entries.map(e => [e.workKey, e.availability]), [['m:tmdb:603', 'playable'], [`m:p:src-jf:${id(2)}`, 'unavailable'], ['s:tmdb:1399', 'playable'], [`m:p:src-jf:${id(4)}`, 'playable']]);
    assert.match(r.part.report[0], /1 movies use a file type/); assert.ok(!JSON.stringify(r.part.entries).includes(TOKEN));
    const [c] = lib.candidates('m:tmdb:603'), u = new URL(c.url);
    assert.deepEqual([u.origin, u.pathname, u.searchParams.get('static'), u.searchParams.get('ApiKey')], [origin, `/Videos/${id(1)}/stream.mp4`, 'true', TOKEN]);
    assert.deepEqual([c.qualityLabel, c.audioLanguages, c.format], ['1080p', ['sqi', 'eng'], 'mp4']);
    const [ep] = await lib.episodes('s:tmdb:1399'); assert.deepEqual([ep.workKey, ep.eligible, ep.title], ['e:tmdb:1399:1:1', true, 'Fillimi']);
    assert.equal(lib.candidates(ep.workKey).length, 1);
  });
});

test('Jellyfin: an expired token is UNAUTHORIZED, and a server that repeats empty pages cannot loop', async () => {
  const make = (origin, http) => createJellyfinLibrary({ sourceId: 'src-jf', name: 'Home', credentialRef: 'cred-2', origin, client, session: { token: TOKEN, userId: U }, http });
  await server(() => ({ status: 401 }), async (o, h) => { await assert.rejects(make(o, h).load(), e => e.reason === 'UNAUTHORIZED'); });
  await server(() => ({ json: { Items: [], TotalRecordCount: 1e6 } }), async (o, h, calls) => { assert.equal((await make(o, h).load()).part.entries.length, 0); assert.equal(calls.length, 1); });
});

test('gate: a user candidate plays only from an enabled source, its approved origin, and with its credential present', async () => {
  const c = { stableSourceId: 'src-jf:1', workKey: 'm:tmdb:1', providerId: 'src-jf', lane: 'user', name: 'H', url: 'https://jf.example/Videos/1/stream.mp4?static=true', format: 'mp4', kind: 'vod', qualityLabel: null, groupLabel: null, audioLanguages: [], subtitles: [], refresh: 'resolve-again', credentialRef: 'cred-2', countryWhitelist: null, catalogSourceId: null };
  const on = { enabled: true, approvedOrigins: new Set(['https://jf.example']), allowPrivateHttp: false };
  const run = (state, cred = true, x = {}) => { const g = gateCandidate({ ...c, ...x }, { laneA: () => ({ eligible: true, reasons: [] }), userSource: () => state, credentialAvailable: () => cred, userAddonsAllowed: false, revoked: { urls: new Set(), stableIds: new Set() }, countryAlpha3: null, formats: new Set(['mp4']) }); return g.ok ? 'ok' : g.reason; };
  assert.equal(run(on), 'ok'); assert.equal(run(null), 'SOURCE_UNKNOWN'); assert.equal(run({ ...on, enabled: false }), 'SOURCE_DISABLED'); assert.equal(run(on, false), 'CREDENTIAL_MISSING');
  assert.equal(run(on, true, { url: 'https://other.example/a.mp4' }), 'ORIGIN_NOT_APPROVED'); assert.equal(run(on, true, { url: 'http://192.168.1.5/a.mp4' }), 'HTTP_PUBLIC_HOST');
});
