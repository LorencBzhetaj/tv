// TEST-ONLY entry (bundled by tests/catalog-feed-screens.test.mjs, never shipped).
// It mounts the real frame and screens over a metadata catalog and a stub feed that the test controls
// through window.__feed:
//   - search answers are queued until flush();
//   - details and seasons merge at once;
//   - rows() merges a new discovery rail.
// It exercises the screen hooks without a transport or network.
import { mountFrame } from '../../src/frame';
import { createCatalogService } from '../../src/app/catalog-service';
import { parseTmdbPart } from '../../src/content/tmdb-part';
import { MemoryStore } from '../../src/storage/kv';
import { createStores } from '../../src/storage/stores';
import { createRecentSearches } from '../../src/search/index';

const work = (k: string, title: string, extra: Record<string, unknown> = {}) => ({ workKey: k, kind: k.startsWith('m:') ? 'movie' : 'series', title, playable: false, ...extra });
const NFX = { GB: [{ providerId: 8, provider: 'Netflix', type: 'flatrate' }, { providerId: 2, provider: 'Apple TV', type: 'buy' }] };
const part = parseTmdbPart({ schema: 1, source: 'tmdb', rows: [{ id: 'trending-movies', keys: ['m:tmdb:1', 'm:tmdb:2'] }], works: [
  work('m:tmdb:1', 'Alpha Local', { watch: NFX }), work('m:tmdb:2', 'Beta Local', { watch: NFX }),
  work('s:tmdb:3', 'Gamma Show', { seasons: [{ number: 1, name: 'Season 1', episodeCount: 1 }, { number: 2, name: 'Season 2', episodeCount: 2 }], seasonDetails: [{ number: 1, episodes: [{ number: 1, title: 'Local Pilot' }] }] }),
] });
if (!part.ok) throw new Error(part.reason);
const catalog = createCatalogService([part.part]);
const remote = parseTmdbPart({ schema: 1, source: 'tmdb', rows: [], works: [
  work('m:tmdb:10', 'Nebula Remote'), work('m:tmdb:11', 'Orbit Remote'), work('m:tmdb:12', 'Comet Remote'), work('m:tmdb:13', 'Gamma Remote Special'),
] });
if (!remote.ok) throw new Error(remote.reason);
const byTitle = (q: string) => remote.part.entries.filter(e => e.title.toLowerCase().includes(q.toLowerCase()));
const queue: Array<() => void> = [];
const ctl = {
  searches: [] as string[], details: [] as string[], seasons: [] as string[],
  flush(reverse = false) { const list = queue.splice(0); (reverse ? list.reverse() : list).forEach(f => f()); },
  rows() { return catalog.merge({ entries: [remote.part.entries[2]!], rows: [{ id: 'popular-movies', keys: ['m:tmdb:12'] }] }); },
  version: () => catalog.version,
};
const feed = {
  search: (q: string) => { ctl.searches.push(q); return new Promise<boolean>(res => queue.push(() => res(catalog.merge({ entries: byTitle(q) })))); },
  details: async (k: string) => {
    ctl.details.push(k);
    const e = catalog.get(k as never), x = catalog.extras(k as never);
    if (!e || !x) return false;
    return catalog.merge({ entries: [e], extras: new Map([[k as never, { ...x, directors: ['Remote Director'] }]]) });
  },
  season: async (k: string, n: number) => {
    ctl.seasons.push(`${k}#${n}`);
    const e = catalog.get(k as never), x = catalog.extras(k as never);
    if (!e || !x) return false;
    const seasons = x.seasons.map(z => (z.number === n ? { ...z, episodes: [{ number: 1, title: 'Remote Ep 1', overview: '', airDate: null, runtimeMin: null }, { number: 2, title: 'Remote Ep 2', overview: '', airDate: null, runtimeMin: null }] } : z));
    return catalog.merge({ entries: [e], extras: new Map([[k as never, { ...x, seasons }]]) });
  },
};
(window as unknown as { __feed: typeof ctl }).__feed = ctl;
const kv = new MemoryStore();
const host = document.getElementById('app')!;
mountFrame(host, { build: 'dev', catalog, feed: feed as never, stores: createStores(kv), recent: createRecentSearches(kv), persistent: false, mediaApproved: new Set<string>(),
  profileId: () => 'default', now: () => new Date().toISOString() }, {});
document.getElementById('boot-status')!.dataset.state = 'ready';
