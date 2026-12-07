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
  // A local scheme mapped to package files: the check runs on the lori-pkg URL, the fetch goes to the mapped path.
  const lp = G.createRequestGuard({ origins: [], localSchemes: ['lori-pkg'] });
  const seen = [];
  const r = await lp.fetchChecked(async (u) => { seen.push(u); return body(1); }, 'lori-pkg://pkg/hls/a.m3u8', 'manifest', { resolve: u => 'file:///app/' + new URL(u).pathname.slice(1) });
  assert.equal(r.ok, true); assert.deepEqual(seen, ['file:///app/hls/a.m3u8']);
  assert.equal((await lp.fetchChecked(async () => body(1), 'https://media.example/a', 'manifest', { resolve: () => 'file:///x' })).reason, 'ORIGIN', 'resolve never rescues a refused URL');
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
  // Refusals, checked against throwaway lock files (the real vendor/ is not committed).
  const os = await import('node:os'); const crypto = await import('node:crypto');
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'shaka-lock-'));
  const lock = o => fs.writeFileSync(path.join(tmp, 'vendor.lock.json'), JSON.stringify({ version: '5.3.6', file: 'vendor/s.js', notices: ['vendor/LICENSE'], ...o }));
  try {
    lock({ sha256: '' }); assert.equal(lab.checkVendor(tmp).reason, 'VENDOR_NOT_APPROVED');
    const h = 'a'.repeat(64); lock({ sha256: h }); assert.equal(lab.checkVendor(tmp).reason, 'VENDOR_MISSING');
    fs.mkdirSync(path.join(tmp, 'vendor')); fs.writeFileSync(path.join(tmp, 'vendor/s.js'), 'x');
    assert.equal(lab.checkVendor(tmp).reason, 'VENDOR_HASH_MISMATCH');
    lock({ sha256: crypto.createHash('sha256').update('x').digest('hex') }); assert.equal(lab.checkVendor(tmp).reason, 'VENDOR_NOTICES_MISSING', 'Apache-2.0 notices must ship');
    fs.writeFileSync(path.join(tmp, 'vendor/LICENSE'), 'L'); assert.equal(lab.checkVendor(tmp).ok, true);
  } finally { fs.rmSync(tmp, { recursive: true, force: true }); }
  const realLock = JSON.parse(fs.readFileSync(path.join(root, '../../experiments/shaka/vendor.lock.json'), 'utf8'));
  assert.equal(realLock.version, '5.3.6'); assert.match(realLock.sha256, /^[0-9a-f]{64}$/); assert.match(realLock.tarballIntegrity, /^sha512-/);
  assert.doesNotMatch(lab.LAB_CSP, /https?:|\*/, 'CSP lists no web origin or wildcard');
  assert.match(lab.LAB_CSP, /connect-src 'self'/); assert.match(lab.LAB_CSP, /media-src 'self' blob:/);
  // The offline lab (0.1.0) manifest: no internet privilege, no <access>. The DEC-24 variant is tested in dec24-lab.test.mjs.
  const offline = lab.labConfigXml(null);
  assert.doesNotMatch(offline, /privilege|<access/, 'no privilege, no <access>');
  assert.match(offline, /version="0\.1\.0"/);
  assert.notEqual(lab.LAB_ID.pkg, 'LoriDv0001'); assert.notEqual(lab.LAB_ID.pkg, 'O12p0Tvvrb');
  // The lab page bundles (types are checked by esbuild's parser only; tsc covers apps/tv).
  const r = await build({ entryPoints: [path.join(root, '../../experiments/shaka/src/lab.ts')], bundle: true, write: false, platform: 'browser', format: 'iife', target: 'chrome100' });
  const js = r.outputFiles[0].text;
  // Offline bundle: no origin is configured; the only web URLs are the deliberate refusal targets
  // (SH-11 unapproved.invalid, N4 other.invalid, N6 example.org), which the guard or CSP must block.
  assert.doesNotMatch(js, /https:\/\/(?!(unapproved|other)\.invalid|example\.org\/)/, 'no web URL other than the refusal probes');
});
