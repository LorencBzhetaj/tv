// Dynamic catalog client for LORI TV (DEC-09 metadata, DEC-10 signed update feed). Talks to ONE catalog
// origin (services/catalog-api) through a transport interface, so metadata changes never need a rebuild
// or reinstall. NETWORK STAYS CLOSED: nothing here creates a real transport and no entry point wires
// this client up until DEC-24 is accepted (see docs/DEC-24-NETWORK-GATE-PROPOSAL.md).
//
// Rules:
//  - Every response is untrusted: size-capped, strictly shaped, parsed with the tmdb-part rules.
//  - Network metadata is used only while a verified, unexpired signed control (catalog-trust) is held;
//    otherwise, and whenever the network fails without a cached copy, the bundled TMDB part is used.
//  - Revoked work keys (signed revocations) are hidden from every result, cached or bundled.
//  - METADATA NEVER GRANTS PLAYBACK: every entry is 'unavailable' with no sources.
//  - Bounded LRU metadata cache in the KeyValueStore; stale copies are served when the network fails.
import type { KeyValueStore } from '../storage/kv';
import type { CatalogEntry } from '../catalog/unified';
import type { WorkKey } from '../identity/work-key';
import { ROW_ID as SHARED_ROW_ID, rowKind, parseWork, parseEpisodes, type ImageRule, type SeasonInfo, type TmdbPart, type WorkExtras } from './tmdb-part';
import { createCatalogCache, verifyPublication, type TrustAnchors } from './catalog-trust';

/** One GET against the catalog origin. `path` always starts with '/v1/'. Throws on network failure. */
export interface CatalogTransport { get(path: string, signal?: AbortSignal): Promise<{ status: number; body: string }> }
export interface Scheduler { set(fn: () => void, ms: number): unknown; clear(handle: unknown): void }
export type Source = 'network' | 'cache' | 'stale' | 'bundled';
export interface RowPage { id: string; title: string; kind: 'movie' | 'series'; items: CatalogEntry[]; next: string | null }
export interface UpdateResult { status: 'updated' | 'unchanged' | 'rejected' | 'unreachable'; reason?: string; sequence?: number }

export const CATALOG_ADDON_ID = 'lori-catalog';
/** Image policy: one allow-listed TMDB size per use, served by the catalog origin's proxy (immutable, long-lived HTTP cache). */
export const IMAGE_POLICY = Object.freeze({
  sizes: Object.freeze({ poster: 'w342', backdrop: 'w780', still: 'w300', profile: 'w185' }),
  allowed: Object.freeze(['w185', 'w300', 'w342', 'w780']),
  /** At most this many images are warmed ahead of focus (the rest load on demand). */
  maxPrefetch: 12,
});
export const CLIENT_LIMITS = Object.freeze({ responseBytes: 512 * 1024, manifestFileBytes: 64 * 1024, cacheEntries: 300, cacheBytes: 2 * 1024 * 1024, rows: 10, rowItems: 40, query: 100, maxStaleMs: 7 * 86400e3 });
export const CLIENT_TTL = Object.freeze({ rows: 3600e3, search: 1800e3, title: 86400e3, season: 86400e3 });
const ROW_TITLES: Readonly<Record<string, string>> = { 'trending-movies': 'Trending movies', 'trending-series': 'Trending series', 'popular-movies': 'Popular movies', 'popular-series': 'Popular series', 'top_rated-movies': 'Top rated movies', 'top_rated-series': 'Top rated series' };

/** Shared row grammar (tmdb-part.ts). */
const ROW_ID = SHARED_ROW_ID;
const CURSOR = /^[0-9]{1,3}$/;
const KEY = /^(m|s):tmdb:[1-9][0-9]{0,9}$/;
const REF = /^(w185|w300|w342|w780)\/([A-Za-z0-9_-]{1,80}\.(?:jpg|jpeg|png|webp))$/;
const FILE = /^\/?([A-Za-z0-9_-]{1,80}\.(?:jpg|jpeg|png|webp))$/;
const ORIGIN = /^(https:\/\/[a-z0-9.-]{1,253}(:[0-9]{1,5})?|http:\/\/(127\.0\.0\.1|localhost)(:[0-9]{1,5})?)$/;
const obj = (v: unknown): v is Record<string, unknown> => !!v && typeof v === 'object' && !Array.isArray(v);
const arr = (v: unknown): unknown[] => (Array.isArray(v) ? v : []);
const text = (v: unknown, max: number) => (typeof v === 'string' ? v.replace(/[\x00-\x1f\x7f]/g, ' ').trim().slice(0, max) : '');
const nextCursor = (v: unknown) => (typeof v === 'string' && CURSOR.test(v) ? v : null);

export function normalizeQuery(q: string): string | null {
  const s = typeof q === 'string' ? q.normalize('NFC').replace(/[\x00-\x1f\x7f]/g, ' ').replace(/\s+/g, ' ').trim() : '';
  return s && s.length <= CLIENT_LIMITS.query ? s : null;
}

interface CacheIndex { order: Array<[string, number]> }
interface CacheRecord { at: number; body: string }
interface Trust { revoked: ReadonlySet<string>; network: boolean }
interface ClientState { contentVersion: string | null; sequence: number }

export interface CatalogClientOptions {
  transport: CatalogTransport;
  /** The single catalog origin (CSP connect-src and img-src). */
  origin: string;
  kv: KeyValueStore;
  trust: TrustAnchors;
  /** Trusted time (ms). */
  nowMs: () => number;
  /** Bundled TMDB part: offline fixture and fallback. */
  fallback?: TmdbPart | null;
  cacheEntries?: number;
  cacheBytes?: number;
  /** A newer signed catalog version was accepted while polling: lists may be read again. */
  onUpdate?: () => void;
}

export function createCatalogClient(o: CatalogClientOptions) {
  if (!ORIGIN.test(o.origin)) throw new Error('CATALOG_ORIGIN_INVALID');
  const origin = o.origin, kv = o.kv, now = o.nowMs;
  const maxEntries = o.cacheEntries ?? CLIENT_LIMITS.cacheEntries, maxBytes = o.cacheBytes ?? CLIENT_LIMITS.cacheBytes;
  const trustCache = createCatalogCache({ kv, addonId: CATALOG_ADDON_ID, nowMs: now });
  const INDEX = 'catalog-client/index', STATE = 'catalog-client/state', ENTRY = 'catalog-client/meta:';
  const fallback = o.fallback ?? null;
  const stats = { network: 0, cacheHits: 0, stale: 0, bundled: 0, rejected: 0, evicted: 0 };
  let lastTrustAttempt = -Infinity, trustCheck: Promise<unknown> | null = null;

  // ---- images ------------------------------------------------------------------------------
  /** `ref` is 'w342/abc.jpg' (as the API sends it) or a bare file name; `size` overrides the size. */
  function imageUrl(ref: string | null | undefined, size?: string): string | null {
    if (typeof ref !== 'string') return null;
    const m = REF.exec(ref), f = m ? m[2] : FILE.exec(ref)?.[1];
    const s = size ?? m?.[1] ?? IMAGE_POLICY.sizes.poster;
    if (!f || !IMAGE_POLICY.allowed.includes(s)) return null;
    return `${origin}/v1/image/${s}/${f}`;
  }
  const remoteImage: ImageRule = v => (typeof v === 'string' && REF.test(v) ? imageUrl(v) : null);
  /** Bounded list of image URLs worth warming (posters first). */
  const prefetchList = (entries: readonly CatalogEntry[], max: number = IMAGE_POLICY.maxPrefetch) =>
    entries.map(e => e.posterUrl).filter((u): u is string => typeof u === 'string' && u.startsWith(`${origin}/v1/image/`)).slice(0, Math.max(0, Math.min(max, IMAGE_POLICY.maxPrefetch)));

  // ---- bounded LRU in the KeyValueStore ---------------------------------------------------
  // Index read-modify-write is serialized: concurrent rows/search/title calls must not lose an update
  // (a lost index entry would escape the LRU bound).
  let queue: Promise<unknown> = Promise.resolve();
  function serial<T>(fn: () => Promise<T>): Promise<T> { const r = queue.then(fn, fn); queue = r.catch(() => undefined); return r; }
  // The order lives in memory and is written with the next stored answer: a cache read must not cost a write.
  let order: CacheIndex | null = null;
  async function index(): Promise<CacheIndex> { if (!order) { const i = await kv.get<CacheIndex>(INDEX); order = i && Array.isArray(i.order) ? i : { order: [] }; } return order; }
  const cacheGet = (path: string): Promise<CacheRecord | null> => serial(async () => {
    const r = await kv.get<CacheRecord>(ENTRY + path);
    if (!r || typeof r.body !== 'string' || !Number.isFinite(r.at)) return null;
    const i = await index(), at = i.order.findIndex(([p]) => p === path);
    if (at >= 0) { const [hit] = i.order.splice(at, 1); i.order.push(hit!); }
    return r;
  });
  const cachePut = (path: string, body: string): Promise<void> => serial(async () => {
    const size = body.length * 2;
    if (size > maxBytes / 4) return;
    const i = await index();
    i.order = i.order.filter(([p]) => p !== path);
    i.order.push([path, size]);
    let total = i.order.reduce((n, [, s]) => n + s, 0);
    while (i.order.length > maxEntries || total > maxBytes) { const [p, s] = i.order.shift()!; total -= s; await kv.delete(ENTRY + p); stats.evicted++; }
    await kv.put(ENTRY + path, { at: now(), body } satisfies CacheRecord);
    await kv.put(INDEX, i);
  });
  const cachePurge = (match: (path: string) => boolean): Promise<void> => serial(async () => {
    const i = await index(), keep: Array<[string, number]> = [];
    for (const [p, s] of i.order) { if (match(p)) await kv.delete(ENTRY + p); else keep.push([p, s]); }
    i.order = keep; await kv.put(INDEX, i);
  });

  // ---- trust ----------------------------------------------------------------------------------
  /**
   * Network metadata needs a verified, unexpired control. After a control has once been verified but has
   * since expired (e.g. a long offline spell), cached copies may still be read (no network requests);
   * sticky revocations apply either way. Null: no control ever verified, so only the bundle is used.
   */
  async function trusted(): Promise<Trust | null> {
    let good = await trustCache.lastKnownGood();
    // Concurrent calls share one in-flight check (otherwise all but the first fall back to the bundle).
    if (!good && !trustCheck && now() - lastTrustAttempt > 60_000) { lastTrustAttempt = now(); trustCheck = checkForUpdate().catch(() => null).finally(() => { trustCheck = null; }); }
    if (!good && trustCheck) { await trustCheck; good = await trustCache.lastKnownGood(); }
    if (good) return { revoked: good.revoked, network: true };
    return (await readState()).sequence > 0 ? { revoked: await trustCache.revoked(), network: false } : null;
  }
  async function readState(): Promise<ClientState> { return (await kv.get<ClientState>(STATE)) ?? { contentVersion: null, sequence: 0 }; }

  async function checkForUpdate(): Promise<UpdateResult> {
    let res: { status: number; body: string };
    try { res = await o.transport.get('/v1/manifest'); } catch { return { status: 'unreachable' }; }
    if (res.status !== 200 || typeof res.body !== 'string' || res.body.length > CLIENT_LIMITS.responseBytes) return { status: 'unreachable', reason: `HTTP_${res.status}` };
    let doc: unknown; try { doc = JSON.parse(res.body); } catch { stats.rejected++; return { status: 'rejected', reason: 'MANIFEST_INVALID' }; }
    if (!obj(doc) || doc.schema !== 1 || !obj(doc.files)) { stats.rejected++; return { status: 'rejected', reason: 'MANIFEST_INVALID' }; }
    const files: Record<string, string> = {};
    const names = Object.keys(doc.files);
    if (names.length > 4) { stats.rejected++; return { status: 'rejected', reason: 'MANIFEST_INVALID' }; }
    for (const n of names) { const v = doc.files[n]; if (typeof v !== 'string' || v.length > CLIENT_LIMITS.manifestFileBytes) { stats.rejected++; return { status: 'rejected', reason: 'MANIFEST_INVALID' }; } files[n] = v; }
    const verified = await verifyPublication(files, o.trust);
    if (!verified.ok) { stats.rejected++; return { status: 'rejected', reason: verified.reason }; }
    if (verified.control.addonId !== CATALOG_ADDON_ID) { stats.rejected++; return { status: 'rejected', reason: 'ADDON_MISMATCH' }; }
    let catalog: unknown; try { catalog = JSON.parse(files['catalog.json'] ?? 'null'); } catch { catalog = null; }
    const cv = obj(catalog) && catalog.schema === 1 && typeof catalog.contentVersion === 'string' && /^[0-9a-f]{8,64}$/.test(catalog.contentVersion) ? catalog.contentVersion : null;
    if (!cv) { stats.rejected++; return { status: 'rejected', reason: 'CATALOG_INVALID' }; }
    const accepted = await trustCache.accept(files, verified.control);
    if (!accepted.ok) { stats.rejected++; return { status: 'rejected', reason: accepted.reason }; }
    const prev = await readState();
    if (prev.sequence === verified.control.sequence) return { status: 'unchanged', sequence: prev.sequence };
    // New content: lists and search results are refetched; titles and seasons stay (TTL-bound).
    if (prev.contentVersion !== cv) await cachePurge(p => p.startsWith('/v1/rows') || p.startsWith('/v1/search'));
    await kv.put(STATE, { contentVersion: cv, sequence: verified.control.sequence } satisfies ClientState);
    refreshAfterMs = obj(catalog) && Number.isInteger(catalog.refreshAfterSec) && (catalog.refreshAfterSec as number) >= 60 && (catalog.refreshAfterSec as number) <= 86400 ? (catalog.refreshAfterSec as number) * 1000 : refreshAfterMs;
    return { status: 'updated', sequence: verified.control.sequence };
  }
  let refreshAfterMs = 30 * 60_000;

  // ---- fetch with cache -------------------------------------------------------------------
  type Fetched = { doc: Record<string, unknown>; source: Source } | { gone: true } | null;
  /** Fresh cache → network → stale cache → null (caller falls back to the bundle). 404/410 → gone. */
  const inflight = new Map<string, { controller: AbortController; users: number; result: Promise<Fetched> }>();
  /** Two identical requests at once share one answer. */
  async function fetchJson(path: string, ttl: number, network: boolean, signal?: AbortSignal): Promise<Fetched> {
    if (signal?.aborted) return null;
    const key = network + ' ' + path;
    let entry = inflight.get(key);
    if (!entry) {
      const controller = new AbortController();
      entry = { controller, users: 0, result: readJson(path, ttl, network, controller.signal) };
      inflight.set(key, entry);
    }
    const job = entry;
    job.users++;
    let released = false;
    const release = () => {
      if (released) return;
      released = true;
      if (--job.users === 0) {
        if (inflight.get(key) === job) inflight.delete(key);
        if (signal?.aborted) job.controller.abort();
      }
    };
    let cancel: (() => void) | undefined;
    try {
      if (!signal) return await job.result;
      const aborted = new Promise<null>(resolve => {
        cancel = () => { release(); resolve(null); };
        signal.addEventListener('abort', cancel, { once: true });
      });
      return await Promise.race([job.result, aborted]);
    } finally {
      if (cancel) signal?.removeEventListener('abort', cancel);
      release();
    }
  }
  async function readJson(path: string, ttl: number, network: boolean, signal: AbortSignal): Promise<Fetched> {
    const hit = await cacheGet(path);
    if (signal.aborted) return null;
    const parse = (body: string) => { try { const d: unknown = JSON.parse(body); return obj(d) && d.schema === 1 ? d : null; } catch { return null; } };
    if (network && hit && now() - hit.at < ttl) { const d = parse(hit.body); if (d) { stats.cacheHits++; return { doc: d, source: 'cache' }; } }
    if (network) try {
      const res = await o.transport.get(path, signal);
      if (signal.aborted) return null;
      if (res.status === 404 || res.status === 410 || (res.status === 409 && path.includes('/season/'))) {
        await cachePurge(p => p === path); return { gone: true };
      }
      if (res.status === 200 && typeof res.body === 'string' && res.body.length <= CLIENT_LIMITS.responseBytes) {
        const d = parse(res.body);
        if (d) { stats.network++; await cachePut(path, res.body); return { doc: d, source: 'network' }; }
      }
      stats.rejected++;
    } catch { /* network failure: stale copy or bundle */ }
    if (hit && now() - hit.at < CLIENT_LIMITS.maxStaleMs) { const d = parse(hit.body); if (d) { stats.stale++; return { doc: d, source: 'stale' }; } }
    return null;
  }
  const items = (v: unknown, revoked: ReadonlySet<string>): CatalogEntry[] => {
    const out: CatalogEntry[] = [], seen = new Set<string>();
    for (const w of arr(v).slice(0, CLIENT_LIMITS.rowItems)) {
      const r = parseWork(w, remoteImage);
      if (r.ok && !revoked.has(r.entry.workKey) && !seen.has(r.entry.workKey)) { seen.add(r.entry.workKey); out.push(r.entry); }
    }
    return out;
  };
  const rowOf = (r: Record<string, unknown>, revoked: ReadonlySet<string>): RowPage | null => {
    if (typeof r.id !== 'string' || !ROW_ID.test(r.id)) return null;
    return { id: r.id, title: text(r.title, 80) || ROW_TITLES[r.id] || r.id, kind: r.kind === 'series' ? 'series' : 'movie', items: items(r.items, revoked), next: nextCursor(r.next) };
  };

  // ---- bundled fallback -------------------------------------------------------------------
  async function bundledRevoked(): Promise<ReadonlySet<string>> { return trustCache.revoked(); }
  async function bundledRows(start: number): Promise<{ rows: RowPage[]; next: string | null; source: Source }> {
    stats.bundled++;
    const revoked = await bundledRevoked(), byKey = new Map((fallback?.entries ?? []).map(e => [e.workKey, e]));
    const all = (fallback?.rows ?? []).map(r => ({ id: r.id, title: r.title ?? ROW_TITLES[r.id] ?? r.id, kind: rowKind(r.id),
      items: r.keys.filter(k => !revoked.has(k)).map(k => byKey.get(k)).filter((e): e is CatalogEntry => !!e), next: null }));
    return { rows: all.slice(start, start + 4), next: start + 4 < all.length ? String(start + 4) : null, source: 'bundled' };
  }

  // ---- public API -------------------------------------------------------------------------
  /** A page of discovery rows (each with its first page of items). */
  async function rows(cursor: string | null = null, signal?: AbortSignal): Promise<{ rows: RowPage[]; next: string | null; source: Source }> {
    if (cursor !== null && !CURSOR.test(cursor)) throw new Error('BAD_CURSOR');
    const start = Number(cursor ?? 0), trust = await trusted(), revoked = trust?.revoked ?? new Set<string>();
    if (trust) {
      const r = await fetchJson(`/v1/rows${cursor ? `?cursor=${cursor}` : ''}`, CLIENT_TTL.rows, trust.network, signal);
      if (r && 'doc' in r) return { rows: arr(r.doc.rows).filter(obj).map(x => rowOf(x, revoked)).filter((x): x is RowPage => !!x).slice(0, CLIENT_LIMITS.rows), next: nextCursor(r.doc.next), source: r.source };
    }
    return bundledRows(start);
  }
  /** One row, one page. */
  async function row(id: string, cursor: string | null = null, signal?: AbortSignal): Promise<(RowPage & { source: Source }) | null> {
    if (!ROW_ID.test(id) || (cursor !== null && !CURSOR.test(cursor))) throw new Error('BAD_ROW');
    const trust = await trusted(), revoked = trust?.revoked ?? new Set<string>();
    if (trust) {
      const r = await fetchJson(`/v1/rows/${id}${cursor ? `?cursor=${cursor}` : ''}`, CLIENT_TTL.rows, trust.network, signal);
      if (r && 'gone' in r) return null;
      if (r) { const page = rowOf(r.doc, revoked); if (page && page.id === id) return { ...page, source: r.source }; }
    }
    if (cursor && cursor !== '1') return { id, title: ROW_TITLES[id] ?? id, kind: id.includes('series') ? 'series' : 'movie', items: [], next: null, source: 'bundled' };
    const b = (await bundledRows(0)).rows.concat((await bundledRows(4)).rows).find(x => x.id === id);
    return b ? { ...b, source: 'bundled' } : null;
  }
  async function search(q: string, cursor: string | null = null, signal?: AbortSignal): Promise<{ query: string; items: CatalogEntry[]; next: string | null; source: Source }> {
    const query = normalizeQuery(q);
    if (!query || (cursor !== null && !CURSOR.test(cursor))) throw new Error('BAD_QUERY');
    const trust = await trusted(), revoked = trust?.revoked ?? new Set<string>();
    if (trust) {
      const r = await fetchJson(`/v1/search?q=${encodeURIComponent(query)}${cursor ? `&cursor=${cursor}` : ''}`, CLIENT_TTL.search, trust.network, signal);
      if (r && 'doc' in r) return { query, items: items(r.doc.items, revoked), next: nextCursor(r.doc.next), source: r.source };
    }
    stats.bundled++;
    const needle = query.toLowerCase(), rev = await bundledRevoked();
    const hits = cursor && cursor !== '1' ? [] : (fallback?.entries ?? []).filter(e => !rev.has(e.workKey) && e.title.toLowerCase().includes(needle)).slice(0, 20);
    return { query, items: hits, next: null, source: 'bundled' };
  }
  /** Details on demand. Null when unknown, withdrawn (404/410) or revoked. */
  async function title(key: WorkKey, signal?: AbortSignal): Promise<{ entry: CatalogEntry; extras: WorkExtras; source: Source } | null> {
    if (!KEY.test(key)) throw new Error('BAD_KEY');
    const trust = await trusted(), revoked = trust?.revoked ?? new Set<string>();
    if (trust) {
      if (revoked.has(key)) return null;
      const r = await fetchJson(`/v1/title/${key}`, CLIENT_TTL.title, trust.network, signal);
      if (r && 'gone' in r) return null;
      if (r) { const w = parseWork(r.doc.work, remoteImage); if (w.ok && w.entry.workKey === key) return { entry: w.entry, extras: w.extras, source: r.source }; }
    }
    return bundledTitle(key);
  }
  async function bundledTitle(key: WorkKey): Promise<{ entry: CatalogEntry; extras: WorkExtras; source: Source } | null> {
    stats.bundled++;
    if ((await bundledRevoked()).has(key)) return null;
    const entry = fallback?.entries.find(e => e.workKey === key), extras = fallback?.extras.get(key);
    return entry && extras ? { entry, extras, source: 'bundled' } : null;
  }
  async function season(key: WorkKey, n: number, signal?: AbortSignal): Promise<{ season: SeasonInfo; source: Source } | null> {
    if (!/^s:tmdb:[1-9][0-9]{0,9}$/.test(key) || !Number.isInteger(n) || n < 0 || n > 500) throw new Error('BAD_SEASON');
    const trust = await trusted(), revoked = trust?.revoked ?? new Set<string>();
    if (trust) {
      if (revoked.has(key)) return null;
      const first = `/v1/title/${key}/season/${n}?offset=0`;
      const r = await fetchJson(first, CLIENT_TTL.season, trust.network, signal);
      if (r && 'gone' in r) return null;
      const s = r?.doc.season;
      if (r && obj(s) && s.seriesKey === key && s.number === n) {
        if (!Array.isArray(s.episodes) || typeof s.revision !== 'string' || !/^[a-f0-9]{64}$/.test(s.revision) ||
            typeof s.total !== 'number' || !Number.isSafeInteger(s.total) || s.total < 0 || s.total > 5000) return null;
        const episodes = parseEpisodes(s.episodes);
        const seen = new Set(episodes.map(e => e.number));
        if (seen.size !== s.episodes.length) return null;
        let offset = s.nextOffset;
        for (let page = 1; offset != null; page++) {
          if (page >= 32 || offset !== episodes.length || !offset || signal?.aborted) return null;
          const next = await fetchJson(`/v1/title/${key}/season/${n}?offset=${offset}&revision=${s.revision}`, CLIENT_TTL.season, trust.network, signal);
          if (!next || !('doc' in next)) { await cachePurge(p => p === first); return null; }
          const part = next.doc.season;
          if (!obj(part) || part.revision !== s.revision || part.total !== s.total || part.seriesKey !== key || part.number !== n || !Array.isArray(part.episodes)) return null;
          const batch = parseEpisodes(part.episodes);
          if (!batch.length || batch.length !== part.episodes.length || episodes.length + batch.length > 5000) return null;
          for (const e of batch) {
            if (seen.has(e.number)) return null;
            seen.add(e.number);
            episodes.push(e);
          }
          offset = part.nextOffset;
        }
        if (offset !== null || episodes.length !== s.total || signal?.aborted) return null;
        return { season: { number: n, name: text(s.name, 120), episodeCount: episodes.length, airDate: null, episodes }, source: r.source };
      }
    }
    const b = await bundledTitle(key), s = b?.extras.seasons.find(x => x.number === n);
    return s ? { season: s, source: 'bundled' } : null;
  }

  /** Polls the signed update feed: refreshAfterSec from the catalog on success, exponential backoff (1 min .. interval) on failure. */
  function startPolling(scheduler: Scheduler): () => void {
    let handle: unknown = null, stopped = false, backoff = 60_000;
    const tick = async () => {
      if (stopped) return;
      const r = await checkForUpdate().catch((): UpdateResult => ({ status: 'unreachable' }));
      if (stopped) return;
      if (r.status === 'updated') { try { o.onUpdate?.(); } catch { /* UI faults never stop polling. */ } }
      const ok = r.status === 'updated' || r.status === 'unchanged';
      const delay = ok ? refreshAfterMs : backoff;
      backoff = ok ? 60_000 : Math.min(backoff * 2, refreshAfterMs);
      handle = scheduler.set(() => { void tick(); }, delay);
    };
    handle = scheduler.set(() => { void tick(); }, 0);
    return () => { stopped = true; if (handle !== null) scheduler.clear(handle); };
  }

  return { rows, row, search, title, season, imageUrl, prefetchList, checkForUpdate, startPolling, stats,
    /** Cached metadata entries (for diagnostics). */
    cacheSize: async () => (await index()).order.length };
}
export type CatalogClient = ReturnType<typeof createCatalogClient>;
