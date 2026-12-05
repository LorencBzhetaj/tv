// Shaka feasibility package (experiments/shaka): the preventive request guard, the synthetic live window,
// and the stage builder's refusals (no unapproved vendor file, no network privilege, no web origin).
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { build } from 'esbuild';
import { root } from '../scripts/lib.mjs';
import { loadTs } from './ts-load.mjs';
const G = await loadTs('../../experiments/shaka/src/request-guard.ts');
const lab = await import('../../../experiments/shaka/build-lab.mjs');

test('guard: exact https origins and listed local schemes only; userinfo, fragments, long URLs refused', () => {
  const g = G.createRequestGuard({ origins: ['https://media.example'], localSchemes: ['file', 'lori-lab'] });
  assert.equal(g.check('https://media.example/a/master.m3u8', 'manifest').ok, true);
  assert.equal(g.check('file:///opt/usr/apps/x/hls/seg.m4s', 'segment').ok, true);
  assert.equal(g.check('lori-lab:live.m3u8', 'manifest').ok, true);
  const reason = (u, k = 'segment') => g.check(u, k).reason;
  assert.equal(reason('https://cdn.media.example/x'), 'ORIGIN', 'no subdomain wildcard');
  assert.equal(reason('https://media.example:8443/x'), 'ORIGIN', 'non-default port is another origin');
  assert.equal(reason('http://media.example/x'), 'SCHEME');
  assert.equal(reason('data:video/mp4;base64,AA'), 'SCHEME');
  assert.equal(reason('https://u:p@media.example/x'), 'USERINFO');
  assert.equal(reason('https://media.example/x#t=1'), 'FRAGMENT');
  assert.equal(reason('https://media.example/' + 'a'.repeat(5000)), 'TOO_LONG');
  assert.equal(reason('not a url'), 'URL_INVALID');
  assert.equal(reason('https://media.example/x', 'cookie'), 'KIND');
  assert.throws(() => G.createRequestGuard({ origins: ['http://media.example'] }), /POLICY_ORIGIN/);
  assert.throws(() => G.createRequestGuard({ origins: ['https://media.example/path'] }), /POLICY_ORIGIN/);
  assert.throws(() => G.createRequestGuard({ origins: [], localSchemes: ['https'] }), /POLICY_SCHEME/);
});

test('fetchChecked: no credentials, redirects refused, byte cap enforced while reading, refused URLs never fetched', async () => {
  const g = G.createRequestGuard({ origins: ['https://media.example'], maxBytes: { manifest: 10 } });
  const calls = [];
  const body = n => new Response(new ReadableStream({ start(c) { for (let i = 0; i < n; i++) c.enqueue(new Uint8Array(4)); c.close(); } }));
  const fake = (res) => async (url, init) => { calls.push([url, init]); return typeof res === 'function' ? res(url) : res; };
  const ok = await g.fetchChecked(fake(body(2)), 'https://media.example/m.m3u8', 'manifest');
  assert.equal(ok.ok, true); assert.equal(ok.data.byteLength, 8);
  const init = calls[0][1];
  assert.equal(init.credentials, 'omit'); assert.equal(init.redirect, 'error'); assert.equal(init.referrerPolicy, 'no-referrer');
  assert.equal((await g.fetchChecked(fake(body(3)), 'https://media.example/m.m3u8', 'manifest')).reason, 'TOO_LARGE', '12 bytes > 10, Content-Length absent');
  const redirected = Object.defineProperty(new Response('x'), 'url', { value: 'https://media.example/other' });
  assert.equal((await g.fetchChecked(fake(redirected), 'https://media.example/m.m3u8', 'manifest')).reason, 'REDIRECT');
  assert.equal((await g.fetchChecked(fake(new Response('x', { status: 403 })), 'https://media.example/m.m3u8', 'manifest')).reason, 'HTTP_403');
  assert.equal((await g.fetchChecked(async () => { throw new TypeError('redirect'); }, 'https://media.example/m.m3u8', 'manifest')).reason, 'NETWORK');
  const before = calls.length;
  assert.equal((await g.fetchChecked(fake(body(1)), 'https://evil.example/m.m3u8', 'manifest')).reason, 'ORIGIN');
  assert.equal(calls.length, before, 'a refused URL is never handed to fetch');
});

test('liveWindow: sliding window, media sequence, discontinuity on loop', () => {
  const segs = ['s0', 's1', 's2', 's3'];
  const w = (nowS) => G.liveWindow({ segments: segs, init: 'init.mp4', durationS: 2, size: 3, startMs: 0, nowMs: nowS * 1000 });
  const a = w(10); // newest complete = floor(10/2)-1 = 4 → window 2..4
  assert.match(a, /#EXT-X-MEDIA-SEQUENCE:2\n/); assert.match(a, /#EXT-X-MAP:URI="init.mp4"/);
  assert.deepEqual(a.split('\n').filter(l => /^s\d$/.test(l)), ['s2', 's3', 's0']);
  assert.equal((a.match(/#EXT-X-DISCONTINUITY\n/g) ?? []).length, 1, 'loop boundary marked');
  assert.doesNotMatch(a, /ENDLIST/, 'live: no end');
  assert.match(w(1), /#EXT-X-MEDIA-SEQUENCE:0\n/);
  assert.throws(() => G.liveWindow({ segments: segs, init: 'i', durationS: 2, size: 2, startMs: 0, nowMs: 0 }), /LIVE_WINDOW/);
});

test('stage builder: refuses without an approved, hash-matching vendor file; no network privilege or web origin', async () => {
  assert.deepEqual(lab.checkVendor(), { ok: false, reason: 'VENDOR_NOT_APPROVED' }, 'lock has no pinned hash until the download is approved');
  assert.equal((await lab.stageLab({ skipMedia: true })).reason, 'VENDOR_NOT_APPROVED');
  assert.doesNotMatch(lab.LAB_CSP, /https?:|\*/, 'CSP lists no web origin or wildcard');
  assert.match(lab.LAB_CSP, /connect-src 'self'/); assert.match(lab.LAB_CSP, /media-src 'self' blob:/);
  const src = fs.readFileSync(path.join(root, '../../experiments/shaka/build-lab.mjs'), 'utf8').split('\n').filter(l => !l.trimStart().startsWith('//')).join('\n');
  assert.doesNotMatch(src, /privilege\/internet|<access/, 'no internet privilege, no <access>');
  assert.notEqual(lab.LAB_ID.pkg, 'LoriDv0001'); assert.notEqual(lab.LAB_ID.pkg, 'O12p0Tvvrb');
  // The lab page bundles (types are checked by esbuild's parser only; tsc covers apps/tv).
  const r = await build({ entryPoints: [path.join(root, '../../experiments/shaka/src/lab.ts')], bundle: true, write: false, platform: 'browser', format: 'iife', target: 'chrome100' });
  const js = r.outputFiles[0].text;
  assert.doesNotMatch(js, /https:\/\/(?!unapproved\.invalid)/, 'no web URL other than the guard probe');
});
