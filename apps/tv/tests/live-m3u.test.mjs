import test from 'node:test';
import assert from 'node:assert/strict';
import { build } from 'esbuild';
import { core, context, fixture, virtualPorts } from './content-fixtures.mjs';
import { root } from '../scripts/lib.mjs';

const bundle = await build({
  stdin: {
    contents: "export * from './src/content/live-m3u.ts'; export * from './src/content/refresh.ts';",
    resolveDir: root,
  },
  bundle: true, platform: 'node', format: 'esm', target: 'node24', write: false,
});
const { parseLiveM3u, LIVE_M3U_LIMITS, ProviderRefresh, RefreshFailure } = await import(
  'data:text/javascript;base64,' + Buffer.from(bundle.outputFiles[0].contents).toString('base64')
);
const provider = fixture('test-live').provider;
const options = {
  registry: new core.ProviderRegistry([provider]), providerId: provider.id,
  evidenceRef: 'test:local-import', language: 'sq',
};
const encode = text => new TextEncoder().encode(text);
const stream = 'https://media.example.org/live.m3u8';
const entry = (id, name, url = stream) => `#EXTINF:-1 tvg-id="${id}",${name}\n${url}`;
const playlist = (...entries) => '#EXTM3U\n' + entries.join('\n') + '\n';
const parse = text => parseLiveM3u(encode(text), options);
const fails = (text, message) => assert.throws(() => parse(text), error =>
  error instanceof RefreshFailure && error.retryClass === 'invalid-data' && error.message === message);

test('maps a minimal CRLF playlist to a canonical channel and separate stream reference', () => {
  const { catalog, streamReferences } = parse(playlist(entry('news', 'Lajme')).replaceAll('\n', '\r\n'));
  assert.equal(core.validateCatalog(catalog).ok, true);
  assert.deepEqual(catalog.Channel[0], {
    schemaVersion: 1, id: 'test-live:news',
    provenance: { providerId: 'test-live', providerRecordId: 'news', attribution: provider.attribution,
      evidenceRef: 'test:local-import', testOnly: true },
    providerChannelId: 'news', aliases: [], names: { sq: 'Lajme' }, country: null, languages: [],
    categoryIds: [], logoArtworkId: null, sourceIds: [], epgMappingId: null,
  });
  assert.deepEqual(streamReferences, [{ channelId: 'test-live:news', url: stream }]);
});

test('orders by stable ID and normalizes Albanian names regardless of playlist order', () => {
  const a = entry('a', '  Shqip  e\u0308  Ç ');
  const z = entry('z', 'Lajme, drejtpërdrejt');
  const result = parse(playlist(z, '', a));
  assert.deepEqual(result, parse(playlist(a, z)));
  assert.deepEqual(result.catalog.Channel.map(channel => channel.names.sq), ['Shqip ë Ç', 'Lajme, drejtpërdrejt']);
});

test('rejects missing metadata, unknown attributes, malformed IDs and directives', () => {
  for (const line of [
    '#EXTINF:-1,Lajme', '#EXTINF:-1 tvg-id="a", ', '#EXTINF:-1 tvg-id="a b",Lajme',
    '#EXTINF:-1 tvg-id="a" tvg-id="b",Lajme', '#EXTINF:-1 tvg-id="a" tvg-logo="x",Lajme',
    '#EXTINF:0 tvg-id="a",Lajme', '#EXT-X-STREAM-INF:BANDWIDTH=100', '#EXTVLCOPT:http-referrer=x',
  ]) fails(playlist(line + '\n' + stream), 'M3U_METADATA');
  fails(playlist(entry('a', 'Lajme', '')), 'M3U_URL');
  fails(playlist(), 'M3U_EMPTY');
  fails('#EXTM3U x-tvg-url="guide"\n', 'M3U_HEADER');
});

test('rejects identical duplicates and conflicting metadata for the same ID', () => {
  const a = entry('a', 'Lajme');
  fails(playlist(a, a), 'M3U_DUPLICATE_ID');
  fails(playlist(a, entry('a', 'Sport')), 'M3U_DUPLICATE_ID');
  fails(playlist(entry('a', 'Sport'), a), 'M3U_DUPLICATE_ID');
});

test('rejects unsafe, malformed and unapproved stream references', () => {
  for (const url of [
    '/relative.m3u8', 'http://media.example.org/live', 'file:///private', 'javascript:alert(1)',
    'https://user:pass@media.example.org/live', 'https://@media.example.org/live',
    'https://127.0.0.1/live', 'https://[::1]/live', 'https://media.example.org.evil.example/live',
    'https://media.example.org/live?token=x', 'https://media.example.org/live#',
    'https://media.example.org:8443/live', 'https://%6dedia.example.org/live',
  ]) fails(playlist(entry('a', 'Lajme', url)), 'M3U_URL');
});

test('enforces input, entry, line and UTF-8 metadata byte limits', () => {
  fails('x'.repeat(LIVE_M3U_LIMITS.bytes + 1), 'M3U_BYTES');
  fails(playlist(...Array.from({ length: LIVE_M3U_LIMITS.entries + 1 }, (_, i) => entry('c' + i, 'Lajme'))), 'M3U_ENTRIES');
  fails(playlist(entry('a', 'x'.repeat(LIVE_M3U_LIMITS.lineBytes))), 'M3U_LINE');
  fails(playlist(entry('a', 'ë'.repeat(LIVE_M3U_LIMITS.nameBytes / 2 + 1))), 'M3U_METADATA');
  assert.equal(parse(playlist(entry('a', 'ë'.repeat(LIVE_M3U_LIMITS.nameBytes / 2)))).catalog.Channel.length, 1);
});

test('rejects control characters, markup, BOM and malformed UTF-8', () => {
  for (const name of ['Lajme\u0000', 'Lajme\u007f', 'Lajme\u202e', 'Lajme\u2028', 'Lajme\t']) {
    fails(playlist(entry('a', name)), 'M3U_LINE');
  }
  fails(playlist(entry('a', '<img src=x>')), 'M3U_METADATA');
  fails('\ufeff' + playlist(entry('a', 'Lajme')), 'M3U_HEADER');
  assert.throws(() => parseLiveM3u(Uint8Array.of(0xc3, 0x28), options), { message: 'M3U_UTF8' });
});

test('leaves rights and playback evidence empty and yields no eligible channel', () => {
  const { catalog } = parse(playlist(entry('a', 'Lajme')));
  assert.deepEqual(catalog.RightsRecord, []);
  assert.deepEqual(catalog.PlaybackSource, []);
  assert.deepEqual(catalog.SourceObservation, []);
  assert.deepEqual(core.eligibleProjection(catalog, options.registry, context()).Channel, []);
  assert.throws(() => parseLiveM3u(encode(playlist(entry('a', 'Lajme'))), {
    ...options, providerId: 'unknown',
  }), { message: 'M3U_PROVIDER' });
});

test('refresh isolates invalid M3U and accepts a separate provider batch', async () => {
  const bad = fixture('test-a');
  const registry = new core.ProviderRegistry([bad.provider, provider]);
  const previous = parseLiveM3u(encode(playlist(entry('old', 'Kanal i vjetër'))), {
    ...options, registry, providerId: bad.provider.id,
  }).catalog;
  const badAdapter = { ...bad.adapter, discover: async () => parseLiveM3u(
    encode(playlist(entry('bad', 'Lajme', 'file:///private'))),
    { ...options, registry, providerId: bad.provider.id },
  ).catalog };
  const goodAdapter = { ...fixture(provider.id).adapter, discover: async () => parse(playlist(entry('new', 'Lajme'))).catalog };
  const result = await new ProviderRefresh(registry, virtualPorts()).run([badAdapter, goodAdapter], previous, context());
  assert.deepEqual(result.failures, [{ providerId: 'test-a', reason: 'invalid-data', attempts: 1 }]);
  assert.deepEqual(result.refreshed, [provider.id]);
  assert.deepEqual(result.data.Channel.map(channel => channel.id), ['test-a:old', 'test-live:new']);
});
