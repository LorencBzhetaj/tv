// node services/catalog-publisher/bin/tmdb-enrich.mjs --keys m:tmdb:194,s:tmdb:1396 --out <new file outside the TV app> [--env <file>]
import fs from 'node:fs/promises';
import { createTmdbClient, loadTmdbToken, DEFAULT_ENV_FILE } from '../src/tmdb-client.mjs';
import { enrich } from '../src/enrich.mjs';
const arg = n => { const i = process.argv.indexOf(n); return i > 0 ? process.argv[i + 1] : undefined; };
const keys = (arg('--keys') ?? '').split(',').filter(Boolean), out = arg('--out');
if (!keys.length || !out) throw new Error('Usage: --keys m:tmdb:<id>,s:tmdb:<id> --out <file>');
const client = createTmdbClient({ token: await loadTmdbToken(arg('--env') ?? DEFAULT_ENV_FILE) });
const result = await enrich(client, keys);
await fs.writeFile(out, JSON.stringify(result, null, 1) + '\n', { flag: 'wx' });
console.log(JSON.stringify({ out, works: result.works.length, failures: result.failures, requests: client.stats.requests, cacheHits: client.stats.cacheHits }));
