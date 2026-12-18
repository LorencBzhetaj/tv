// node services/catalog-publisher/bin/tmdb-discover.mjs [--out <dir outside the repo>] [--per-list 20] [--env <file>] [--basic] [--max-works 2000] [--region AL]
// Default: the full 3B publication (rows.mjs). --basic keeps the six standard lists only.
// Default out: %USERPROFILE%\.lori\catalog-out\tmdb (tmdb.json + images/). Prints counts only, never the token.
import os from 'node:os';
import path from 'node:path';
import { createTmdbClient, loadTmdbToken, DEFAULT_ENV_FILE } from '../src/tmdb-client.mjs';
import { discover, localizeImages, writePublication } from '../src/discover.mjs';
import { discoverAll, coverageReport } from '../src/rows.mjs';
import fs from 'node:fs/promises';
const arg = n => { const i = process.argv.indexOf(n); return i > 0 ? process.argv[i + 1] : undefined; };
const out = path.resolve(arg('--out') ?? path.join(os.homedir(), '.lori', 'catalog-out', 'tmdb'));
const repo = path.resolve(import.meta.dirname, '../../..');
if (!path.relative(repo, out).startsWith('..') && !path.isAbsolute(path.relative(repo, out))) throw new Error('Output must be outside the repository.');
const client = createTmdbClient({ token: await loadTmdbToken(arg('--env') ?? DEFAULT_ENV_FILE) });
const perList = Number(arg('--per-list') ?? 20), region = arg('--region');
if (region !== undefined && !/^[A-Z]{2}$/.test(region)) throw new Error('--region must be a two-letter code');
const meta = process.argv.includes('--basic') ? await discover(client, { perList })
  : await discoverAll(client, { perList, maxWorks: Number(arg('--max-works') ?? 2000), ...(region ? { region } : {}) });
const { meta: local, images } = await localizeImages(meta, {});
const doc = await writePublication(out, local, images);
await fs.writeFile(path.join(out, 'coverage.json'), JSON.stringify(coverageReport(doc), null, 1) + '\n');
console.log(JSON.stringify({ out, works: doc.works.length, rows: doc.rows.map(r => `${r.id}:${r.keys.length}`), images: images.length, failures: meta.failures.length, requests: client.stats.requests, cacheHits: client.stats.cacheHits, rateLimited: client.stats.rateLimited }));
