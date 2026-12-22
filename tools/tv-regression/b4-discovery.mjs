// In-memory inspector fixture. Candidate strings are never submitted to a player or HTTP client.
import { ProviderEngine } from '../../apps/tv/src/providers/contracts.ts';
import { createDiscovery } from '../../apps/tv/src/providers/discovery.ts';

export async function measure() {
  const engine = new ProviderEngine(), workKey = 'm:tmdb:900000001';
  const origin = 'https://download.blender.org';
  const candidate = id => ({ stableSourceId: id, workKey, providerId: id, lane: 'user', name: id,
    url: origin + '/synthetic-' + id + '.mp4', format: 'mp4', kind: 'vod', qualityLabel: null, groupLabel: null,
    audioLanguages: [], subtitles: [], refresh: 'static', credentialRef: null, countryWhitelist: null, catalogSourceId: null });
  let release, signal;
  for (const id of ['deferred', 'fast']) {
    const descriptor = { id, lane: 'user', kind: 'native', contentTypes: ['movie'], capabilities: ['resolve'],
      formats: ['mp4'], auth: 'none', idTriggers: ['tmdb'], origins: { api: [], media: [origin], artwork: [], subtitles: [] } };
    engine.register(descriptor, { resolve: async (_, context) => {
      if (id === 'fast') return [candidate(id)];
      signal = context.signal;
      return new Promise(resolve => { release = () => resolve([candidate(id)]); });
    } }, descriptor);
  }
  const discovery = createDiscovery({ engine, local: () => [] });
  const first = discovery.begin(workKey);
  const early = await first.ready;
  release();
  const all = await first.complete;
  if (early.length !== 1 || early[0].name !== 'fast' ||
      all.candidates.map(x => x.name).join() !== 'deferred,fast') throw Error('Lost fallback');
  const next = discovery.begin(workKey);
  next.cancel();
  release();
  if (!signal.aborted || (await next.complete).candidates.length) throw Error('Obsolete response accepted');
  return { simulated: true, early: 1, total: 2, cancellation: true };
}
