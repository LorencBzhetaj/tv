// LORI Remote, TV side: QR encoder vectors, the relay client's rules with a fake transport, an
// end-to-end run against the real local relay (127.0.0.1, no other network), and bundle checks proving
// the relay client is absent from production and from the default dev build.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import http from 'node:http';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { build } from 'esbuild';
import { loadTs } from './ts-load.mjs';
import { root, stage } from '../scripts/lib.mjs';
import { devStage, remoteRelayOrigin } from '../scripts/build-dev-stage.mjs';

const qr = await loadTs('src/remote/qr.ts');
const rc = await loadTs('src/remote/relay-client.ts');
const wk = await loadTs('src/identity/work-key.ts');
const relayDir = path.resolve(root, '../../services/remote-relay/src');
const relaySchema = await import(pathToFileURL(path.join(relayDir, 'schema.mjs')).href);
const settle = async (n = 10) => { for (let i = 0; i < n; i++) await new Promise(r => setImmediate(r)); };

test('QR: Reed-Solomon and format-information match the published reference vectors', () => {
  // ISO/IEC 18004 worked example "HELLO WORLD", version 1-M (data codewords -> 10 EC codewords).
  assert.deepEqual(qr.reedSolomon([32, 91, 11, 120, 209, 114, 220, 77, 67, 64, 236, 17, 236, 17, 236, 17], 10), [196, 35, 39, 119, 235, 215, 231, 226, 93, 23]);
  assert.equal(qr.formatBits(0).toString(2).padStart(15, '0'), '101010000010010'); // level M, mask 0
  assert.equal(qr.formatBits(5).toString(2).padStart(15, '0'), '100000011001110'); // level M, mask 5
  assert.equal(qr.formatBits(7).toString(2).padStart(15, '0'), '100101010100000'); // level M, mask 7
});

test('QR: structure, format copies and data read-back are consistent for the pairing URL', () => {
  const text = 'https://remote.example/#pair=ABCD2345';
  const m = qr.encodeQr(text);
  assert.equal(m.version, 3); assert.equal(m.size, 29);
  const finder = (r0, c0) => { for (let r = 0; r < 7; r++) for (let c = 0; c < 7; c++) { const d = Math.max(Math.abs(r - 3), Math.abs(c - 3)); assert.equal(m.dark[r0 + r][c0 + c], d !== 2, `finder ${r0},${c0}`); } };
  finder(0, 0); finder(0, m.size - 7); finder(m.size - 7, 0);
  for (let i = 8; i < m.size - 8; i++) { assert.equal(m.dark[6][i], i % 2 === 0); assert.equal(m.dark[i][6], i % 2 === 0); }
  assert.equal(m.dark[m.size - 8][8], true, 'dark module');
  // Both format copies decode to the chosen mask.
  const bit = (r, c) => (m.dark[r][c] ? 1 : 0);
  const a = [0, 1, 2, 3, 4, 5, 7, 8].map(r => bit(r, 8)).concat([bit(8, 7)], [5, 4, 3, 2, 1, 0].map(c => bit(8, c)));
  const b = [0, 1, 2, 3, 4, 5, 6, 7].map(i => bit(8, m.size - 1 - i)).concat([8, 9, 10, 11, 12, 13, 14].map(i => bit(m.size - 15 + i, 8)));
  const word = bits => bits.reduce((acc, v, i) => acc | (v << i), 0);
  assert.equal(word(a), qr.formatBits(m.mask)); assert.equal(word(b), qr.formatBits(m.mask));
  // Unmask and read the data modules back in placement order: identical to the codewords.
  const masks = [(r, c) => (r + c) % 2 === 0, r => r % 2 === 0, (_, c) => c % 3 === 0, (r, c) => (r + c) % 3 === 0, (r, c) => (Math.floor(r / 2) + Math.floor(c / 3)) % 2 === 0, (r, c) => ((r * c) % 2) + ((r * c) % 3) === 0, (r, c) => (((r * c) % 2) + ((r * c) % 3)) % 2 === 0, (r, c) => (((r + c) % 2) + ((r * c) % 3)) % 2 === 0];
  const cws = qr.codewords(new TextEncoder().encode(text), m.version);
  const pos = qr.dataPositions(m.size, m.isFunction);
  assert.ok(pos.length >= cws.length * 8);
  const read = [];
  for (let i = 0; i < cws.length * 8; i++) { const [r, c] = pos[i]; const v = m.dark[r][c] !== masks[m.mask](r, c); if (i % 8 === 0) read.push(0); read[read.length - 1] = (read.at(-1) << 1) | (v ? 1 : 0); }
  assert.deepEqual(read, cws);
  assert.equal(qr.encodeQr('x'.repeat(106)).version, 6);
  assert.throws(() => qr.encodeQr('x'.repeat(107)), /QR_TOO_LONG/);
});

test('command schema matches the relay: same WorkKey rules, no URLs, exact shapes', () => {
  const corpus = ['m:tmdb:1', 's:tmdb:2', 'e:tmdb:5:0:1', 'e:tmdb:5:1:0', 'c:lori:news', 'c:user:s1:ch', 'm:p:lori-local:clip', 'm:tmdb:01', 'm:p:__proto__:x', 'https://a.b/c.mp4', 'c:a', '', 'x:y:z', 'm:p:a:b:c', `m:p:${'a'.repeat(81)}:b`];
  for (const k of corpus) assert.equal(relaySchema.isWorkKey(k), wk.isWorkKey(k), k);
  const msgs = [{ type: 'nav', key: 'home' }, { type: 'nav', key: 'menu' }, { type: 'playback', action: 'seek', seconds: -30 }, { type: 'playback', action: 'seek', seconds: 0 }, { type: 'playback', action: 'ch+' },
    { type: 'search', query: 'Big Buck' }, { type: 'search', query: 'a\nb' }, { type: 'send', workKey: 'm:tmdb:1' }, { type: 'send', workKey: 'https://evil.example/x' }, { type: 'send', workKey: 'm:tmdb:1', url: 'https://x' }];
  for (const x of msgs) assert.equal(rc.parseRelayCommand(x) !== null, relaySchema.validateCommand(x).ok, JSON.stringify(x));
  assert.equal(rc.relayOriginAllowed('https://relay.example'), true);
  assert.equal(rc.relayOriginAllowed('http://127.0.0.1:8787'), true);
  for (const o of ['http://relay.example', 'https://relay.example/', 'https://u:p@relay.example', 'javascript:alert(1)', 'file:///x']) assert.equal(rc.relayOriginAllowed(o), false, o);
  assert.equal(remoteRelayOrigin(''), '');
  assert.throws(() => remoteRelayOrigin('http://192.168.1.10:8787'), /LORI_REMOTE_RELAY/);
});

function fakes({ allowPair = true, allowSend = true, allowSource = true, kids = false, player = false, persist, connectFails = null, cast = null, allowCast = true } = {}) {
  const timers = [], added = [];
  let tvToken = null;
  const calls = [], notices = [], decisions = [], results = [], revoked = [];
  let emit = null;
  const transport = {
    async register() { return { code: 'ABCD2345', codeExpiresAt: 1 }; }, async newCode() { return { code: 'EFGH2345', codeExpiresAt: 2 }; }, async cancelCode() {},
    async connect(on) { if (connectFails) throw new Error(connectFails); emit = on; return () => { emit = null; }; },
    async decide(id, allow) { decisions.push([id, allow]); return true; }, async revoke(id) { revoked.push(id); return 1; },
    async results(id, q, items) { results.push([id, q, items]); }, async logout() {},
    token: () => tvToken ?? 'tv.t1.secret', restore(t) { tvToken = t; },
  };
  let pairAnswer = null;
  const ui = {
    shown: null, showCode(code, qrText) { this.shown = { code, qrText }; }, hideCode() { this.shown = null; },
    confirmPair: () => new Promise(r => { pairAnswer = r; }), confirmSend: async () => allowSend, confirmSource: async (...a) => { calls.push(['confirmSource', ...a]); return allowSource; }, notice: (k, d) => notices.push([k, d]),
  };
  const target = {
    key: a => calls.push(['key', a]), home: () => calls.push(['home']), playerActive: () => player, seek: s => calls.push(['seek', s]),
    search: q => { calls.push(['search', q]); return [{ workKey: 'm:tmdb:1', title: 'Big Buck Bunny', year: 2008, kind: 'movie' }]; },
    lookup: k => (k === 'm:tmdb:1' ? { title: 'Big Buck Bunny' } : null), openWork: k => calls.push(['open', k]), restricted: async () => kids,
    openDetails: k => { calls.push(['details', k]); return k === 'm:tmdb:1'; }, addSource: async req => { added.push(req); return { ok: true }; },
  };
  if (cast) { target.castUrl = async (url, host) => { calls.push(['cast', url, host]); return cast(url); }; ui.confirmCast = async (...a) => { calls.push(['confirmCast', ...a]); return allowCast; }; }
  const client = rc.createRelayClient({ transport, target, ui, relayOrigin: 'https://relay.example', ...(persist ? { persist } : {}), setTimer: (fn, ms) => timers.push([fn, ms]) });
  return { client, ui, calls, notices, decisions, results, revoked, timers, added, transport, fire: (event, data) => emit({ event, data }), answerPair: v => pairAnswer(v), allowPair };
}

test('pairing: code and QR are shown on request, and a phone is accepted only by the on-screen Allow', async () => {
  const f = fakes();
  await f.client.startPairing();
  assert.deepEqual(f.ui.shown, { code: 'ABCD2345', qrText: 'https://relay.example/#pair=ABCD2345' });
  f.fire('command', { sessionId: 's1', id: 1, msg: { type: 'nav', key: 'ok' } });
  await settle();
  assert.equal(f.calls.length, 0, 'unsolicited command from an unknown session is dropped');
  f.fire('pair-request', { sessionId: 's1', deviceName: 'Pixel' });
  await settle();
  assert.equal(f.ui.shown, null, 'code panel closes when the prompt opens');
  f.fire('command', { sessionId: 's1', id: 2, msg: { type: 'nav', key: 'ok' } });
  f.fire('pair-request', { sessionId: 's2', deviceName: 'Intruder' }); // second phone while the prompt is open
  await settle();
  assert.equal(f.calls.length, 0, 'commands are ignored while the TV shows a confirmation');
  assert.deepEqual(f.decisions, [['s2', false]]);
  f.answerPair(true); await settle();
  assert.deepEqual(f.decisions, [['s2', false], ['s1', true]]);
  assert.deepEqual(f.client.sessions(), [{ id: 's1', deviceName: 'Pixel' }]);
  f.fire('command', { sessionId: 's1', id: 3, msg: { type: 'nav', key: 'ok' } }); await settle();
  assert.deepEqual(f.calls, [['key', 'ok']]);
  assert.ok(f.client.dropped() >= 2);
  // Denied phone stays unpaired.
  const g = fakes(); await g.client.startPairing(); g.fire('pair-request', { sessionId: 'x', deviceName: 'P' }); await settle(); g.answerPair(false); await settle();
  assert.deepEqual(g.decisions, [['x', false]]); assert.deepEqual(g.client.sessions(), []);
});

async function paired(opts) { const f = fakes(opts); await f.client.startPairing(); f.fire('pair-request', { sessionId: 's1', deviceName: 'Pixel' }); await settle(); f.answerPair(true); await settle(); return f; }
const cmd = (f, msg) => f.fire('command', { sessionId: 's1', id: 9, msg });

test('commands map to existing remote actions; stop and seek act only while the player is open', async () => {
  const f = await paired();
  for (const key of ['up', 'down', 'left', 'right', 'ok', 'back']) cmd(f, { type: 'nav', key });
  cmd(f, { type: 'nav', key: 'home' });
  for (const action of ['play', 'pause', 'ch+', 'ch-', 'stop']) cmd(f, { type: 'playback', action });
  cmd(f, { type: 'playback', action: 'seek', seconds: 30 });
  cmd(f, { type: 'nav', key: 'menu' }); cmd(f, { type: 'send', workKey: 'https://evil.example/x.mp4' }); cmd(f, { type: 'shell', cmd: 'x' });
  await settle();
  assert.deepEqual(f.calls, [['key', 'up'], ['key', 'down'], ['key', 'left'], ['key', 'right'], ['key', 'ok'], ['key', 'back'], ['home'], ['key', 'play'], ['key', 'pause'], ['key', 'channelUp'], ['key', 'channelDown']]);
  const p = await paired({ player: true });
  cmd(p, { type: 'playback', action: 'stop' }); cmd(p, { type: 'playback', action: 'seek', seconds: -20 }); await settle();
  assert.deepEqual(p.calls, [['key', 'back'], ['seek', -20]]);
});

test('search returns titles to the phone; Send to TV asks first; kids profiles fail closed', async () => {
  const f = await paired();
  cmd(f, { type: 'search', query: 'big buck' }); await settle();
  assert.deepEqual(f.calls, [['search', 'big buck']]);
  assert.deepEqual(f.results, [['s1', 'big buck', [{ workKey: 'm:tmdb:1', title: 'Big Buck Bunny', year: 2008, kind: 'movie' }]]]);
  cmd(f, { type: 'send', workKey: 'm:tmdb:1' }); await settle();
  assert.deepEqual(f.calls.at(-1), ['open', 'm:tmdb:1']);
  cmd(f, { type: 'send', workKey: 'm:tmdb:999' }); await settle();
  assert.deepEqual(f.notices.at(-1), ['unknownItem', undefined]);
  const no = await paired({ allowSend: false });
  cmd(no, { type: 'send', workKey: 'm:tmdb:1' }); await settle();
  assert.equal(no.calls.some(c => c[0] === 'open'), false, 'declined on the TV: nothing opens');
  const kid = await paired({ kids: true });
  cmd(kid, { type: 'search', query: 'big' }); cmd(kid, { type: 'send', workKey: 'm:tmdb:1' }); await settle();
  assert.deepEqual(kid.results, [['s1', 'big', []]]);
  assert.equal(kid.calls.length, 0);
  assert.deepEqual(kid.notices.at(-1), ['restricted', undefined]);
});

test('revocation and reconnects: ended sessions stop at once; unknown live sessions are revoked', async () => {
  const f = await paired();
  f.fire('session-ended', { sessionId: 's1', reason: 'revoked' }); await settle();
  cmd(f, { type: 'nav', key: 'ok' }); await settle();
  assert.equal(f.calls.length, 0);
  f.fire('ready', { tvId: 't', sessions: [{ sessionId: 'ghost', deviceName: 'X', status: 'active' }, { sessionId: 'p', deviceName: 'Y', status: 'pending' }] }); await settle();
  assert.deepEqual(f.revoked, ['ghost']);
  // The pending one (submitted before the stream opened) is prompted once, even if ready repeats it.
  f.fire('ready', { tvId: 't', sessions: [{ sessionId: 'p', deviceName: 'Y', status: 'pending' }] }); await settle();
  f.answerPair(true); await settle();
  assert.deepEqual(f.decisions.at(-1), ['p', true]);
  assert.equal(f.decisions.filter(d => d[0] === 'p').length, 1);
});

test('direct WorkKey navigation: Details open at once; while playing the TV asks first; kids and unknown titles refused', async () => {
  const f = await paired();
  cmd(f, { type: 'open', workKey: 'm:tmdb:1' }); await settle();
  assert.deepEqual(f.calls.at(-1), ['details', 'm:tmdb:1']);
  cmd(f, { type: 'open', workKey: 'm:tmdb:999' }); await settle();
  assert.equal(f.notices.at(-1)[0], 'unknownItem');
  cmd(f, { type: 'open', workKey: 'https://evil.example/x' }); await settle();
  assert.equal(f.calls.filter(c => c[0] === 'details').length, 1, 'URLs never navigate');
  const p = await paired({ player: true, allowSend: false });
  cmd(p, { type: 'open', workKey: 'm:tmdb:1' }); await settle();
  assert.ok(!p.calls.some(c => c[0] === 'details' || (c[0] === 'key' && c[1] === 'back')), 'declined: the player keeps playing');
  const p2 = await paired({ player: true });
  cmd(p2, { type: 'open', workKey: 'm:tmdb:1' }); await settle();
  assert.deepEqual(p2.calls.slice(-2), [['key', 'back'], ['details', 'm:tmdb:1']], 'confirmed: player closes, then Details');
  const k = await paired({ kids: true });
  cmd(k, { type: 'open', workKey: 'm:tmdb:1' }); await settle();
  assert.equal(k.notices.at(-1)[0], 'restricted');
});

test('add source from phone: the TV shows name, kind and host only; saves after its own confirmation; secrets never echoed', async () => {
  const SECRET = 'Pa55-w0rd-Zq9!', LIST = 'https://lists.example/my.m3u?key=plist_ab12cd34ef56';
  const f = await paired();
  cmd(f, { type: 'add-source', kind: 'xtream', name: 'My IPTV', server: 'https://iptv.example', username: 'lori-user', password: SECRET }); await settle();
  assert.deepEqual(f.calls.at(-1), ['confirmSource', 'My IPTV', 'xtream', 'iptv.example', 'Pixel']);
  assert.deepEqual(f.added, [{ type: 'add-source', kind: 'xtream', name: 'My IPTV', server: 'https://iptv.example', username: 'lori-user', password: SECRET }]);
  cmd(f, { type: 'add-source', kind: 'm3u', name: 'Playlist', url: LIST }); await settle();
  assert.deepEqual(f.calls.at(-1), ['confirmSource', 'Playlist', 'm3u', 'lists.example', 'Pixel'], 'no path or query on screen');
  const seen = JSON.stringify([f.notices, f.results, f.calls]);
  assert.ok(!seen.includes(SECRET) && !seen.includes('plist_ab12cd34ef56'), 'secrets appear nowhere but the saved source');
  for (const bad of [{ type: 'add-source', kind: 'm3u', name: 'X', url: 'https://u:p@lists.example/x.m3u' }, { type: 'add-source', kind: 'm3u', name: 'X', url: 'ftp://lists.example/x' },
    { type: 'add-source', kind: 'xtream', name: 'X', server: 'https://iptv.example/path', username: 'u', password: 'p' }, { type: 'add-source', kind: 'jellyfin', name: 'X', url: 'https://a.example' }])
    assert.equal(rc.parseRelayCommand(bad), null, JSON.stringify(bad));
  const no = await paired({ allowSource: false });
  cmd(no, { type: 'add-source', kind: 'm3u', name: 'Playlist', url: LIST }); await settle();
  assert.deepEqual(no.added, [], 'declined on the TV: nothing saved');
  const kids = await paired({ kids: true });
  cmd(kids, { type: 'add-source', kind: 'm3u', name: 'Playlist', url: LIST }); await settle();
  assert.deepEqual(kids.added, []); assert.equal(kids.notices.at(-1)[0], 'restricted');
});

test('LORI Cast URL: SSRF rules, host-only confirmation, media gate decides, kids and disabled builds refuse', async () => {
  const { checkCastUrl } = await loadTs('src/cast/cast-url.ts');
  assert.deepEqual(checkCastUrl('https://media.example/v/master.m3u8?token=abc'), { ok: true, url: 'https://media.example/v/master.m3u8?token=abc', host: 'media.example', format: 'hls' });
  assert.equal(checkCastUrl('https://media.example:443/a.MP4').format, 'mp4');
  const refused = { 'http://media.example/a.mp4': 'SCHEME', 'https://u:p@media.example/a.mp4': 'CREDENTIALS', 'https://media.example:8443/a.mp4': 'PORT',
    'https://127.0.0.1/a.mp4': 'IP_LITERAL', 'https://2130706433/a.mp4': 'IP_LITERAL', 'https://0x7f.1/a.mp4': 'IP_LITERAL', 'https://[::1]/a.mp4': 'IP_LITERAL', 'https://169.254.169.254/latest.mp4': 'IP_LITERAL', 'https://192.168.0.7/a.m3u8': 'IP_LITERAL',
    'https://localhost/a.mp4': 'LOCAL_NAME', 'https://nas.local/a.mp4': 'LOCAL_NAME', 'https://router/a.mp4': 'LOCAL_NAME', 'https://svc.internal/a.mp4': 'LOCAL_NAME', 'https://x.home.arpa/a.mp4': 'LOCAL_NAME',
    'https://www.example.com/watch?v=1': 'FORMAT', 'https://media.example/a.mp4#t=1': 'INVALID', 'javascript:alert(1)': 'SCHEME', 'https://media.example/a b.mp4': 'INVALID' };
  for (const [u, reason] of Object.entries(refused)) assert.deepEqual(checkCastUrl(u), { ok: false, reason }, u);
  assert.equal(checkCastUrl('https://a.example/' + 'x'.repeat(2100) + '.mp4').reason, 'LENGTH');
  const ok = relaySchema.validateCommand({ type: 'cast-url', url: 'https://media.example/a.mp4' });
  assert.equal(ok.ok, true); assert.equal(relaySchema.validateCommand({ type: 'cast-url', url: 'http://media.example/a.mp4' }).ok, false);
  assert.equal(relaySchema.validateCommand({ type: 'cast-url', url: 'https://media.example/a.mp4', extra: 1 }).ok, false);

  const TOKEN = 'tok_9f8e7d', URL1 = `https://media.example/v/master.m3u8?token=${TOKEN}`;
  const f = await paired({ cast: () => ({ ok: true }) });
  cmd(f, { type: 'cast-url', url: URL1 }); await settle();
  assert.deepEqual(f.calls.slice(-2), [['confirmCast', 'media.example', 'Pixel'], ['cast', URL1, 'media.example']]);
  assert.deepEqual(f.notices.at(-1), ['castPlaying', 'media.example']);
  assert.ok(!JSON.stringify(f.notices).includes(TOKEN), 'query (tokens) never shown');
  cmd(f, { type: 'cast-url', url: 'https://192.168.0.7/a.m3u8' }); await settle();
  assert.deepEqual(f.notices.at(-1), ['castRefused', 'IP_LITERAL']); assert.notDeepEqual(f.calls.at(-1)[0], 'confirmCast');
  const gate = await paired({ cast: () => ({ ok: false, error: 'MEDIA_ORIGIN_NOT_APPROVED' }) });
  cmd(gate, { type: 'cast-url', url: 'https://other.example/a.mp4' }); await settle();
  assert.deepEqual(gate.notices.at(-1), ['castRefused', 'MEDIA_ORIGIN_NOT_APPROVED'], 'an origin the build does not approve never plays');
  const declined = await paired({ cast: () => ({ ok: true }), allowCast: false });
  cmd(declined, { type: 'cast-url', url: URL1 }); await settle();
  assert.ok(!declined.calls.some(c => c[0] === 'cast'), 'declined on the TV: nothing plays');
  const kids = await paired({ kids: true, cast: () => ({ ok: true }) });
  cmd(kids, { type: 'cast-url', url: URL1 }); await settle();
  assert.equal(kids.notices.at(-1)[0], 'restricted'); assert.ok(!kids.calls.some(c => c[0] === 'confirmCast'));
  const off = await paired();
  cmd(off, { type: 'cast-url', url: URL1 }); await settle();
  assert.deepEqual(off.notices.at(-1), ['castRefused', 'DISABLED']);
});

test('reconnect: a dropped stream keeps approved phones, retries with backoff, and the next ready reconciles them', async () => {
  const f = await paired();
  f.fire('closed', { reason: 'offline' }); await settle();
  assert.equal(f.notices.at(-1)[0], 'offline'); assert.equal(f.client.sessions().length, 1, 'phone kept');
  assert.equal(f.timers.length, 1); assert.equal(f.timers[0][1], 2000);
  f.fire('closed', { reason: 'offline' }); await settle();
  assert.equal(f.timers.length, 1, 'one pending retry at a time');
  f.timers.shift()[0](); await settle();
  f.fire('ready', { tvId: 't', sessions: [{ sessionId: 's1', deviceName: 'Pixel', status: 'active' }] }); await settle();
  assert.equal(f.notices.at(-1)[0], 'online'); assert.deepEqual(f.revoked, [], 'own phone not revoked after reconnect');
  cmd(f, { type: 'nav', key: 'ok' }); await settle();
  assert.deepEqual(f.calls.at(-1), ['key', 'ok']);
  f.fire('ready', { tvId: 't', sessions: [] }); await settle();
  assert.equal(f.client.sessions().length, 0, 'a session the relay forgot is dropped');
});

test('session recovery and device management: restart resumes saved phones; a refused token clears them; one phone can be disconnected', async () => {
  let saved = null;
  const persist = { load: async () => saved, save: async v => { saved = v; } };
  const f = await paired({ persist });
  assert.deepEqual(saved, { token: 'tv.t1.secret', sessions: [{ id: 's1', deviceName: 'Pixel' }] });
  // App restart: a new client with the same persisted state.
  const g = fakes({ persist });
  assert.equal(await g.client.resume(), 'resumed');
  assert.deepEqual(g.client.sessions(), [{ id: 's1', deviceName: 'Pixel' }]);
  g.fire('ready', { tvId: 't', sessions: [{ sessionId: 's1', deviceName: 'Pixel', status: 'active' }] }); await settle();
  assert.deepEqual(g.revoked, [], 'recovered phone is not treated as unknown');
  g.fire('command', { sessionId: 's1', id: 1, msg: { type: 'nav', key: 'down' } }); await settle();
  assert.deepEqual(g.calls.at(-1), ['key', 'down']);
  assert.equal(await g.client.revoke('s1'), true); assert.deepEqual(g.revoked, ['s1']);
  assert.deepEqual(saved.sessions, [], 'disconnect is remembered');
  const h = fakes({ persist, connectFails: 'RELAY_401' });
  assert.equal(await h.client.resume(), 'expired'); assert.equal(saved, null); assert.equal(h.notices.at(-1)[0], 'expired');
  const none = fakes({ persist });
  assert.equal(await none.client.resume(), 'none');
  void f;
});

/** Minimal EventSource over node:http for the end-to-end test (the TV uses the browser's). */
class NodeEventSource {
  constructor(url) {
    this.onerror = null; this.listeners = new Map();
    this.req = http.get(url, res => {
      if (res.statusCode !== 200) { res.resume(); this.onerror?.(new Error(String(res.statusCode))); return; }
      let buf = ''; res.setEncoding('utf8');
      res.on('data', c => { buf += c; let i; while ((i = buf.indexOf('\n\n')) >= 0) { const block = buf.slice(0, i); buf = buf.slice(i + 2); const ev = /^event: (.+)$/m.exec(block)?.[1]; const data = /^data: (.+)$/m.exec(block)?.[1]; if (ev && data) for (const fn of this.listeners.get(ev) ?? []) fn({ data }); } });
    });
    this.req.on('error', () => {});
  }
  addEventListener(type, fn) { this.listeners.set(type, [...(this.listeners.get(type) ?? []), fn]); }
  close() { this.req.destroy(); }
}

test('end to end against the local relay: pair, confirm, navigate, search, Send to TV, revoke', async () => {
  const { createRelayServer } = await import(pathToFileURL(path.join(relayDir, 'server.mjs')).href);
  const { server } = createRelayServer({ heartbeatMs: 60_000 });
  await new Promise(r => server.listen(0, '127.0.0.1', r));
  const origin = `http://127.0.0.1:${server.address().port}`;
  const timers = [];
  try {
    const transport = rc.createFetchTransport(origin, { fetch: (u, i) => fetch(u, i), EventSource: NodeEventSource, setTimeout: (fn, ms) => timers.push(setTimeout(fn, ms)) });
    const calls = [];
    let shown = null;
    const ui = { showCode: (code, qrText) => { shown = { code, qrText }; }, hideCode: () => { shown = null; }, confirmPair: async () => true, confirmSend: async () => true, notice: () => {} };
    const target = { key: a => calls.push(a), home: () => calls.push('home'), playerActive: () => false, seek: () => {}, search: () => [{ workKey: 'm:tmdb:10378', title: 'Big Buck Bunny', year: 2008, kind: 'movie' }],
      lookup: k => (k === 'm:tmdb:10378' ? { title: 'Big Buck Bunny' } : null), openWork: k => calls.push(`open:${k}`), restricted: async () => false };
    const client = rc.createRelayClient({ transport, target, ui, relayOrigin: origin });
    await client.startPairing();
    assert.match(shown.qrText, new RegExp(`^${origin}/#pair=[A-Z2-9]{8}$`));
    const phone = async (method, p, body, token) => { const r = await fetch(`${origin}/api/v1/phone/${p}`, { method, headers: { 'content-type': 'application/json', ...(token ? { authorization: `Bearer ${token}` } : {}) }, body: body === undefined ? undefined : JSON.stringify(body) }); return { status: r.status, json: await r.json() }; };
    const pair = await phone('POST', 'pair', { code: shown.code, deviceName: 'Pixel' });
    assert.equal(pair.status, 201);
    const token = pair.json.sessionToken;
    for (let i = 0; i < 15 && (await phone('GET', 'session', undefined, token)).json.status !== 'active'; i++) await new Promise(r => setTimeout(r, 150));
    assert.equal((await phone('GET', 'session', undefined, token)).json.status, 'active');
    assert.equal((await phone('POST', 'command', { type: 'nav', key: 'down' }, token)).status, 202);
    assert.equal((await phone('POST', 'command', { type: 'search', query: 'bunny' }, token)).status, 202);
    assert.equal((await phone('POST', 'command', { type: 'send', workKey: 'm:tmdb:10378' }, token)).status, 202);
    assert.equal((await phone('POST', 'command', { type: 'send', workKey: 'https://evil.example/a.mp4' }, token)).status, 400);
    for (let i = 0; i < 50 && calls.length < 2; i++) await new Promise(r => setTimeout(r, 20));
    assert.deepEqual(calls, ['down', 'open:m:tmdb:10378']);
    const results = await phone('GET', 'results', undefined, token);
    assert.deepEqual(results.json, { query: 'bunny', items: [{ workKey: 'm:tmdb:10378', title: 'Big Buck Bunny', year: 2008, kind: 'movie' }] });
    await client.revokeAll();
    assert.equal((await phone('POST', 'command', { type: 'nav', key: 'ok' }, token)).status, 401);
    await client.stop();
  } finally { for (const t of timers) clearTimeout(t); server.closeAllConnections(); await new Promise(r => server.close(r)); }
});

test('bundles: production and the default dev build contain no relay client; the network gate stays closed', async () => {
  const markers = ['stream-ticket', '#pair=', 'RELAY_ORIGIN'];
  for (const dir of [stage, devStage]) {
    const js = await fs.readFile(path.join(dir, 'app.js'), 'utf8');
    for (const m of markers) assert.equal(js.includes(m), false, `${path.basename(dir)} app.js contains ${m}`);
    const xml = await fs.readFile(path.join(dir, 'config.xml'), 'utf8');
    assert.match(xml, /connect-src 'none'/); assert.doesNotMatch(xml, /privilege\/internet|<access/);
  }
  // With the dev flag the client is bundled (it still cannot connect: CSP connect-src 'none').
  const flagged = await build({ entryPoints: [path.join(root, 'src/main-dev.ts')], bundle: true, write: false, format: 'iife', platform: 'browser', target: 'chrome130', minify: true,
    define: { __LORI_BUNDLED_CATALOG__: JSON.stringify('{}'), __LORI_REMOTE_RELAY__: JSON.stringify('https://relay.example') } });
  assert.ok(flagged.outputFiles[0].text.includes('stream-ticket'));
});
