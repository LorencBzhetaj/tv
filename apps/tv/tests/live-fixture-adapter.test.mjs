import test from 'node:test';
import assert from 'node:assert/strict';
import { build } from 'esbuild';
import { core, context, fixture, virtualPorts, now } from './content-fixtures.mjs';
import { root } from '../scripts/lib.mjs';

const bundle = await build({
  stdin: {
    contents: "export * from './src/content/live-fixture-adapter.ts'; export * from './src/content/refresh.ts';",
    resolveDir: root,
  },
  bundle: true, platform: 'node', format: 'esm', target: 'node24', write: false,
});
const { createLiveFixtureAdapter, ProviderRefresh } = await import(
  'data:text/javascript;base64,' + Buffer.from(bundle.outputFiles[0].contents).toString('base64')
);
const url = 'https://api.example.org/channels.m3u';
const stream = 'https://media.example.org/live.m3u8';
const playlist = `#EXTM3U\n#EXTINF:-1 tvg-id="z",Sport\n${stream}\n#EXTINF:-1 tvg-id="a",Lajme\n${stream}\n`;
const a = fixture('test-a').provider;
const b = fixture('test-b').provider;
const registry = new core.ProviderRegistry([a, b]);
const options = provider => ({ registry, providerId: provider.id, evidenceRef: 'test:import', language: 'sq' });
const call = () => ({ signal: new AbortController().signal, now });
function fixturePort(text, signals = []) {
  const bytes = new TextEncoder().encode(text);
  return {
    purpose: 'test-only',
    resolve: async () => ['8.8.8.8'],
    get: async request => {
      assert.equal(request.url, url);
      signals.push(request.signal);
      return {
        peerAddress: request.address, status: 200, contentEncoding: null, contentLength: bytes.length,
        body: (async function* () { yield bytes.subarray(0, 7); yield bytes.subarray(7); })(),
      };
    },
  };
}

test('refresh imports ordered canonical channels deterministically across eligible refresh windows', async () => {
  const signals = [];
  const adapter = createLiveFixtureAdapter(fixturePort(playlist, signals), url, options(a));
  const ports = virtualPorts();
  const refresh = new ProviderRefresh(registry, ports);
  const first = await refresh.run([adapter], core.emptyCatalog(), context());
  assert.deepEqual(first.failures, []);
  assert.deepEqual(first.refreshed, [a.id]);
  assert.deepEqual(first.data.Channel.map(channel => channel.id), ['test-a:a', 'test-a:z']);
  assert.deepEqual(first.data.Channel[0].provenance, {
    providerId: a.id, providerRecordId: 'a', attribution: a.attribution,
    evidenceRef: 'test:import', testOnly: true,
  });
  ports.advance(a.refreshPolicy.intervalMs);
  const second = await refresh.run([adapter], first.data, context());
  assert.deepEqual(second, first);
  assert.equal(signals.length, 2);
  assert.ok(signals.every(signal => signal.aborted));
});

test('fixture result keeps references separate and the catalog cannot enable playback', async () => {
  const adapter = createLiveFixtureAdapter(fixturePort(playlist), url, options(a));
  const result = await adapter.discoverFixture(call());
  assert.deepEqual(result.streamReferences, [
    { channelId: 'test-a:a', url: stream }, { channelId: 'test-a:z', url: stream },
  ]);
  assert.deepEqual(await adapter.discover(call()), result.catalog);
  assert.deepEqual(result.catalog.RightsRecord, []);
  assert.deepEqual(result.catalog.PlaybackSource, []);
  assert.deepEqual(result.catalog.SourceObservation, []);
  assert.deepEqual(core.eligibleProjection(result.catalog, registry, context()).Channel, []);
});

test('malformed input preserves the prior provider batch while another provider succeeds', async () => {
  const goodA = createLiveFixtureAdapter(fixturePort(playlist), url, options(a));
  const previous = await goodA.discover(call());
  const bad = createLiveFixtureAdapter(fixturePort('#EXTM3U\n#EXTINF:-1,Missing ID'), url, options(a));
  const good = createLiveFixtureAdapter(fixturePort(playlist), url, options(b));
  const result = await new ProviderRefresh(registry, virtualPorts()).run([bad, good], previous, context());
  assert.deepEqual(result.failures, [{ providerId: a.id, reason: 'invalid-data', attempts: 1 }]);
  assert.deepEqual(result.refreshed, [b.id]);
  assert.deepEqual(result.data.Channel.filter(channel => channel.provenance.providerId === a.id), previous.Channel);
});

test('enforces registry API origins, fixture scope and provider byte quota', async () => {
  assert.throws(() => createLiveFixtureAdapter(fixturePort(playlist), stream, options(a)), { retryClass: 'authorization' });
  const production = { ...a, provenance: { ...a.provenance, testOnly: false } };
  assert.throws(() => createLiveFixtureAdapter(fixturePort(playlist), url, {
    ...options(a), registry: new core.ProviderRegistry([production]),
  }), { retryClass: 'authorization' });
  const limited = { ...a, quotas: { ...a.quotas, maxResponseBytes: 8 } };
  const adapter = createLiveFixtureAdapter(fixturePort(playlist), url, {
    ...options(a), registry: new core.ProviderRegistry([limited]),
  });
  await assert.rejects(adapter.discover(call()), { code: 'wire-limit', retryClass: 'invalid-data' });
});

test('propagates network failure and timeout without returning partial records', async t => {
  const broken = { ...fixturePort(playlist), get: async () => { throw new Error('fixture disconnect'); } };
  await assert.rejects(createLiveFixtureAdapter(broken, url, options(a)).discover(call()), { retryClass: 'network' });
  t.mock.timers.enable({ apis: ['setTimeout'] });
  let activeSignal;
  const stalled = {
    ...fixturePort(playlist),
    resolve: (_, signal) => {
      activeSignal = signal;
      return new Promise(resolve => signal.addEventListener('abort', () => resolve([]), { once: true }));
    },
  };
  const pending = createLiveFixtureAdapter(stalled, url, options(a)).discover(call());
  const rejected = assert.rejects(pending, { code: 'timeout', retryClass: 'timeout' });
  t.mock.timers.tick(a.refreshPolicy.timeoutMs);
  await rejected;
  assert.equal(activeSignal.aborted, true);
});

test('cancellation reaches the fixture port and prevents a late connection', async () => {
  const caller = new AbortController();
  let released = false;
  let connections = 0;
  const port = {
    ...fixturePort(playlist),
    resolve: (_, signal) => new Promise(resolve => signal.addEventListener('abort', () => {
      released = true;
      resolve(['8.8.8.8']);
    }, { once: true })),
    get: async () => { connections++; throw new Error('unexpected connection'); },
  };
  const pending = createLiveFixtureAdapter(port, url, options(a)).discover({ now, signal: caller.signal });
  caller.abort();
  await assert.rejects(pending, { code: 'aborted' });
  assert.equal(released, true);
  assert.equal(connections, 0);
});
