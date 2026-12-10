// DEC-24 prerequisite: redirects, HLS children, credentials, origin validation and revocation are checked
// before a remote URL reaches AVPlay (which ignores CSP/<access>). No request while the gate is closed.
import test from 'node:test';
import assert from 'node:assert/strict';
import { loadTs } from './ts-load.mjs';
const { createMediaPreflight, playlistUris } = await loadTs('src/net/media-preflight.ts');
const { mediaOriginApproved } = await loadTs('src/app/playback.ts');

const A = 'https://media.approved.example', B = 'https://cdn.approved.example', X = 'https://evil.example';
const approved = new Set([A, B]);
function server(routes) {
  const calls = [];
  const fetch = async (url, init) => {
    calls.push({ url, init });
    let r = routes[url]; let final = url, hops = 0;
    while (r && r.redirect) { if (++hops > 5) throw new Error('loop'); final = r.redirect; r = routes[final]; }
    if (!r) return { ok: false, status: 404, url: final, headers: { get: () => null }, text: async () => '' };
    if (r.hang) return new Promise((_, rej) => init.signal.addEventListener('abort', () => rej(new Error('abort'))));
    return { ok: (r.status ?? 200) < 300, status: r.status ?? 200, url: final, headers: { get: n => (r.headers ?? {})[n.toLowerCase()] ?? null }, text: async () => r.body ?? '' };
  };
  return { fetch, calls };
}
const mk = (routes, extra = {}) => { const s = server(routes); return { s, p: createMediaPreflight({ fetch: s.fetch, gateOpen: () => true, allowed: u => mediaOriginApproved(u, approved), revoked: () => false, ...extra }) }; };
const master = `#EXTM3U\n#EXT-X-STREAM-INF:BANDWIDTH=800000\nlow/index.m3u8\n#EXT-X-MEDIA:TYPE=AUDIO,GROUP-ID="a",NAME="sq",URI="${B}/audio/sq.m3u8"\n`;
const media = (seg) => `#EXTM3U\n#EXT-X-TARGETDURATION:6\n#EXT-X-KEY:METHOD=AES-128,URI="key.bin"\n#EXT-X-MAP:URI="init.mp4"\n#EXTINF:6,\n${seg}\n#EXT-X-ENDLIST\n`;

test('gate closed: refused without any request', async () => {
  const { s, p } = mk({}, { gateOpen: () => false });
  assert.deepEqual(await p.check(`${A}/v.mp4`), { ok: false, reason: 'NETWORK_GATE_CLOSED' });
  assert.equal(s.calls.length, 0);
});

test('entry origin, userinfo and revocation checked before fetching', async () => {
  const { s, p } = mk({}, { revoked: u => u === `${A}/gone.mp4` });
  assert.equal((await p.check(`${X}/v.mp4`)).reason, 'ORIGIN');
  assert.equal((await p.check(`https://u:p@media.approved.example/v.mp4`)).reason, 'ORIGIN');
  assert.equal((await p.check(`http://media.approved.example/v.mp4`)).reason, 'ORIGIN');
  assert.equal((await p.check(`${A}/gone.mp4`)).reason, 'REVOKED');
  assert.equal(s.calls.length, 0);
});

test('file: range probe, credentials omitted, final URL after an approved redirect is returned', async () => {
  const { s, p } = mk({ [`${A}/v.mp4`]: { redirect: `${B}/store/v.mp4` }, [`${B}/store/v.mp4`]: { status: 206, headers: { 'content-type': 'video/mp4' } } });
  assert.deepEqual(await p.check(`${A}/v.mp4`), { ok: true, url: `${B}/store/v.mp4`, kind: 'file', checkedUris: 1 });
  assert.equal(s.calls[0].init.credentials, 'omit'); assert.equal(s.calls[0].init.headers.Range, 'bytes=0-0');
});

test('redirect to an unapproved origin or to a revoked URL is refused', async () => {
  const { p } = mk({ [`${A}/v.mp4`]: { redirect: `${X}/v.mp4` }, [`${X}/v.mp4`]: {} });
  assert.equal((await p.check(`${A}/v.mp4`)).reason, 'REDIRECT_ORIGIN');
  const r2 = mk({ [`${A}/w.mp4`]: { redirect: `${B}/w.mp4` }, [`${B}/w.mp4`]: {} }, { revoked: u => u === `${B}/w.mp4` });
  assert.equal((await r2.p.check(`${A}/w.mp4`)).reason, 'REVOKED');
});

test('HLS: master, variant, rendition, key and init map all checked; relative URIs resolved', async () => {
  const routes = { [`${A}/m.m3u8`]: { body: master }, [`${A}/low/index.m3u8`]: { body: media('s1.ts') }, [`${B}/audio/sq.m3u8`]: { body: media(`${B}/audio/a1.aac`) } };
  const r = await mk(routes).p.check(`${A}/m.m3u8`);
  assert.equal(r.ok, true); assert.equal(r.kind, 'hls'); assert.equal(r.checkedUris, 1 + 2 + 3 + 3);
  const bad = { ...routes, [`${A}/low/index.m3u8`]: { body: media(`${X}/s1.ts`) } };
  assert.equal((await mk(bad).p.check(`${A}/m.m3u8`)).reason, 'CHILD_ORIGIN');
  const badKey = { ...routes, [`${A}/low/index.m3u8`]: { body: media('s1.ts').replace('key.bin', `${X}/key`) } };
  assert.equal((await mk(badKey).p.check(`${A}/m.m3u8`)).reason, 'CHILD_ORIGIN');
  const varRedirect = { ...routes, [`${A}/low/index.m3u8`]: { redirect: `${X}/low.m3u8` }, [`${X}/low.m3u8`]: { body: media('s.ts') } };
  assert.equal((await mk(varRedirect).p.check(`${A}/m.m3u8`)).reason, 'REDIRECT_ORIGIN');
});

test('HLS bounds: invalid, oversized, too many URIs or variants, HTTP error and timeout', async () => {
  assert.equal((await mk({ [`${A}/a.m3u8`]: { body: '<html>' } }).p.check(`${A}/a.m3u8`)).reason, 'PLAYLIST_INVALID');
  assert.equal((await mk({ [`${A}/a.m3u8`]: { body: '#EXTM3U\n' + 'x'.repeat(100) } }, { maxPlaylistChars: 50 }).p.check(`${A}/a.m3u8`)).reason, 'PLAYLIST_TOO_LARGE');
  assert.equal((await mk({ [`${A}/a.m3u8`]: { body: '#EXTM3U\na.ts\nb.ts\nc.ts\n' } }, { maxUris: 2 }).p.check(`${A}/a.m3u8`)).reason, 'CHILD_LIMIT');
  const many = '#EXTM3U\n' + Array.from({ length: 3 }, (_, i) => `#EXT-X-STREAM-INF:BANDWIDTH=${i + 1}\nv${i}.m3u8`).join('\n');
  assert.equal((await mk({ [`${A}/a.m3u8`]: { body: many } }, { maxVariants: 2 }).p.check(`${A}/a.m3u8`)).reason, 'CHILD_LIMIT');
  assert.equal((await mk({ [`${A}/a.mp4`]: { status: 403 } }).p.check(`${A}/a.mp4`)).reason, 'HTTP_STATUS');
  assert.equal((await mk({ [`${A}/a.mp4`]: { hang: true } }, { timeoutMs: 20 }).p.check(`${A}/a.mp4`)).reason, 'TIMEOUT');
});

test('errors never carry the URL (Lane B credentials stay out of results)', async () => {
  const r = await mk({}).p.check(`${X}/live/user/secret/1.ts`);
  assert.doesNotMatch(JSON.stringify(r), /secret|user/);
  assert.equal(playlistUris('#EXTM3U\n#EXTINF:1,\nseg.ts', `${A}/x/y.m3u8`).uris[0], `${A}/x/seg.ts`);
});

test('withPreflight: remote URLs refused without a preflight; checked final URL is what the player opens', async () => {
  const { withPreflight } = await loadTs('src/net/media-preflight.ts');
  const opened = []; const ctl = { start: async r => { opened.push(r.url); return { ok: true, generation: 1 }; }, state: () => 'idle' };
  const closed = withPreflight(ctl, null);
  assert.deepEqual(await closed.start({ url: `${A}/v.mp4` }), { ok: false, failure: 'OPEN_FAILED', code: 'preflight:NETWORK_GATE_CLOSED' });
  assert.equal((await closed.start({ url: 'media/clip.mp4' })).ok, true);
  assert.equal((await closed.start({ url: 'file:///opt/usr/apps/x/res/wgt/media/clip.mp4' })).ok, true);
  assert.equal(closed.state(), 'idle');
  const { p } = mk({ [`${A}/v.mp4`]: { redirect: `${B}/v.mp4` }, [`${B}/v.mp4`]: { status: 206 } });
  const open = withPreflight(ctl, p);
  assert.equal((await open.start({ url: `${A}/v.mp4`, kind: 'vod' })).ok, true);
  assert.equal((await open.start({ url: `${X}/v.mp4` })).code, 'preflight:ORIGIN');
  assert.deepEqual(opened, ['media/clip.mp4', 'file:///opt/usr/apps/x/res/wgt/media/clip.mp4', `${B}/v.mp4`]);
});

test('live watchdog: a playlist that later points off-policy stops playback; transient failures do not', async () => {
  const { createLiveWatchdog } = await loadTs('src/net/media-preflight.ts');
  let seg = 's1.ts', down = false;
  const routes = () => ({ [`${A}/live.m3u8`]: down ? { status: 503 } : { body: `#EXTM3U\n#EXTINF:6,\n${seg}\n` } });
  const s = { fetch: async (url, init) => server(routes()).fetch(url, init) };
  const p = createMediaPreflight({ fetch: s.fetch, gateOpen: () => true, allowed: u => mediaOriginApproved(u, approved), revoked: () => false });
  const timers = []; const violations = [];
  const w = createLiveWatchdog({ preflight: p, intervalMs: 1000, onViolation: r => violations.push(r), setTimer: fn => { timers.push(fn); return timers.length; }, clearTimer: () => {} });
  const run = async () => { const fn = timers.shift(); await fn(); for (let i = 0; i < 20; i++) await new Promise(r => setTimeout(r, 0)); };
  w.start(`${A}/live.m3u8`);
  await run(); assert.deepEqual(violations, []); assert.equal(w.active(), true);
  down = true; await run(); assert.deepEqual(violations, [], 'a 503 is stream health, not a policy violation');
  down = false; seg = `${X}/s2.ts`; await run();
  assert.deepEqual(violations, ['CHILD_ORIGIN']); assert.equal(w.active(), false); assert.equal(timers.length, 0, 'no further checks after stopping');
});

test('withPreflight: Back or a newer start during the check cancels the open (TV run 2026-12-10)', async () => {
  const { withPreflight } = await loadTs('src/net/media-preflight.ts');
  const opened = []; const ctl = { start: async r => { opened.push(r.url); return { ok: true, generation: 1 }; } };
  let epoch = 0; const release = [];
  const slow = { check: url => new Promise(r => release.push(() => r({ ok: true, url, kind: 'file', checkedUris: 1 }))) };
  const w = withPreflight(ctl, slow, () => epoch);
  const back = w.start({ url: `${A}/1.mp4` }); epoch++; release[0]();
  assert.deepEqual(await back, { ok: false, failure: 'CANCELLED', code: 'released-during-preflight' });
  const first = w.start({ url: `${A}/2.mp4` }), second = w.start({ url: `${A}/3.mp4` }); release[1](); release[2]();
  assert.equal((await first).failure, 'CANCELLED'); assert.equal((await second).ok, true);
  assert.deepEqual(opened, [`${A}/3.mp4`]);
});

test('file: a placeholder redirect, a server without ranges and a web page are refused; a raw TS channel is not', async () => {
  const mp4 = { 'content-type': 'video/mp4' };
  const one = async (routes, u = `${A}/v.mp4`) => { const r = await mk(routes).p.check(u); return r.ok ? 'ok' : r.reason; };
  assert.equal(await one({ [`${A}/v.mp4`]: { redirect: `${A}/not-available.mp4` }, [`${A}/not-available.mp4`]: { status: 206, headers: mp4 } }), 'REDIRECT_FILE');
  assert.equal(await one({ [`${A}/v.mp4`]: { status: 200, headers: mp4 } }), 'NO_RANGES');
  assert.equal(await one({ [`${A}/v.mp4`]: { status: 206, headers: { 'content-type': 'text/html; charset=utf-8' } } }), 'NOT_MEDIA');
  assert.equal(await one({ [`${A}/v.mp4`]: { status: 206, headers: { 'content-type': 'application/octet-stream' } } }), 'ok');
  assert.equal(await one({ [`${A}/live/1.ts`]: { status: 200, headers: { 'content-type': 'video/mp2t' } } }, `${A}/live/1.ts`), 'ok');
});
