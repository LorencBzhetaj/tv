// node:http wrapper for the catalog API. Binds 127.0.0.1 by default; a non-loopback address needs an
// explicit allowPublicBind (production networking stays closed until DEC-24 acceptance and deployment
// approval). Request bodies are refused, header size and request time are bounded, and nothing about
// the request is logged.
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import { createTmdbClient, loadTmdbToken, DEFAULT_ENV_FILE } from '../../catalog-publisher/src/tmdb-client.mjs';
import { createCatalogApi } from './api.mjs';
import { openBoundedCache } from './bounded-cache.mjs';
import { loadSigner } from './signer.mjs';

export const DEFAULT_PORT = 8789;
export const DEFAULT_CACHE_DIR = path.join(os.homedir(), '.lori', 'cache', 'catalog-api');
const LOOPBACK = new Set(['127.0.0.1', '::1', 'localhost']);
const REPO = path.resolve(import.meta.dirname, '../../..');
const insideRepo = p => { const r = path.relative(REPO, path.resolve(p)); return !r.startsWith('..') && !path.isAbsolute(r); };

/** Configuration from argv/env. The signing key path has NO default and must be outside the repository. */
export function loadConfig(argv = process.argv.slice(2), env = process.env) {
  const arg = n => { const i = argv.indexOf(n); return i >= 0 ? argv[i + 1] : undefined; };
  const cfg = {
    host: arg('--host') ?? env.LORI_CATALOG_HOST ?? '127.0.0.1',
    port: Number(arg('--port') ?? env.LORI_CATALOG_PORT ?? DEFAULT_PORT),
    allowPublicBind: argv.includes('--allow-public-bind'),
    cacheDir: path.resolve(arg('--cache-dir') ?? env.LORI_CATALOG_CACHE_DIR ?? DEFAULT_CACHE_DIR),
    envFile: arg('--env') ?? DEFAULT_ENV_FILE,
    signingKeyFile: arg('--signing-key') ?? env.LORI_CATALOG_SIGNING_KEY ?? null,
    keyId: arg('--key-id') ?? env.LORI_CATALOG_KEY_ID ?? null,
    refreshMinutes: Number(arg('--refresh-minutes') ?? 30),
    cacheMaxBytes: Number(arg('--cache-max-mb') ?? 256) * 1024 * 1024,
  };
  if (!Number.isInteger(cfg.port) || cfg.port < 1 || cfg.port > 65535) throw new Error('CONFIG_PORT');
  if (!LOOPBACK.has(cfg.host) && !cfg.allowPublicBind) throw new Error('CONFIG_PUBLIC_BIND_REFUSED');
  if (insideRepo(cfg.cacheDir)) throw new Error('CONFIG_CACHE_INSIDE_REPO');
  if (cfg.signingKeyFile && insideRepo(cfg.signingKeyFile)) throw new Error('CONFIG_KEY_INSIDE_REPO');
  if (cfg.signingKeyFile && !cfg.keyId) throw new Error('CONFIG_KEY_ID_MISSING');
  if (!Number.isFinite(cfg.refreshMinutes) || cfg.refreshMinutes < 1) throw new Error('CONFIG_REFRESH');
  if (!Number.isFinite(cfg.cacheMaxBytes) || cfg.cacheMaxBytes < 1024 * 1024) throw new Error('CONFIG_CACHE_SIZE');
  return cfg;
}

/** Serves `api.handle` over node:http. Returns the http.Server (already listening). */
export function serve(api, { host = '127.0.0.1', port = DEFAULT_PORT, allowPublicBind = false } = {}) {
  if (!LOOPBACK.has(host) && !allowPublicBind) throw new Error('CONFIG_PUBLIC_BIND_REFUSED');
  const server = http.createServer({ maxHeaderSize: 8 * 1024, requestTimeout: 15_000, headersTimeout: 10_000 }, async (req, res) => {
    const hasBody = Number(req.headers['content-length'] ?? 0) > 0 || req.headers['transfer-encoding'] !== undefined;
    const r = hasBody
      ? { status: 400, headers: { 'content-type': 'application/json; charset=utf-8', 'x-content-type-options': 'nosniff' }, body: Buffer.from('{"error":"BODY_REFUSED"}') }
      : await api.handle({ method: req.method, url: req.url, client: req.socket.remoteAddress ?? 'unknown' });
    res.writeHead(r.status, r.headers);
    res.end(r.body);
    if (hasBody) req.destroy();
  });
  server.keepAliveTimeout = 5_000;
  server.listen(port, host);
  return server;
}

/** Full wiring from configuration (used by bin/catalog-api.mjs). Never prints the token or the key. */
export async function startFromConfig(cfg) {
  const token = await loadTmdbToken(cfg.envFile);
  const timedFetch = (url, init = {}) => fetch(url, { ...init, signal: AbortSignal.timeout(15_000) });
  // The API owns caching (bounded, stale-while-error); the publisher client only rate-limits and retries.
  const tmdb = createTmdbClient({ token, fetch: timedFetch, cache: { get: async () => null, put: async () => {} } });
  const cache = await openBoundedCache({ dir: path.join(cfg.cacheDir, 'lru'), maxBytes: cfg.cacheMaxBytes });
  const signer = cfg.signingKeyFile ? await loadSigner(cfg.signingKeyFile, cfg.keyId) : null;
  const api = createCatalogApi({ tmdb, cache, signer, stateDir: path.join(cfg.cacheDir, 'state') });
  const server = serve(api, cfg);
  api.start(cfg.refreshMinutes * 60_000);
  return { api, server, signing: !!signer };
}
