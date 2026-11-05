import type { AdapterContext, ProviderAdapter } from './model.js';
import { parseLiveM3u, LIVE_M3U_LIMITS, type LiveM3uContext, type LiveM3uImport } from './live-m3u.js';
import { createProviderTransport, type FixtureHttpPort } from './provider-transport.js';
import { RefreshFailure } from './refresh.js';

export interface LiveFixtureAdapter extends ProviderAdapter {
  discoverFixture(context: AdapterContext): Promise<LiveM3uImport>;
}

export function createLiveFixtureAdapter(
  port: FixtureHttpPort,
  playlistUrl: string,
  context: LiveM3uContext,
): LiveFixtureAdapter {
  const mapping = { ...context };
  const provider = mapping.registry.get(mapping.providerId);
  if (!provider?.provenance.testOnly ||
      !mapping.registry.permits(provider.id, playlistUrl, 'api')) {
    throw new RefreshFailure('authorization');
  }
  const maxBytes = Math.min(provider.quotas.maxResponseBytes, LIVE_M3U_LIMITS.bytes);
  const request = createProviderTransport(port, {
    mode: 'test-only', origins: provider.origins.api,
    maxWireBytes: maxBytes, maxDecodedBytes: maxBytes,
    timeoutMs: provider.refreshPolicy.timeoutMs,
  });
  const discoverFixture = async ({ signal }: AdapterContext): Promise<LiveM3uImport> => {
    const bytes = await request(playlistUrl, signal);
    if (signal.aborted) throw new RefreshFailure('invalid-data');
    return parseLiveM3u(bytes, mapping);
  };
  return {
    providerId: provider.id,
    testOnly: true,
    discoverFixture,
    discover: async input => (await discoverFixture(input)).catalog,
    metadata: async () => [],
    observations: async () => [],
    epg: async () => [],
    health: async () => ({ status: 'unknown', reasonCodes: ['TEST_ONLY'] }),
    rights: async () => [],
  };
}
