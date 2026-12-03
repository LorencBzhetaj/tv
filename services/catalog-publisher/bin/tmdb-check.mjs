// Verifies the TMDB token from the env file outside the repo. Prints only pass/fail and a status code.
//   node services/catalog-publisher/bin/tmdb-check.mjs [--env <file>]
import { createTmdbClient, loadTmdbToken, memoryCache, DEFAULT_ENV_FILE, TmdbError } from '../src/tmdb-client.mjs';
const i = process.argv.indexOf('--env'); const envFile = i > 0 ? process.argv[i + 1] : DEFAULT_ENV_FILE;
try {
  const client = createTmdbClient({ token: await loadTmdbToken(envFile), cache: memoryCache() });
  const ok = await client.authCheck();
  const cfg = await client.configuration();
  console.log(JSON.stringify({ authenticated: ok, imagesBaseIsHttps: /^https:/.test(cfg?.images?.secure_base_url ?? ''), requests: client.stats.requests }));
  process.exit(ok ? 0 : 1);
} catch (e) { console.log(JSON.stringify({ authenticated: false, error: e instanceof TmdbError ? e.code : 'ERROR', status: e.status ?? 0 })); process.exit(1); }
