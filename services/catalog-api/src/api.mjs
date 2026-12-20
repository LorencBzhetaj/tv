// LORI catalog API (DEC-09 metadata, DEC-10 signed update feed). SERVER-SIDE ONLY: the TMDB token
// stays here and the TV talks to this one origin for JSON and images. Everything returned is METADATA:
// every item carries playable:false and nothing here can make a title playable on the TV.
//
// Routes (GET/HEAD only; unknown query parameters are refused):
//   /v1/rows?cursor=<offset>                 page of discovery rows, each with its first page of items
//   /v1/rows/<rowId>?cursor=<page>           one row, one page
//   /v1/search?q=<text>&cursor=<page>        movie and series search
//   /v1/title/<m|s>:tmdb:<id>                details on demand
//   /v1/title/s:tmdb:<id>/season/<n>         one season with its episodes
//   /v1/image/<size>/<file>                  TMDB image proxy: allow-listed sizes, fixed upstream
//   /v1/manifest                             signed control (ECDSA P-256) + catalog.json
//   /v1/health                               counters only
//
// Failure handling: every upstream result is cached in a bounded on-disk LRU; on TMDB failure or rate
// limiting a cached copy up to maxStaleMs old is served and marked stale (stale-while-error). Concurrent
// identical upstream requests are coalesced. Responses are size-capped. There is no open proxy: the only
// upstreams are the TMDB API (through the publisher's client) and the fixed TMDB image origin, with paths
// built from validated integers and allow-listed tokens; redirects are refused.
import crypto from 'node:crypto';
import fs from 'node:fs/promises';
import path from 'node:path';
import { TMDB_ATTRIBUTION } from '../../catalog-publisher/src/tmdb-client.mjs';
import { IMAGE_SIZES, genreMap, mapMovie, mapSeries, mapSeason, str, year, rating, img } from '../../catalog-publisher/src/tmdb-map.mjs';

export const API_VERSION = 1;
export const ADDON_ID = 'lori-catalog';
export const IMAGE_ORIGIN = 'https://image.tmdb.org';
export const IMAGE_SIZE_ALLOW = Object.freeze(['w185', 'w300', 'w342', 'w780']);
export const STANDARD_ROWS = Object.freeze({
  'trending-movies': { kind: 'movie', path: '/trending/movie/week', title: 'Trending movies' },
  'trending-series': { kind: 'tv', path: '/trending/tv/week', title: 'Trending series' },
  'popular-movies': { kind: 'movie', path: '/movie/popular', title: 'Popular movies' },
  'popular-series': { kind: 'tv', path: '/tv/popular', title: 'Popular series' },
  'top_rated-movies': { kind: 'movie', path: '/movie/top_rated', title: 'Top rated movies' },
  'top_rated-series': { kind: 'tv', path: '/tv/top_rated', title: 'Top rated series' },
  // 3B (B2/B5): new releases and airing series, refreshed with the other rows (refreshAfterSec).
  'upcoming-movies': { kind: 'movie', path: '/movie/upcoming', title: 'Coming soon' },
  'now_playing-movies': { kind: 'movie', path: '/movie/now_playing', title: 'New in cinemas' },
  'on_the_air-series': { kind: 'tv', path: '/tv/on_the_air', title: 'New episodes this week' },
  'airing_today-series': { kind: 'tv', path: '/tv/airing_today', title: 'Airing today' },
  'anime-series': { kind: 'tv', path: '/discover/tv', title: 'Anime', params: { with_genres: '16', with_original_language: 'ja', sort_by: 'popularity.desc', include_adult: 'false' } },
  'anime-movies': { kind: 'movie', path: '/discover/movie', title: 'Anime films', params: { with_genres: '16', with_original_language: 'ja', sort_by: 'popularity.desc', include_adult: 'false', include_video: 'false' } },
});
export const DEFAULT_LIMITS = Object.freeze({
  rowsPerPage: 4, maxPages: 20, itemsPerPage: 20, genreRows: 60, queryLength: 100, urlLength: 1024,
  jsonBytes: 512 * 1024, imageBytes: 1024 * 1024, episodes: 3000, overview: 2000, episodeOverview: 1000,
  maxStaleMs: 7 * 86400e3, manifestTtlMs: 24 * 3600e3, refreshAfterSec: 1800, revocations: 5000,
});
export const DEFAULT_TTL = Object.freeze({ row: 3600e3, search: 3600e3, title: 86400e3, season: 86400e3, genres: 7 * 86400e3, image: 30 * 86400e3 });

const WORK_KEY = /^(m|s):tmdb:([1-9][0-9]{0,9})$/;
const STABLE_ID = /^[A-Za-z0-9:._~-]{1,200}$/;
const ROUTES = [
  ['rows', /^\/v1\/rows$/, ['cursor']],
  ['row', /^\/v1\/rows\/((?:trending|popular|top_rated|upcoming|now_playing)-movies|(?:trending|popular|top_rated|on_the_air|airing_today)-series|anime-(?:movies|series)|genre-(?:movies|series)-[1-9][0-9]{0,5})$/, ['cursor']],
  ['search', /^\/v1\/search$/, ['q', 'cursor']],
  ['title', /^\/v1\/title\/((?:m|s):tmdb:[1-9][0-9]{0,9})$/, []],
  ['season', /^\/v1\/title\/(s:tmdb:[1-9][0-9]{0,9})\/season\/(0|[1-9][0-9]{0,2})$/, ['offset', 'revision']],
  ['image', /^\/v1\/image\/(w185|w300|w342|w780)\/([A-Za-z0-9_-]{1,80}\.(?:jpg|jpeg|png|webp))$/, []],
  ['manifest', /^\/v1\/manifest$/, []],
  ['health', /^\/v1\/health$/, []],
];

export class ApiError extends Error { constructor(status, code, retryAfter = 0) { super(code); this.status = status; this.code = code; this.retryAfter = retryAfter; } }

/** Maps a TMDB client error to an API error; nothing from the upstream body or token is carried. */
function upstreamError(e) {
  if (e instanceof ApiError) return e;
  switch (e?.code) {
    case 'TMDB_NOT_FOUND': return new ApiError(404, 'NOT_FOUND');
    case 'TMDB_RATE_LIMITED': return new ApiError(503, 'UPSTREAM_RATE_LIMITED', 30);
    case 'TMDB_UNAUTHORIZED': return new ApiError(502, 'UPSTREAM_AUTH');
    default: return new ApiError(502, 'UPSTREAM_UNAVAILABLE', 10);
  }
}
/** Refusals that must not be papered over with a stale copy (the title is gone, or access was refused). */
const definitive = e => e?.code === 'TMDB_NOT_FOUND' || e?.code === 'TMDB_UNAUTHORIZED' || (e instanceof ApiError && e.status === 404);

/** Per-client token bucket (bounded map; the oldest client is forgotten first). */
export function clientLimiter({ rps = 20, burst = 60, maxClients = 1000, now = () => Date.now() } = {}) {
  const buckets = new Map();
  return (id) => {
    const t = now(); let b = buckets.get(id);
    if (b) buckets.delete(id); else { b = { tokens: burst, last: t }; if (buckets.size >= maxClients) buckets.delete(buckets.keys().next().value); }
    b.tokens = Math.min(burst, b.tokens + ((t - b.last) / 1000) * rps); b.last = t; buckets.set(id, b);
    if (b.tokens < 1) return Math.ceil((1 - b.tokens) / rps);
    b.tokens -= 1; return 0;
  };
}

/** Reads a fetch body up to `limit` bytes; larger bodies are refused without buffering them whole. */
async function readCapped(res, limit) {
  const declared = Number(res.headers?.get?.('content-length'));
  if (Number.isFinite(declared) && declared > limit) throw new ApiError(502, 'IMAGE_TOO_LARGE');
  if (res.body && typeof res.body.getReader === 'function') {
    const reader = res.body.getReader(), chunks = []; let total = 0;
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      total += value.length;
      if (total > limit) { await reader.cancel().catch(() => {}); throw new ApiError(502, 'IMAGE_TOO_LARGE'); }
      chunks.push(Buffer.from(value));
    }
    return Buffer.concat(chunks);
  }
  const buf = Buffer.from(await res.arrayBuffer());
  if (buf.length > limit) throw new ApiError(502, 'IMAGE_TOO_LARGE');
  return buf;
}
/** Image type from magic bytes (the declared content type must agree). */
function sniff(buf) {
  if (buf.length > 3 && buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff) return 'image/jpeg';
  if (buf.length > 8 && buf.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]))) return 'image/png';
  if (buf.length > 12 && buf.subarray(0, 4).toString('latin1') === 'RIFF' && buf.subarray(8, 12).toString('latin1') === 'WEBP') return 'image/webp';
  return null;
}

/** B5: a season is complete. Long ones get shorter synopses until the answer fits, and only then fewer episodes. */
export function fitEpisodes(list, maxBytes, steps = [1000, 300, 120, 0]) {
  let out = list;
  for (const n of steps) {
    out = list.map(e => ({ ...e, overview: str(e.overview, n) }));
    if (Buffer.byteLength(JSON.stringify(out)) <= maxBytes) return out;
  }
  while (out.length && Buffer.byteLength(JSON.stringify(out)) > maxBytes) out = out.slice(0, Math.floor(out.length * 0.9));
  return out;
}

/** Normalizes a search query: NFC, control characters removed, whitespace collapsed, bounded. */
export function normalizeQuery(q, max = DEFAULT_LIMITS.queryLength) {
  if (typeof q !== 'string') return null;
  const s = q.normalize('NFC').replace(/[\x00-\x1f\x7f]/g, ' ').replace(/\s+/g, ' ').trim();
  return s && s.length <= max ? s : null;
}

/**
 * o.tmdb      client from catalog-publisher createTmdbClient (its own cache should be a no-op; this
 *             API owns caching). o.imageFetch: fetch used for the image CDN only (no credentials).
 * o.cache     openBoundedCache(...). o.stateDir: directory for the manifest sequence (outside the repo).
 * o.signer    createSigner(...) or null (then /v1/manifest answers 503 SIGNING_UNCONFIGURED).
 * o.revokedWorkKeys  work keys withdrawn from the catalog (hidden here, signed into the control).
 */
export function createCatalogApi(o) {
  const tmdb = o.tmdb, cache = o.cache, now = o.now ?? (() => Date.now()), signer = o.signer ?? null;
  const imageFetch = o.imageFetch ?? globalThis.fetch;
  const L = { ...DEFAULT_LIMITS, ...(o.limits ?? {}) }, TTL = { ...DEFAULT_TTL, ...(o.ttl ?? {}) };
  const corsOrigin = o.corsOrigin === undefined ? '*' : o.corsOrigin;
  const limiter = o.limiter ?? clientLimiter({ now });
  const revoked = new Set((o.revokedWorkKeys ?? []).filter(k => typeof k === 'string' && STABLE_ID.test(k)).slice(0, L.revocations));
  const statePath = o.stateDir ? path.join(o.stateDir, 'manifest-state.json') : null;
  const stats = { requests: 0, upstream: 0, cacheHits: 0, staleServed: 0, coalesced: 0, refused: 0, refreshes: 0, refreshFailures: 0, signed: 0 };
  const inflight = new Map();

  // ---- cache helpers -------------------------------------------------------------------------
  async function cachedJson(key) {
    const hit = await cache.get(key);
    if (!hit || hit.type !== 'json') return null;
    try { return { at: hit.at, body: JSON.parse(hit.bytes.toString('utf8')) }; } catch { await cache.delete(key); return null; }
  }
  /** Stale-while-error: fresh hit, else upstream (coalesced), else a stale copy, else the error. */
  async function swr(key, ttl, fetcher, { force = false } = {}) {
    const hit = await cachedJson(key);
    if (!force && hit && now() - hit.at < ttl) { stats.cacheHits++; return { body: hit.body, stale: false }; }
    if (inflight.has(key)) { stats.coalesced++; return inflight.get(key); }
    const p = (async () => {
      try {
        const body = await fetcher(); stats.upstream++;
        await cache.put(key, 'json', Buffer.from(JSON.stringify(body)));
        return { body, stale: false };
      } catch (e) {
        if (hit && !definitive(e) && now() - hit.at < L.maxStaleMs) { stats.staleServed++; return { body: hit.body, stale: true }; }
        throw upstreamError(e);
      }
    })().finally(() => inflight.delete(key));
    inflight.set(key, p);
    return p;
  }

  // ---- mapping -------------------------------------------------------------------------------
  async function genres(force = false) {
    const r = await swr('genres', TTL.genres, async () => ({ movie: Object.fromEntries(genreMap(await tmdb.genres('movie'))), tv: Object.fromEntries(genreMap(await tmdb.genres('tv'))) }), { force });
    return r.body;
  }
  const genreLookup = g => new Map([...Object.entries(g.tv ?? {}), ...Object.entries(g.movie ?? {})].map(([k, v]) => [Number(k), v]));
  function mapItem(x, kind, names) {
    if (!x || typeof x !== 'object' || x.adult === true) return null;
    const k = kind ?? (x.media_type === 'movie' ? 'movie' : x.media_type === 'tv' ? 'tv' : null);
    if (!k || !Number.isSafeInteger(x.id) || x.id <= 0 || x.id > 9999999999) return null;
    const title = str(k === 'movie' ? x.title : x.name, 300); if (!title) return null;
    return {
      workKey: `${k === 'tv' ? 's' : 'm'}:tmdb:${x.id}`, kind: k === 'tv' ? 'series' : 'movie', title,
      year: year(k === 'tv' ? x.first_air_date : x.release_date), overview: str(x.overview, 500),
      genres: (Array.isArray(x.genre_ids) ? x.genre_ids : []).map(i => names.get(i)).filter(Boolean).slice(0, 4),
      posterUrl: img('', IMAGE_SIZES.poster, x.poster_path), backdropUrl: img('', IMAGE_SIZES.backdrop, x.backdrop_path),
      rating: rating(x), playable: false,
    };
  }
  function shapeList(raw, kind, page, names) {
    const items = (Array.isArray(raw?.results) ? raw.results : []).map(x => mapItem(x, kind, names)).filter(Boolean).slice(0, L.itemsPerPage);
    const total = Number.isSafeInteger(raw?.total_pages) && raw.total_pages > 0 ? raw.total_pages : page;
    return { items, next: page < Math.min(total, L.maxPages) ? String(page + 1) : null };
  }
  const visible = items => items.filter(i => !revoked.has(i.workKey));

  // ---- rows ----------------------------------------------------------------------------------
  async function rowIndex() {
    const g = await genres();
    const genreRows = [];
    for (const [kind, label, ids] of [['movie', 'movies', g.movie ?? {}], ['tv', 'series', g.tv ?? {}]])
      for (const [id, name] of Object.entries(ids)) genreRows.push({ id: `genre-${label}-${Number(id)}`, kind, title: `${str(name, 60)} ${label}`, genre: Number(id) });
    genreRows.sort((a, b) => a.title.localeCompare(b.title, 'en'));
    return [...Object.entries(STANDARD_ROWS).map(([id, d]) => ({ id, kind: d.kind, title: d.title })), ...genreRows.slice(0, L.genreRows)];
  }
  async function rowDef(id) {
    if (STANDARD_ROWS[id]) return { params: {}, ...STANDARD_ROWS[id] };
    const m = /^genre-(movies|series)-([1-9][0-9]{0,5})$/.exec(id);
    if (!m) return null;
    const g = await genres(), kind = m[1] === 'series' ? 'tv' : 'movie', gid = Number(m[2]);
    const name = (g[kind] ?? {})[gid]; // only genres TMDB itself lists: no arbitrary discover queries
    if (!name) return null;
    return { kind, path: `/discover/${kind}`, title: `${name} ${m[1]}`, params: { with_genres: String(gid), sort_by: 'popularity.desc', include_adult: 'false', include_video: 'false' } };
  }
  async function rowPage(id, page, force = false) {
    const def = await rowDef(id);
    if (!def) throw new ApiError(404, 'ROW_NOT_FOUND');
    const names = genreLookup(await genres());
    const r = await swr(`row:${id}:${page}`, TTL.row, async () => shapeList(await tmdb.get(def.path, { ...def.params, page }), def.kind, page, names), { force });
    return { id, title: def.title, kind: def.kind === 'tv' ? 'series' : 'movie', items: visible(r.body.items), next: r.body.next, stale: r.stale };
  }

  // ---- details -------------------------------------------------------------------------------
  async function title(key) {
    if (revoked.has(key)) throw new ApiError(410, 'REVOKED');
    const m = WORK_KEY.exec(key);
    const r = await swr(`title:${key}`, TTL.title, async () => {
      const names = genreLookup(await genres()), id = Number(m[2]);
      const w = m[1] === 'm' ? mapMovie(await tmdb.movie(id), '', names) : mapSeries(await tmdb.tv(id), '', names);
      return { ...w, overview: str(w.overview, L.overview), playable: false };
    });
    return { work: r.body, stale: r.stale };
  }
  async function season(key, n, offset, expected) {
    if (!/^(0|[1-9][0-9]{0,3})$/.test(offset)) throw new ApiError(400, 'BAD_CURSOR');
    const start = Number(offset);
    if (start ? !/^[0-9a-f]{64}$/.test(expected ?? '') : expected != null) throw new ApiError(400, 'BAD_CURSOR');
    if (revoked.has(key)) throw new ApiError(410, 'REVOKED');
    const id = Number(WORK_KEY.exec(key)[2]);
    const r = await swr(`season-v3:${key}:${n}`, TTL.season, async () => {
      const s = mapSeason(id, await tmdb.season(id, n), '');
      if (s.number !== n || s.episodes.length > 5000 || new Set(s.episodes.map(e => e.number)).size !== s.episodes.length)
        throw new ApiError(502, 'INVALID_SEASON');
      const revision = crypto.createHash('sha256').update(JSON.stringify(s)).digest('hex');
      return { ...s, revision, overview: str(s.overview, L.overview),
        episodes: s.episodes.map(e => ({ ...e, overview: str(e.overview, L.episodeOverview), playable: false })) };
    });
    const s = r.body, total = s.episodes.length;
    if (start && start >= total) throw new ApiError(400, 'BAD_CURSOR');
    if (start && expected !== s.revision) throw new ApiError(409, 'STALE_SEASON');
    const page = s.episodes.slice(start, start + L.episodes);
    const episodes = fitEpisodes(page, L.jsonBytes * 0.9);
    if (page.length && !episodes.length) throw new ApiError(502, 'SEASON_TOO_LARGE');
    const end = start + episodes.length;
    return { season: { ...s, total, episodes, nextOffset: end < total ? end : null }, stale: r.stale };
  }
  async function search(q, page) {
    const names = genreLookup(await genres());
    const r = await swr(`search:${q.toLowerCase()}:${page}`, TTL.search, async () => shapeList(await tmdb.get('/search/multi', { query: q, page, include_adult: 'false' }), null, page, names));
    return { query: q, items: visible(r.body.items), next: r.body.next, stale: r.stale };
  }

  // ---- images --------------------------------------------------------------------------------
  async function image(size, file) {
    const key = `img:${size}/${file}`;
    const hit = await cache.get(key);
    if (hit && hit.type.startsWith('image/') && now() - hit.at < TTL.image) { stats.cacheHits++; return hit; }
    if (inflight.has(key)) { stats.coalesced++; return inflight.get(key); }
    const p = (async () => {
      try {
        const res = await imageFetch(`${IMAGE_ORIGIN}/t/p/${size}/${file}`, { redirect: 'error', credentials: 'omit', signal: AbortSignal.timeout(10_000) });
        if (res.status === 404) throw new ApiError(404, 'NOT_FOUND');
        if (!res.ok) throw new ApiError(502, 'IMAGE_UNAVAILABLE', 10);
        const declared = String(res.headers.get('content-type') ?? '').split(';')[0].trim().toLowerCase();
        const bytes = await readCapped(res, L.imageBytes);
        const type = sniff(bytes);
        if (!type || type !== declared) throw new ApiError(502, 'IMAGE_INVALID');
        stats.upstream++;
        await cache.put(key, type, bytes);
        return { at: now(), type, bytes };
      } catch (e) {
        // TMDB image paths are immutable: any cached copy is better than none while the CDN fails.
        if (hit && hit.type.startsWith('image/') && !definitive(e)) { stats.staleServed++; return hit; }
        throw e instanceof ApiError ? e : new ApiError(502, 'IMAGE_UNAVAILABLE', 10);
      }
    })().finally(() => inflight.delete(key));
    inflight.set(key, p);
    return p;
  }

  // ---- signed update feed --------------------------------------------------------------------
  async function readState() {
    if (!statePath) return memoryState;
    try { const s = JSON.parse(await fs.readFile(statePath, 'utf8')); return s && Number.isSafeInteger(s.sequence) && s.sequence > 0 ? s : null; } catch { return null; }
  }
  async function writeState(s) {
    if (!statePath) { memoryState = s; return; }
    await fs.mkdir(path.dirname(statePath), { recursive: true });
    const tmp = `${statePath}.${process.pid}.tmp`;
    await fs.writeFile(tmp, JSON.stringify(s)); await fs.rename(tmp, statePath);
  }
  let memoryState = null, manifestLock = Promise.resolve();
  /** Digest of the standard rows' first pages: changes when TMDB's lists change. */
  async function contentVersion(force = false) {
    const keys = [];
    for (const id of Object.keys(STANDARD_ROWS)) {
      try { const r = await rowPage(id, 1, force); keys.push(id, ...r.items.map(i => i.workKey)); } catch { keys.push(id, '?'); }
    }
    return crypto.createHash('sha256').update(JSON.stringify(keys)).digest('hex').slice(0, 32);
  }
  async function buildManifest(force = false) {
    if (!signer) throw new ApiError(503, 'SIGNING_UNCONFIGURED');
    const cv = await contentVersion(force);
    const run = manifestLock.then(async () => {
      const prev = await readState(), t = now(), rev = [...revoked].sort();
      const fresh = prev?.files && prev.contentVersion === cv && JSON.stringify(prev.revoked) === JSON.stringify(rev) && prev.keyId === signer.keyId
        && Date.parse(prev.validUntil) - t > L.manifestTtlMs / 2 && Date.parse(prev.generatedAt) <= t;
      if (fresh) return prev.files;
      const generatedAt = new Date(Math.floor(t / 1000) * 1000).toISOString(), validUntil = new Date(Math.floor(t / 1000) * 1000 + L.manifestTtlMs).toISOString();
      const catalog = JSON.stringify({ schema: 1, source: 'lori-catalog-api', api: API_VERSION, contentVersion: cv, generatedAt, refreshAfterSec: L.refreshAfterSec, imageSizes: IMAGE_SIZE_ALLOW });
      const sequence = (prev?.sequence ?? 0) + 1; // every re-signing gets a new sequence (same sequence + new payload = replay conflict on the TV)
      const payload = JSON.stringify({ addonId: ADDON_ID, sequence, generatedAt, validUntil, revokedSourceIds: rev, attribution: [TMDB_ATTRIBUTION.notice],
        files: { 'catalog.json': crypto.createHash('sha256').update(catalog, 'utf8').digest('hex') } });
      const files = { 'control.json': JSON.stringify({ payload, signature: signer.sign(payload) }), 'catalog.json': catalog };
      await writeState({ sequence, contentVersion: cv, revoked: rev, keyId: signer.keyId, generatedAt, validUntil, files });
      stats.signed++;
      return files;
    });
    manifestLock = run.catch(() => {});
    return run;
  }

  // ---- background refresh --------------------------------------------------------------------
  let refreshing = null, timer = null;
  function refresh() {
    if (refreshing) return refreshing;
    refreshing = (async () => {
      try { await genres(true); } catch { stats.refreshFailures++; }
      for (const id of Object.keys(STANDARD_ROWS)) { try { const r = await rowPage(id, 1, true); if (r.stale) stats.refreshFailures++; } catch { stats.refreshFailures++; } }
      if (signer) { try { await buildManifest(); } catch { stats.refreshFailures++; } }
      stats.refreshes++;
    })().finally(() => { refreshing = null; });
    return refreshing;
  }

  // ---- HTTP surface --------------------------------------------------------------------------
  const baseHeaders = () => ({ 'x-content-type-options': 'nosniff', 'referrer-policy': 'no-referrer', 'content-security-policy': "default-src 'none'; frame-ancestors 'none'",
    'cross-origin-resource-policy': 'cross-origin', ...(corsOrigin ? { 'access-control-allow-origin': corsOrigin } : {}) });
  function json(status, obj, maxAge = 0, extra = {}) {
    let body = Buffer.from(JSON.stringify(obj));
    if (body.length > L.jsonBytes) { status = 502; body = Buffer.from(JSON.stringify({ error: 'RESPONSE_TOO_LARGE' })); maxAge = 0; }
    return { status, headers: { ...baseHeaders(), 'content-type': 'application/json; charset=utf-8', 'cache-control': maxAge > 0 ? `public, max-age=${maxAge}` : 'no-store', ...extra }, body };
  }
  const fail = e => { const err = upstreamError(e); if (err.status === 400 || err.status === 429) stats.refused++; return json(err.status, { error: err.code }, 0, err.retryAfter ? { 'retry-after': String(err.retryAfter) } : {}); };
  const pageCursor = c => { if (c === null) return 1; if (!/^[1-9][0-9]{0,2}$/.test(c) || Number(c) > L.maxPages) throw new ApiError(400, 'BAD_CURSOR'); return Number(c); };

  async function route(method, rawUrl, client) {
    if (method !== 'GET' && method !== 'HEAD') return json(405, { error: 'METHOD_NOT_ALLOWED' }, 0, { allow: 'GET, HEAD' });
    if (typeof rawUrl !== 'string' || rawUrl.length > L.urlLength || !rawUrl.startsWith('/') || rawUrl.startsWith('//')) throw new ApiError(400, 'BAD_URL');
    const wait = limiter(client ?? 'local');
    if (wait > 0) throw new ApiError(429, 'TOO_MANY_REQUESTS', wait);
    let u; try { u = new URL(rawUrl, 'http://catalog.invalid'); } catch { throw new ApiError(400, 'BAD_URL'); }
    if (u.origin !== 'http://catalog.invalid' || u.hash) throw new ApiError(400, 'BAD_URL');
    const pathname = u.pathname.replace(/%3A/gi, ':');
    for (const [name, re, allowed] of ROUTES) {
      const m = re.exec(pathname);
      if (!m) continue;
      const keys = [...u.searchParams.keys()];
      if (keys.some(k => !allowed.includes(k)) || new Set(keys).size !== keys.length) throw new ApiError(400, 'BAD_QUERY');
      const q = k => u.searchParams.get(k);
      switch (name) {
        case 'rows': {
          const c = q('cursor') ?? '0';
          if (!/^(0|[1-9][0-9]{0,2})$/.test(c)) throw new ApiError(400, 'BAD_CURSOR');
          const all = await rowIndex(), start = Number(c);
          if (start > all.length) throw new ApiError(400, 'BAD_CURSOR');
          const rows = [];
          for (const d of all.slice(start, start + L.rowsPerPage)) { try { rows.push(await rowPage(d.id, 1)); } catch (e) { if (definitive(e)) continue; rows.push({ id: d.id, title: d.title, kind: d.kind === 'tv' ? 'series' : 'movie', items: [], next: '1', stale: true, error: upstreamError(e).code }); } }
          const next = start + L.rowsPerPage < all.length ? String(start + L.rowsPerPage) : null;
          return json(200, { schema: 1, rows, next, total: all.length }, 300);
        }
        case 'row': return json(200, { schema: 1, ...(await rowPage(m[1], pageCursor(q('cursor')))) }, 300);
        case 'search': {
          const text = normalizeQuery(q('q'), L.queryLength);
          if (!text) throw new ApiError(400, 'BAD_QUERY');
          return json(200, { schema: 1, ...(await search(text, pageCursor(q('cursor')))) }, 300);
        }
        case 'title': return json(200, { schema: 1, ...(await title(m[1])) }, 3600);
        case 'season': return json(200, { schema: 1, ...(await season(m[1], Number(m[2]), q('offset') ?? '0', q('revision'))) }, 3600);
        case 'image': {
          const r = await image(m[1], m[2]);
          return { status: 200, headers: { ...baseHeaders(), 'content-type': r.type, 'content-length': String(r.bytes.length), 'cache-control': 'public, max-age=604800, immutable' }, body: r.bytes };
        }
        case 'manifest': return json(200, { schema: 1, files: await buildManifest() });
        case 'health': return json(200, { ok: true, api: API_VERSION, signing: !!signer, cache: cache.stats?.() ?? null, stats: { ...stats } });
      }
    }
    throw new ApiError(404, 'NOT_FOUND');
  }

  return {
    stats,
    /** Pure request handler: { method, url, client } -> { status, headers, body } (body empty for HEAD). */
    async handle({ method, url, client }) {
      stats.requests++;
      const verb = String(method ?? '').toUpperCase();
      let r;
      try { r = await route(verb, url, client); } catch (e) { r = fail(e); }
      return verb === 'HEAD' ? { ...r, body: Buffer.alloc(0) } : r;
    },
    refresh,
    /** Background refresh every `intervalMs` (timer unref'd so it never keeps the process alive). */
    start(intervalMs = 30 * 60_000) { if (!timer) { timer = setInterval(() => { refresh().catch(() => {}); }, Math.max(60_000, intervalMs)); timer.unref?.(); refresh().catch(() => {}); } },
    stop() { if (timer) clearInterval(timer); timer = null; },
    manifest: buildManifest,
  };
}
