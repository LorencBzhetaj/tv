// TMDB client for the LORI catalog publisher (DEC-09). SERVER-SIDE ONLY: the TV never calls TMDB and
// never sees the token. The publisher fetches metadata, maps it and signs it into the catalog.
// - Token: TMDB API Read Access Token (v4) as a Bearer header, read from an env file outside the repo
//   (default %USERPROFILE%\.lori\tmdb.env). It is never logged, cached, returned or put in errors.
// - Rate limits: token bucket (default 20 requests/s, under TMDB's published ~40/s ceiling), honours
//   429 Retry-After, retries 5xx/network with backoff, bounded attempts.
// - Cache: on-disk JSON per request (outside the repo), with TTL per resource type; stale entries are
//   served when TMDB is unreachable (marked stale), never when the request was refused (401/404).
import crypto from 'node:crypto';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';

export const TMDB_API = 'https://api.themoviedb.org/3';
export const DEFAULT_ENV_FILE = path.join(os.homedir(), '.lori', 'tmdb.env');
export const DEFAULT_CACHE_DIR = path.join(os.homedir(), '.lori', 'cache', 'tmdb');
/** Required attribution (TMDB API terms). Shown in the TV's About/Settings and carried in the catalog. */
export const TMDB_ATTRIBUTION = Object.freeze({
  provider: 'TMDB',
  notice: 'This application uses TMDB and the TMDB APIs but is not endorsed, certified, or otherwise approved by TMDB.',
  site: 'https://www.themoviedb.org/',
});

export class TmdbError extends Error {
  constructor(code, status = 0) { super(code); this.code = code; this.status = status; }
}

/** Reads TMDB_READ_ACCESS_TOKEN from a KEY=VALUE file. Throws TMDB_TOKEN_MISSING / TMDB_TOKEN_INVALID; never echoes it. */
export async function loadTmdbToken(envFile = DEFAULT_ENV_FILE) {
  let text;
  try { text = await fs.readFile(envFile, 'utf8'); } catch { throw new TmdbError('TMDB_TOKEN_MISSING'); }
  const m = text.match(/^TMDB_READ_ACCESS_TOKEN=(.*)$/m);
  const token = m?.[1]?.trim() ?? '';
  if (!token) throw new TmdbError('TMDB_TOKEN_MISSING');
  if (!/^[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+$/.test(token) || token.length > 4096) throw new TmdbError('TMDB_TOKEN_INVALID');
  return token;
}

const TTL = { configuration: 7 * 86400e3, genre: 7 * 86400e3, search: 3600e3, default: 86400e3 };
const ttlFor = p => (p.startsWith('/configuration') ? TTL.configuration : p.startsWith('/genre') ? TTL.genre : p.startsWith('/search') ? TTL.search : TTL.default);

/** File cache keyed by a hash of path + sorted params (the token is never part of the key or value). */
export function fileCache(dir = DEFAULT_CACHE_DIR) {
  const file = key => path.join(dir, `${key}.json`);
  return {
    async get(key) { try { return JSON.parse(await fs.readFile(file(key), 'utf8')); } catch { return null; } },
    async put(key, entry) { await fs.mkdir(dir, { recursive: true }); const tmp = `${file(key)}.${process.pid}.tmp`; await fs.writeFile(tmp, JSON.stringify(entry)); await fs.rename(tmp, file(key)); },
  };
}
export function memoryCache() { const m = new Map(); return { get: async k => m.get(k) ?? null, put: async (k, v) => { m.set(k, v); } }; }

export function createTmdbClient(o) {
  const token = o.token;
  if (typeof token !== 'string' || !token) throw new TmdbError('TMDB_TOKEN_MISSING');
  const doFetch = o.fetch ?? globalThis.fetch, now = o.now ?? (() => Date.now()), sleep = o.sleep ?? (ms => new Promise(r => setTimeout(r, ms)));
  const cache = o.cache ?? fileCache(), rps = o.rps ?? 20, burst = o.burst ?? rps, maxAttempts = o.maxAttempts ?? 4, language = o.language ?? 'en-US';
  let tokens = burst, last = now();
  async function take() {
    for (;;) {
      const t = now(); tokens = Math.min(burst, tokens + ((t - last) / 1000) * rps); last = t;
      if (tokens >= 1) { tokens -= 1; return; }
      await sleep(Math.ceil(((1 - tokens) / rps) * 1000));
    }
  }
  const keyOf = (p, params) => crypto.createHash('sha256').update(p + '?' + new URLSearchParams(Object.entries(params).sort()).toString()).digest('hex');
  const stats = { requests: 0, cacheHits: 0, retries: 0, rateLimited: 0 };

  async function get(p, params = {}, opts = {}) {
    if (!/^\/[a-z0-9/_-]+$/i.test(p)) throw new TmdbError('TMDB_PATH');
    const all = { language, ...params };
    const key = keyOf(p, all), cached = opts.noCache ? null : await cache.get(key);
    if (cached && now() - cached.at < ttlFor(p)) { stats.cacheHits++; return cached.body; }
    const url = `${TMDB_API}${p}?${new URLSearchParams(Object.entries(all).sort())}`;
    for (let attempt = 1; ; attempt++) {
      await take(); stats.requests++;
      let res;
      try { res = await doFetch(url, { headers: { Authorization: `Bearer ${token}`, Accept: 'application/json' }, redirect: 'error' }); }
      catch { if (attempt < maxAttempts) { stats.retries++; await sleep(500 * 2 ** (attempt - 1)); continue; } if (cached) return { ...cached.body, _stale: true }; throw new TmdbError('TMDB_NETWORK'); }
      if (res.status === 429) {
        stats.rateLimited++;
        if (attempt < maxAttempts) { const ra = Number(res.headers.get('retry-after')); await sleep(Number.isFinite(ra) && ra > 0 ? Math.min(ra, 30) * 1000 : 1000 * attempt); continue; }
        if (cached) return { ...cached.body, _stale: true };
        throw new TmdbError('TMDB_RATE_LIMITED', 429);
      }
      if (res.status >= 500) { if (attempt < maxAttempts) { stats.retries++; await sleep(500 * 2 ** (attempt - 1)); continue; } if (cached) return { ...cached.body, _stale: true }; throw new TmdbError('TMDB_SERVER', res.status); }
      if (res.status === 401) throw new TmdbError('TMDB_UNAUTHORIZED', 401);
      if (res.status === 404) throw new TmdbError('TMDB_NOT_FOUND', 404);
      if (!res.ok) throw new TmdbError('TMDB_HTTP', res.status);
      const text = await res.text();
      if (text.length > 4 * 1024 * 1024) throw new TmdbError('TMDB_TOO_LARGE');
      let body; try { body = JSON.parse(text); } catch { throw new TmdbError('TMDB_INVALID_JSON'); }
      await cache.put(key, { at: now(), body });
      return body;
    }
  }

  return {
    stats,
    get,
    /** True when TMDB accepts the token (no data about the account is returned). */
    async authCheck() { const r = await get('/authentication', {}, { noCache: true }); return r?.success === true; },
    configuration: () => get('/configuration', {}),
    genres: kind => get(`/genre/${kind === 'tv' ? 'tv' : 'movie'}/list`),
    movie: id => get(`/movie/${Number(id)}`, { append_to_response: 'credits,videos,images,release_dates,watch/providers', include_image_language: 'en,null', include_video_language: 'en,null' }),
    tv: id => get(`/tv/${Number(id)}`, { append_to_response: 'credits,videos,images,content_ratings,watch/providers,external_ids', include_image_language: 'en,null', include_video_language: 'en,null' }),
    season: (id, n) => get(`/tv/${Number(id)}/season/${Number(n)}`),
    /** Discovery lists (one page): trending (week), popular, top_rated; upcoming and now_playing (movie, by region); on_the_air and airing_today (tv). */
    list: (kind, which, page = 1, region = null) => {
      const k = kind === 'tv' ? 'tv' : 'movie';
      const ok = which === 'trending' || which === 'popular' || which === 'top_rated' || (k === 'movie' && (which === 'upcoming' || which === 'now_playing')) || (k === 'tv' && (which === 'on_the_air' || which === 'airing_today'));
      if (!ok) throw new TmdbError('TMDB_LIST');
      const p = which === 'trending' ? `/trending/${k}/week` : `/${k}/${which}`;
      return get(p, { page: Math.max(1, Math.min(5, Number(page) || 1)), ...(region && /^[A-Z]{2}$/.test(region) && k === 'movie' ? { region } : {}) });
    },
    /** /discover with an allow-listed filter set only: genre, original language, watch provider in a region, sort order. */
    discover: (kind, f = {}, page = 1) => {
      const k = kind === 'tv' ? 'tv' : 'movie', q = { page: Math.max(1, Math.min(5, Number(page) || 1)), include_adult: 'false', sort_by: f.sortBy === 'vote_average.desc' ? 'vote_average.desc' : 'popularity.desc' };
      if (f.genre !== undefined) { if (!Number.isSafeInteger(f.genre) || f.genre <= 0) throw new TmdbError('TMDB_FILTER'); q.with_genres = String(f.genre); }
      if (f.language !== undefined) { if (!/^[a-z]{2}$/.test(f.language)) throw new TmdbError('TMDB_FILTER'); q.with_original_language = f.language; }
      if (f.provider !== undefined) { if (!Number.isSafeInteger(f.provider) || f.provider <= 0 || !/^[A-Z]{2}$/.test(f.region ?? '')) throw new TmdbError('TMDB_FILTER'); q.with_watch_providers = String(f.provider); q.watch_region = f.region; q.with_watch_monetization_types = 'flatrate|free|ads'; }
      if (q.sort_by === 'vote_average.desc') q['vote_count.gte'] = '200';
      return get(`/discover/${k}`, q);
    },
    /** A film series (TMDB collection) and its parts. */
    collection: id => { if (!Number.isSafeInteger(Number(id)) || Number(id) <= 0) throw new TmdbError('TMDB_COLLECTION'); return get(`/collection/${Number(id)}`); },
    searchMulti: (query, page = 1) => get('/search/multi', { query: String(query).slice(0, 200), page: Math.max(1, Math.min(500, Number(page) || 1)), include_adult: 'false' }),
  };
}
