// Build separately for inspector evaluation. Never include these synthetic titles in a widget.
import { createCatalogService } from '../../apps/tv/src/app/catalog-service.ts';
import { createCatalogFeed, dynamicCapacity } from '../../apps/tv/src/app/catalog-feed.ts';
import { parseTmdbPart } from '../../apps/tv/src/content/tmdb-part.ts';

export async function measure() {
  const part = (start, count) => {
    const parsed = parseTmdbPart({ schema: 1, source: 'tmdb', rows: [], attribution: [],
      works: Array.from({ length: count }, (_, i) => ({ kind: 'movie', playable: false,
        title: '[SYNTHETIC] Bench ' + (start + i), workKey: 'm:tmdb:' + (start + i) })) });
    if (!parsed.ok) throw Error('Bad benchmark fixture');
    return parsed.part;
  };
  const catalog = createCatalogService([part(10000, 2000)]);
  const index = catalog.index, capacity = dynamicCapacity(index.size);
  const client = { search: async query => ({ query, items: part(Number(query), 20).entries, next: null, source: 'network' }) };
  const feed = createCatalogFeed({ catalog, client, maxWorks: capacity, protect: async () => new Set(['m:tmdb:5000']) });
  const times = [];
  for (let n = 5000; n < 5400; n += 20) {
    const start = performance.now();
    if (!await feed.search(String(n))) throw Error('Search failed');
    if (n === 5000) feed.pinNavigation('m:tmdb:5001');
    times.push(performance.now() - start);
  }
  feed.stop();
  if (index.size !== 2000 + capacity || index !== catalog.index || catalog.get('m:tmdb:5002') ||
      ![5000, 5001, 5399, 11999].every(n => catalog.get('m:tmdb:' + n)?.availability === 'unavailable') ||
      !index.search('Bench 5399').hits.length || index.search('Bench 5002').hits.length) throw Error('Window invariant failed');
  times.sort((a, b) => a - b);
  return { synthetic: true, base: 2000, inserted: 400, retained: capacity, evicted: 400 - capacity,
    medianBatchMs: times[10], p95BatchMs: times[18] };
}
