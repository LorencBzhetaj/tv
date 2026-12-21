// Node 24 --experimental-transform-types with a TS relative-import resolver.
import { createCatalogService } from '../../apps/tv/src/app/catalog-service.ts';
import { parseTmdbPart } from '../../apps/tv/src/content/tmdb-part.ts';
const work = n => ({ workKey: 'm:tmdb:' + n, kind: 'movie', title: 'Film ' + n, playable: false });
const parse = works => parseTmdbPart({ schema: 1, source: 'tmdb', attribution: [], rows: [], works }).part;
for (const size of [Number(process.argv[2])]) {
  if (![453, 500, 1000, 2000, 5000].includes(size)) throw Error('expected a benchmark size');
  const parts = [];
  for (let i = 0; i < size; i += 500) parts.push(parse(Array.from({ length: Math.min(500, size - i) }, (_, j) => work(i + j + 1))));
  global.gc?.();
  const before = process.memoryUsage().heapUsed;
  const start = performance.now(), catalog = createCatalogService(parts);
  if (catalog.entries.length !== size) throw Error('incomplete fixture');
  const build = performance.now() - start;
  const warm = process.argv[3] === '--warm';
  if (warm && catalog.index.size !== size) throw Error('warm index incomplete');
  const batch = parse(Array.from({ length: 20 }, (_, i) => work(size + i + 1)));
  const t = performance.now();
  catalog.merge({ entries: batch.entries });
  if (!catalog.index.search('Film ' + (size + 20)).hits.some(h => h.entry.workKey === 'm:tmdb:' + (size + 20))) throw Error('missing merged title');
  const merge = performance.now() - t;
  const times = [];
  for (let i = 0; i < 50; i++) {
    const at = performance.now();
    catalog.index.search('Film ' + (i + 1));
    times.push(performance.now() - at);
  }
  times.sort((a, b) => a - b);
  global.gc?.();
  console.log(JSON.stringify({ size, warm, build, merge, searchP95: times[47], heapDeltaMiB: (process.memoryUsage().heapUsed - before) / 1048576 }));
}
