// Fetch transport for the dynamic catalog (DEC-24 prerequisite, NOT wired): closed gate makes no
// request; pinned origin; fixed path shapes; no credentials, redirects or referrer; timeout; JSON only;
// bounded body; codes without URLs. End-to-end over loopback against the real catalog API (fake TMDB).
import test from 'node:test';
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { loadTs, fakeClock } from './ts-load.mjs';
import { createCatalogApi } from '../../../services/catalog-api/src/api.mjs';
import { openBoundedCache } from '../../../services/catalog-api/src/bounded-cache.mjs';
import { createSigner } from '../../../services/catalog-api/src/signer.mjs';
import { serve } from '../../../services/catalog-api/src/server.mjs';
import { fakeTmdb, fakeImages, clock } from '../../../services/catalog-api/tests/fake-tmdb.mjs';
const { createCatalogTransport } = await loadTs('src/content/catalog-transport.ts');
const { createCatalogClient } = await loadTs('src/content/catalog-client.ts');
const trustTs = await loadTs('src/content/catalog-trust.ts');
const { MemoryStore } = await loadTs('src/storage/kv.ts');

const ORIGIN = 'https://catalog.test';
function fakeFetch(respond = () => ({})) {
  const calls = [];
  const fetch = async (url, init) => {
    calls.push({ url, init });
    const r = await respond(url, init);
    if (r instanceof Error) throw r;
    const headers = { 'content-type': 'application/json; charset=utf-8', ...(r.headers ?? {}) };
    return { status: r.status ?? 200, url: r.url ?? url, headers: { get: n => headers[n.toLowerCase()] ?? null }, text: async () => r.body ?? '{"schema":1}' };
  };
  return { fetch, calls };
}
const failure = code => e => e.code === code && !String(e.message).includes('catalog.test');

test('gate closed: no request is ever made', async () => {
  const f = fakeFetch();
  const t = createCatalogTransport({ origin: ORIGIN, fetch: f.fetch, gateOpen: () => false });
  await assert.rejects(t.get('/v1/rows'), failure('NETWORK_GATE_CLOSED'));
  assert.equal(f.calls.length, 0);
});

test('requests: pinned origin, GET, no credentials, redirects refused, no referrer, JSON accepted', async () => {
  const f = fakeFetch();
  const t = createCatalogTransport({ origin: ORIGIN, fetch: f.fetch, gateOpen: () => true });
  assert.deepEqual(await t.get("/v1/search?q=it's%20(1999)&cursor=2"), { status: 200, body: '{"schema":1}' });
  const { url, init } = f.calls[0];
  assert.equal(url, `${ORIGIN}/v1/search?q=it's%20(1999)&cursor=2`);
  assert.equal(init.method, 'GET'); assert.equal(init.credentials, 'omit'); assert.equal(init.redirect, 'error'); assert.equal(init.referrerPolicy, 'no-referrer');
  for (const p of ['/v1/title/m:tmdb:7', '/v1/title/s:tmdb:5/season/1', '/v1/rows/genre-movies-28?cursor=3', '/v1/manifest']) assert.equal((await t.get(p)).status, 200, p);
  for (const origin of ['http://catalog.test', 'https://catalog.test/', 'https://catalog.test/x', 'https://user@catalog.test'])
    assert.throws(() => createCatalogTransport({ origin, fetch: f.fetch, gateOpen: () => true }), /CATALOG_ORIGIN_INVALID/, origin);
});

test('paths outside the client shapes are refused before any request', async () => {
  const f = fakeFetch();
  const t = createCatalogTransport({ origin: ORIGIN, fetch: f.fetch, gateOpen: () => true });
  for (const p of ['//evil.example/v1/rows', '/v1/../admin', '/v1/rows/..%2f', '/v2/rows', 'https://evil.example/v1/rows', '/v1/rows#x', '/v1/rows\\x', '/v1/rows?a=<b>', `/v1/search?q=${'a'.repeat(500)}`, '@evil.example/v1/rows'])
    await assert.rejects(t.get(p), failure('PATH'), p);
  assert.equal(f.calls.length, 0);
});

test('responses: redirect, wrong content type, oversize, network and timeout are coded failures; errors pass through as statuses', async () => {
  const cases = [
    [{ url: 'https://evil.example/v1/rows' }, 'REDIRECT'],
    [{ headers: { 'content-type': 'text/html' } }, 'CONTENT_TYPE'],
    [{ headers: { 'content-length': String(10 * 1024 * 1024) } }, 'TOO_LARGE'],
    [{ body: 'x'.repeat(600 * 1024) }, 'TOO_LARGE'],
    [new Error('ECONNRESET https://catalog.test/v1/rows'), 'NETWORK'],
  ];
  for (const [r, code] of cases) {
    const t = createCatalogTransport({ origin: ORIGIN, fetch: fakeFetch(() => r).fetch, gateOpen: () => true });
    await assert.rejects(t.get('/v1/rows'), failure(code), code);
  }
  const t = createCatalogTransport({ origin: ORIGIN, fetch: fakeFetch(() => ({ status: 503, headers: { 'content-type': 'text/plain' }, body: 'busy' })).fetch, gateOpen: () => true });
  assert.deepEqual(await t.get('/v1/rows'), { status: 503, body: 'busy' }, 'non-200 statuses reach the client (stale/bundle decision is the client\'s)');
  const fc = fakeClock();
  const hang = createCatalogTransport({ origin: ORIGIN, gateOpen: () => true, setTimer: fc.set, clearTimer: fc.clear, timeoutMs: 5000,
    fetch: (url, init) => new Promise((_, reject) => init.signal.addEventListener('abort', () => reject(new Error('aborted')))) });
  const pending = assert.rejects(hang.get('/v1/rows'), failure('TIMEOUT'));
  await fc.advance(5000);
  await pending;
});

test('end to end over loopback: client → fetch transport → catalog API (fake TMDB, ephemeral key); gate closes cleanly', async () => {
  const keys = crypto.generateKeyPairSync('ec', { namedCurve: 'prime256v1' });
  const t = clock(), dir = fs.mkdtempSync(path.join(os.tmpdir(), 'lori-ct-'));
  const api = createCatalogApi({ tmdb: fakeTmdb().client, imageFetch: fakeImages().fetch, cache: await openBoundedCache({ dir, now: t.now }), now: t.now,
    signer: createSigner(keys.privateKey, 'test-ephemeral'), limiter: () => 0 });
  const server = serve(api, { host: '127.0.0.1', port: 0 });
  await new Promise(r => server.once('listening', r));
  try {
    const origin = `http://127.0.0.1:${server.address().port}`;
    let open = true;
    const transport = createCatalogTransport({ origin, fetch: (u, init) => fetch(u, init), gateOpen: () => open });
    const anchors = new Map([['test-ephemeral', await trustTs.importAnchor(keys.publicKey.export({ format: 'jwk' }))]]);
    const client = createCatalogClient({ transport, origin, kv: new MemoryStore(), nowMs: t.now, fallback: null,
      trust: { allowTestSignature: false, anchors, sha256: s => crypto.createHash('sha256').update(s, 'utf8').digest('hex') } });
    assert.equal((await client.checkForUpdate()).status, 'updated');
    const rows = await client.rows();
    assert.equal(rows.source, 'network'); assert.equal(rows.rows[0].items[0].posterUrl, `${origin}/v1/image/w342/p1100.jpg`);
    assert.ok(rows.rows[0].items.every(e => e.availability === 'unavailable' && e.sourceCount === 0));
    assert.equal((await client.search("it's")).source, 'network');
    open = false; t.advance(2 * 3600e3);
    assert.equal((await client.rows()).source, 'stale', 'gate closed: cached copy, no request');
  } finally { await new Promise(r => server.close(r)); }
});

test('network stays closed: production and LORI Home never import the transport (Dev: preview define, see catalog-client tests)', () => {
  const src = path.resolve('src');
  for (const entry of ['main.ts', 'main-home.ts']) assert.ok(!fs.readFileSync(path.join(src, entry), 'utf8').includes('catalog-transport'), entry);
});

test('caller abort reaches fetch and rejects even a late successful body', async () => {
  const ctl = new AbortController();
  let native;
  const transport = createCatalogTransport({ origin: ORIGIN, gateOpen: () => true,
    fetch: fakeFetch((url, init) => { native = init.signal; return {}; }).fetch });
  const pending = transport.get('/v1/rows', ctl.signal);
  ctl.abort();
  assert.equal(native.aborted, true);
  await assert.rejects(pending, failure('NETWORK'));
});
