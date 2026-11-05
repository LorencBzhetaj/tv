import test from 'node:test';
import assert from 'node:assert/strict';
import { build } from 'esbuild';
import { context, core, fixture, virtualPorts } from './content-fixtures.mjs';
import { root } from '../scripts/lib.mjs';

const bundle = await build({
  stdin: {
    contents: "export * from './src/content/provider-transport.ts'; export * from './src/content/refresh.ts';",
    resolveDir: root,
  },
  bundle: true, platform: 'node', format: 'esm', target: 'node24', write: false,
});
const { createProviderTransport, ProviderRefresh, RefreshFailure } = await import(
  'data:text/javascript;base64,' + Buffer.from(bundle.outputFiles[0].contents).toString('base64')
);
const origin = 'https://provider.example';
const url = origin + '/catalog';
const address = '8.8.8.8'; // Synthetic address in fixtures. No sockets are opened.
const policy = { mode: 'test-only', origins: [origin], maxWireBytes: 4, maxDecodedBytes: 4, timeoutMs: 1000 };
const signal = () => new AbortController().signal;
const body = (...chunks) => (async function* () {
  for (const chunk of chunks) yield Uint8Array.from(chunk);
})();
const response = (overrides = {}) => ({
  peerAddress: address, status: 200, contentEncoding: null, contentLength: 4,
  body: body([1, 2], [3, 4]), ...overrides,
});
const port = (overrides = {}) => ({
  purpose: 'test-only', resolve: async () => [address], get: async () => response(), ...overrides,
});

test('accepts an exact HTTPS origin and pins the fixture request to the resolved address', async () => {
  const request = createProviderTransport(port({
    resolve: async hostname => {
      assert.equal(hostname, 'provider.example');
      return [address];
    },
    get: async options => {
      assert.equal(options.url, url);
      assert.equal(options.address, address);
      assert.equal(options.redirect, 'error');
      assert.equal(options.acceptEncoding, 'identity');
      return response();
    },
  }), policy);
  assert.deepEqual(await request(url, signal()), Uint8Array.of(1, 2, 3, 4));
  assert.throws(() => createProviderTransport(port(), { ...policy, mode: 'production' }), { code: 'policy' });
});

test('rejects scheme, origin, credential and ambiguous authority inputs before DNS', async () => {
  let calls = 0;
  const request = createProviderTransport(port({ resolve: async () => { calls++; return [address]; } }), policy);
  for (const input of [
    'http://provider.example/catalog', 'file:///catalog', 'data:text/plain,x',
    'https://provider.example.evil.example/catalog', 'https://other.provider.example/catalog',
    'https://user:pass@provider.example/catalog', 'https://@provider.example/catalog',
    'https://%70rovider.example/catalog', 'https://provider.example:8443/catalog',
    'https://provider.example/catalog?secret=x',
  ]) await assert.rejects(request(input, signal()), { code: 'policy' }, input);
  assert.equal(calls, 0);
});

test('rejects nonpublic, noncanonical, mixed and IPv6 DNS answers before connecting', async () => {
  let calls = 0;
  for (const ip of [
    '10.0.0.1', '127.0.0.1', '169.254.169.254', '172.31.255.255', '192.168.1.1',
    '100.64.0.1', '192.0.2.1', '224.0.0.1', '0177.0.0.1', '127.1', '256.1.1.1',
    '::1', '::ffff:127.0.0.1', 'fe80::1', 'fc00::1', '2606:4700::1111',
  ]) {
    const request = createProviderTransport(port({
      resolve: async () => [address, ip],
      get: async () => { calls++; return response(); },
    }), policy);
    await assert.rejects(request(url, signal()), { code: 'destination' }, ip);
  }
  assert.equal(calls, 0);
});

test('rejects redirect and mismatched connected peer before reading the body', async () => {
  const unread = { [Symbol.asyncIterator]() { assert.fail('body must remain unread'); } };
  for (const [overrides, code] of [
    [{ status: 302 }, 'redirect'],
    [{ peerAddress: '127.0.0.1' }, 'destination'],
    [{ peerAddress: '1.1.1.1' }, 'destination'],
  ]) {
    const request = createProviderTransport(port({ get: async () => response({ ...overrides, body: unread }) }), policy);
    await assert.rejects(request(url, signal()), { code });
  }
});

test('checks declared and streamed sizes independently and rejects compressed bodies', async () => {
  for (const [overrides, limits, code] of [
    [{ contentLength: 5 }, {}, 'wire-limit'],
    [{ contentLength: 5 }, { maxWireBytes: 8 }, 'decoded-limit'],
    [{ body: body([1, 2, 3, 4, 5]) }, {}, 'wire-limit'],
    [{ body: body([1, 2, 3, 4, 5]) }, { maxWireBytes: 8 }, 'decoded-limit'],
    [{ contentEncoding: 'gzip' }, {}, 'encoding'],
    [{ contentEncoding: 'br' }, {}, 'encoding'],
  ]) {
    const request = createProviderTransport(port({ get: async () => response(overrides) }), { ...policy, ...limits });
    await assert.rejects(request(url, signal()), { code });
  }
});

test('rejects partial status, missing length, truncated and excess bytes', async () => {
  for (const overrides of [
    { status: 206 }, { contentLength: undefined }, { body: body([1, 2]) },
    { contentLength: 2 }, { body: body([]) },
  ]) {
    const request = createProviderTransport(port({ get: async () => response(overrides) }), policy);
    await assert.rejects(request(url, signal()), { code: 'incomplete' });
  }
});

test('deadline cancels a stalled body and classifies the failure as timeout', async t => {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  let markReading;
  const reading = new Promise(resolve => { markReading = resolve; });
  let bodySignal;
  const request = createProviderTransport(port({
    get: async options => {
      bodySignal = options.signal;
      return response({ body: { [Symbol.asyncIterator]: () => ({
        next: () => {
          markReading();
          return new Promise(() => {});
        },
      }) } });
    },
  }), { ...policy, timeoutMs: 20 });
  const rejected = assert.rejects(request(url, signal()), { code: 'timeout', retryClass: 'timeout' });
  await reading;
  t.mock.timers.tick(20);
  await rejected;
  assert.equal(bodySignal.aborted, true);
});

test('caller cancellation during DNS prevents a late connection', async () => {
  const caller = new AbortController();
  let finishDns;
  let calls = 0;
  const request = createProviderTransport(port({
    resolve: () => new Promise(resolve => { finishDns = resolve; }),
    get: async () => { calls++; return response(); },
  }), policy);
  const pending = request(url, caller.signal);
  caller.abort();
  await assert.rejects(pending, { code: 'aborted', retryClass: 'invalid-data' });
  finishDns([address]);
  await Promise.resolve();
  await assert.rejects(request(url, caller.signal), { code: 'aborted' });
  assert.equal(calls, 0);
});

test('maps fixture transport failures to RefreshFailure categories', async () => {
  for (const [status, code, retryClass] of [
    [401, 'authorization', 'authorization'], [429, 'rate-limit', 'rate-limit'],
    [500, 'http-status', 'invalid-data'], [302, 'redirect', 'invalid-data'],
  ]) {
    const request = createProviderTransport(port({ get: async () => response({ status }) }), policy);
    await assert.rejects(request(url, signal()), error =>
      error instanceof RefreshFailure && error.code === code && error.retryClass === retryClass);
  }
  const request = createProviderTransport(port({ get: async () => { throw new Error('socket'); } }), policy);
  await assert.rejects(request(url, signal()), { code: 'network', retryClass: 'network' });
});

test('refresh isolates a transport policy failure and refreshes the other provider', async () => {
  const bad = fixture('test-a');
  const good = fixture('test-b');
  bad.data.ContentItem[0].aliases = ['test-a:movie-alias'];
  good.data.ContentItem[0].aliases = ['test-b:movie-alias'];
  const previous = core.emptyCatalog();
  for (const kind of core.dataKinds) previous[kind] = structuredClone([...bad.data[kind], ...good.data[kind]]);
  assert.equal(core.validateCatalog(previous).ok, true);
  const registry = new core.ProviderRegistry([bad.provider, good.provider], previous.RightsRecord);
  const request = createProviderTransport(port({ get: async () => response({ status: 302 }) }), policy);
  const adapter = { ...bad.adapter, discover: ({ signal }) => request(url, signal) };
  const result = await new ProviderRefresh(registry, virtualPorts()).run([adapter, good.adapter], previous, context());
  assert.deepEqual(result.failures, [{ providerId: 'test-a', reason: 'invalid-data', attempts: 1 }]);
  assert.deepEqual(result.refreshed, ['test-b']);
  for (const kind of core.dataKinds) {
    assert.deepEqual(result.data[kind].filter(record => record.provenance.providerId === 'test-a'),
      previous[kind].filter(record => record.provenance.providerId === 'test-a'));
  }
});
