// DEC-24 networked lab 0.2.0 (PREPARED, not signed or installed): exactly one HTTPS origin on every layer
// (internet privilege, <access> without subdomains, CSP connect-src, the guard), a revocable guard, and the
// refusals the TV rows N3/N4/N5/N9 rely on. Host evidence only; the rows themselves need the TV and approval.
import test from 'node:test';
import assert from 'node:assert/strict';
import path from 'node:path';
import { build } from 'esbuild';
import { root } from '../scripts/lib.mjs';
import { loadTs } from './ts-load.mjs';
const G = await loadTs('../../experiments/shaka/src/request-guard.ts');
const lab = await import('../../../experiments/shaka/build-lab.mjs');
const ORIGIN = 'https://hls-test.onlinemenu.al', PATH = '/phase10a/v1/index.m3u8';

test('netPolicy: one exact https origin on the default port and a plain .m3u8 path; everything else refused', () => {
  const p = lab.netPolicy(ORIGIN, PATH);
  assert.deepEqual(p.privileges, ['http://tizen.org/privilege/internet'], 'internet only');
  assert.equal(p.access, `<access origin="${ORIGIN}" subdomains="false"/>`);
  assert.match(p.csp, new RegExp(`connect-src 'self' ${ORIGIN.replace(/\./g, '\\.')};`));
  assert.equal(p.csp.match(/https:\/\//g).length, 1, 'one web origin in the CSP');
  assert.doesNotMatch(p.csp, /\*|unsafe|http:/);
  for (const bad of ['http://hls-test.onlinemenu.al', 'https://hls-test.onlinemenu.al:8443', 'https://*.onlinemenu.al', 'https://hls-test.onlinemenu.al/', 'https://u:p@hls-test.onlinemenu.al', 'not a url'])
    assert.throws(() => lab.netPolicy(bad, PATH), /NET_ORIGIN/, bad);
  for (const bad of ['phase10a/v1/index.m3u8', '/a/../b.m3u8', '/a//b.m3u8', '/a/b.m3u8?token=x', '/a/b.mp4', 'C:/Program Files/Git/phase10a/v1/index.m3u8'])
    assert.throws(() => lab.netPolicy(ORIGIN, bad), /NET_PATH/, bad);
});

test('networked config.xml: version 0.2.0, the lab identity, exactly one privilege and one <access>', () => {
  const xml = lab.labConfigXml(lab.netPolicy(ORIGIN, PATH));
  assert.match(xml, /version="0\.2\.0"/);
  assert.match(xml, /id="LoriShk001\.LORIShakaLab"/);
  assert.equal(xml.match(/<tizen:privilege /g).length, 1);
  assert.match(xml, /privilege\/internet/);
  assert.equal(xml.match(/<access /g).length, 1);
  assert.match(xml, /subdomains="false"/);
  assert.doesNotMatch(xml, /LoriDv0001|O12p0Tvvrb/, 'never the Dev or production identity');
});

test('networked bundle: the origin is baked in once; the offline bundle has none', async () => {
  const bundle = async net => (await build({ entryPoints: [path.join(root, '../../experiments/shaka/src/lab.ts')], bundle: true, write: false, platform: 'browser', format: 'iife', target: 'chrome100', define: { __LAB_NET__: JSON.stringify(net) } })).outputFiles[0].text;
  const on = await bundle({ origin: ORIGIN, path: PATH }), off = await bundle(null);
  assert.ok(on.includes(ORIGIN)); assert.ok(!off.includes(ORIGIN));
  const webUrls = js => [...new Set(js.match(/https:\/\/[a-z0-9.-]+/g) ?? [])].sort();
  assert.deepEqual(webUrls(on), ['https://example.org', ORIGIN, 'https://other.invalid', 'https://unapproved.invalid'].sort(), 'only the origin and the refusal probes');
});

test('guard as configured for 0.2.0: the origin passes; children elsewhere, redirects, oversize and a revoked origin are refused before fetch', async () => {
  const g = G.createRequestGuard({ origins: [ORIGIN], localSchemes: ['lori-pkg', 'lori-lab'], maxBytes: { manifest: 1024 * 1024 } });
  const calls = [];
  const fake = res => async (u, init) => { calls.push(u); return res; };
  assert.equal(g.check(ORIGIN + PATH, 'manifest').ok, true);
  // N4: a child playlist on another origin.
  assert.equal((await g.fetchChecked(fake(new Response('x')), 'https://other.invalid/v/index.m3u8', 'manifest')).reason, 'ORIGIN');
  assert.equal(calls.length, 0, 'never fetched');
  // N3: a redirect to another host.
  const moved = Object.defineProperty(new Response('x'), 'url', { value: 'https://elsewhere.example/x.m3u8' });
  assert.equal((await g.fetchChecked(fake(moved), ORIGIN + '/redirect', 'manifest')).reason, 'REDIRECT');
  // N5: a manifest over 1 MiB, with and without a truthful Content-Length.
  const big = new Response(new ReadableStream({ start(c) { for (let i = 0; i < 17; i++) c.enqueue(new Uint8Array(64 * 1024)); c.close(); } }));
  assert.equal((await g.fetchChecked(fake(big), ORIGIN + '/big.m3u8', 'manifest')).reason, 'TOO_LARGE');
  assert.equal((await g.fetchChecked(fake(new Response('x', { headers: { 'content-length': String(2 * 1024 * 1024) } })), ORIGIN + '/big.m3u8', 'manifest')).reason, 'TOO_LARGE');
  // N9: revoked at runtime.
  assert.equal(g.revoke(ORIGIN), true);
  const before = calls.length;
  assert.equal((await g.fetchChecked(fake(new Response('x')), ORIGIN + PATH, 'manifest')).reason, 'ORIGIN');
  assert.equal(calls.length, before, 'a revoked origin is never fetched');
  assert.deepEqual(g.origins(), []);
});
