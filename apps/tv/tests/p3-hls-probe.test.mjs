// Package 3, W6: HLS addresses without .m3u8. Stub fetch (simulated): no real server.
import test from 'node:test';
import assert from 'node:assert/strict';
import { loadTs } from './ts-load.mjs';
const P = await loadTs('src/net/media-preflight.ts');
const F = await loadTs('src/addons/stream-filter.ts');

const OK = 'https://ok.example';
function fetcher(routes) {
  const log = [];
  const fetch = async (url, init) => {
    const r = routes[url]; log.push({ url, range: init.headers.Range ?? null });
    if (!r) return { ok: false, status: 404, url, headers: { get: () => null }, text: async () => '' };
    let read = false;
    const status = typeof r.status === 'function' ? r.status(init) : r.status ?? 200;
    return { ok: true, status, url: r.final ?? url, headers: { get: n => (n.toLowerCase() === 'content-type' ? r.type : null) }, text: async () => { read = true; log.push({ read: url }); return r.body ?? ''; } };
  };
  return { fetch, log };
}
const pf = routes => { const f = fetcher(routes); return { f, p: P.createMediaPreflight({ fetch: f.fetch, gateOpen: () => true, allowed: u => u.startsWith(OK + '/'), revoked: () => false }) }; };
const LIST = `#EXTM3U\n#EXT-X-STREAM-INF:BANDWIDTH=1\n${OK}/v/720\n`, VAR = `#EXTM3U\n#EXTINF:6,\n${OK}/seg/1.ts\n`;

test('HLS probe: an extension-less authorized address plays only as a fully checked playlist', async () => {
  const { p } = pf({ [`${OK}/live/abc`]: { type: 'application/vnd.apple.mpegurl', body: LIST }, [`${OK}/v/720`]: { type: 'application/x-mpegURL', body: VAR } });
  assert.deepEqual(await p.check(`${OK}/live/abc`, { requireHls: true }), { ok: true, url: `${OK}/live/abc`, kind: 'hls', checkedUris: 3 });
});

test('HLS probe: a non-playlist answer is refused without reading it; children and redirects keep every rule', async () => {
  const a = pf({ [`${OK}/film`]: { type: 'video/mp4' } });
  assert.deepEqual(await a.p.check(`${OK}/film`, { requireHls: true }), { ok: false, reason: 'NOT_HLS' });
  assert.ok(!a.f.log.some(x => x.read), 'body never read');
  const b = pf({ [`${OK}/live/x`]: { type: 'application/vnd.apple.mpegurl', body: `#EXTM3U\n#EXTINF:6,\nhttps://evil.example/s.ts\n` } });
  assert.deepEqual(await b.p.check(`${OK}/live/x`, { requireHls: true }), { ok: false, reason: 'CHILD_ORIGIN' });
  const c = pf({ [`${OK}/live/y`]: { type: 'application/vnd.apple.mpegurl', final: 'https://evil.example/y', body: LIST } });
  assert.deepEqual(await c.p.check(`${OK}/live/y`, { requireHls: true }), { ok: false, reason: 'REDIRECT_ORIGIN' });
  const d = pf({ [`${OK}/live/z`]: { type: 'application/vnd.apple.mpegurl', body: '<html>' } });
  assert.deepEqual(await d.p.check(`${OK}/live/z`, { requireHls: true }), { ok: false, reason: 'PLAYLIST_INVALID' });
});

test('file mode: a playlist that honoured the one-byte range is fetched whole and checked', async () => {
  const { p, f } = pf({ [`${OK}/ch/1`]: { type: 'application/vnd.apple.mpegurl', status: init => (init.headers.Range ? 206 : 200), body: VAR } });
  assert.deepEqual(await p.check(`${OK}/ch/1`), { ok: true, url: `${OK}/ch/1`, kind: 'hls', checkedUris: 2 });
  assert.deepEqual(f.log.filter(x => x.url).map(x => x.range), ['bytes=0-0', null]);
});

test('stream filter: only extension-less or .php/.m3u addresses become probes; other unknown types stay refused', () => {
  const pol = { addonId: 'a', lane: 'user', workKey: 'm:tmdb:1', kind: 'vod', approvedMediaOrigins: new Set([OK]), approvedSubtitleOrigins: new Set(), allowPrivateHttp: false };
  const r = u => F.filterStream({ url: u }, pol);
  assert.deepEqual([r(`${OK}/hls/abc`).candidate.format, r(`${OK}/hls/abc`).candidate.formatProbe], ['hls', true]);
  assert.equal(r(`${OK}/get.php`).candidate.formatProbe, true);
  assert.equal(r(`${OK}/f.mp4`).candidate.formatProbe, undefined);
  assert.deepEqual(r(`${OK}/f.mkv`), { accept: false, reason: 'FORMAT_UNKNOWN' });
  assert.deepEqual(r(`${OK}/page.html`), { accept: false, reason: 'FORMAT_UNKNOWN' });
  assert.deepEqual(r('https://other.example/hls/abc'), { accept: false, reason: 'ORIGIN_NOT_APPROVED' }, 'origin rule first, unchanged');
});

test('the preflight wrapper passes the probe requirement from the request', async () => {
  const { p } = pf({ [`${OK}/film`]: { type: 'video/mp4', status: 206 } });
  const starts = []; const ctl = { start: async r => { starts.push(r.url); return { ok: true, generation: 1 }; } };
  const w = P.withPreflight(ctl, p);
  assert.deepEqual(await w.start({ url: `${OK}/film`, expectHls: true }), { ok: false, failure: 'OPEN_FAILED', code: 'preflight:NOT_HLS' });
  assert.equal((await w.start({ url: `${OK}/film` })).ok, true, 'the same file without the probe flag is a normal file');
  assert.deepEqual(starts, [`${OK}/film`]);
});
