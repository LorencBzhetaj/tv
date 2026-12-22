// Package 3B / B5 step 1: the starter catalog as files in the package instead of a string inside app.js.
// B4 measured about 12.7 s of cold start for compiling 27.5 MB of script and 0.3 s for reading the same data
// as a file. The index (cards, filters, search) is read at start; details and a season's episodes are read when
// a title or season is opened, and only a bounded number stay in memory.
// Written by the publisher (pack.mjs). Files are treated as untrusted: fixed names, size caps and
// the tmdb-part parsing rules. METADATA ONLY: nothing here makes a title playable, and no address is contacted.
import type { CatalogEntry } from '../catalog/unified';
import type { CatalogService } from '../app/catalog-service';
import type { WorkKey } from '../identity/work-key';
import { packagedImage, parseEpisodes, parseTmdbPart, parseWork, TMDB_LIMITS, type EpisodeInfo, type TmdbPart, type WorkExtras } from './tmdb-part';

export const PACKAGED_LIMITS = Object.freeze({ indexBytes: 4 * 1024 * 1024, fileBytes: 2 * 1024 * 1024, details: 40, shards: 2, timeoutMs: 3000, seasonFiles: 12 });
const FILE = /^(index|titles\/[0-9]{1,3}|seasons\/[1-9][0-9]{0,9}-[0-9]{1,3})\.json$/;
/** Reads one packaged file ('titles/3.json') as text; rejects when it is missing. */
export type PackagedRead = (file: string) => Promise<string>;
const obj = (v: unknown): v is Record<string, unknown> => !!v && typeof v === 'object' && !Array.isArray(v);

/** Reader over fetch for the app's own package (connect-src 'self'); never an outside address. */
export function packagedReader(get: (path: string) => Promise<{ ok: boolean; status: number; text(): Promise<string> }>, dir = 'data/'): PackagedRead {
  return async file => {
    if (!FILE.test(file)) throw new Error('PACKAGED_NAME');
    const r = await get(dir + file);
    // Package files answer with status 0 on some web runtimes.
    if (!r.ok && r.status !== 0) throw new Error('PACKAGED_MISSING');
    const text = await r.text();
    if (!text || text.length > (file === 'index.json' ? PACKAGED_LIMITS.indexBytes : PACKAGED_LIMITS.fileBytes)) throw new Error('PACKAGED_SIZE');
    return text;
  };
}
const json = (text: string): Record<string, unknown> => { const d: unknown = JSON.parse(text); if (!obj(d) || d.schema !== 2) throw new Error('PACKAGED_INVALID'); return d; };

export interface PackagedIndex { part: TmdbPart; shard: Map<WorkKey, number> }
/** `trim` is the Dev benchmark's size limit (bench-limit.ts). */
export function parsePackagedIndex(text: string, nowMs: number, trim?: (doc: unknown) => unknown): { ok: true; index: PackagedIndex } | { ok: false; reason: string } {
  let doc: Record<string, unknown>;
  try { doc = json(text); } catch { return { ok: false, reason: 'PACKAGED_INVALID' }; }
  const works = (Array.isArray(doc.works) ? doc.works : []).filter(obj), shard = new Map<WorkKey, number>();
  for (const w of works) if (typeof w.workKey === 'string' && Number.isInteger(w.d) && (w.d as number) >= 0 && (w.d as number) < 1000) shard.set(w.workKey, w.d as number);
  const full = { ...doc, schema: 1, works: works.map(w => ({ ...w, playable: false })) };
  const r = parseTmdbPart(trim ? trim(full) : full, nowMs);
  return r.ok ? { ok: true, index: { part: r.part, shard } } : r;
}

/** Details and seasons on demand, with the same shape as the network feed (app/catalog-feed.ts). */
export function createPackagedFeed(o: { read: PackagedRead; catalog: CatalogService; index: PackagedIndex; maxDetails?: number; timeoutMs?: number }) {
  const maxDetails = o.maxDetails ?? PACKAGED_LIMITS.details, timeoutMs = o.timeoutMs ?? PACKAGED_LIMITS.timeoutMs;
  // Screens use the canonical key (a LORI film may stand for a TMDB one); the files use the TMDB key.
  const raw = new Map<WorkKey, WorkKey>();
  for (const k of o.index.shard.keys()) { const c = o.catalog.canonical(k); if (!raw.has(c)) raw.set(c, k); }
  const open = new Map<WorkKey, { files: Map<number, number[]> }>(); // insertion order = least recently used first
  const shards = new Map<number, Promise<unknown[]>>(), stats = { reads: 0, errors: 0, evicted: 0 };
  const bounded = <T>(p: Promise<T>): Promise<T | null> => new Promise(resolve => {
    const h = setTimeout(() => resolve(null), timeoutMs);
    p.then(v => { clearTimeout(h); resolve(v); }, () => { clearTimeout(h); stats.errors++; resolve(null); });
  });
  function shard(n: number): Promise<unknown[]> {
    const hit = shards.get(n);
    if (hit) { shards.delete(n); shards.set(n, hit); return hit; }
    stats.reads++;
    const p = o.read(`titles/${n}.json`).then(t => { const w = json(t).works; return Array.isArray(w) ? w : []; });
    shards.set(n, p); p.catch(() => shards.delete(n));
    while (shards.size > PACKAGED_LIMITS.shards) shards.delete(shards.keys().next().value!);
    return p;
  }
  const put = (k: WorkKey, x: WorkExtras) => { const entry = o.catalog.get(k); return !!entry && o.catalog.merge({ entries: [], extras: new Map([[k, x]]) }); };
  const touch = (k: WorkKey) => { const v = open.get(k); if (v) { open.delete(k); open.set(k, v); } return v; };

  async function details(key: WorkKey): Promise<boolean> {
    const k = o.catalog.canonical(key), source = raw.get(k);
    if (!source) return false;
    if (touch(k)) return false;
    const works = await bounded(shard(o.index.shard.get(source)!));
    const w = works?.find(x => obj(x) && x.workKey === source);
    const r = w ? parseWork(w, packagedImage, 'packed-details') : null;
    if (!r?.ok || open.has(k)) return false;
    const summaries = (w as Record<string, unknown>).seasons;
    if (summaries !== undefined && (!Array.isArray(summaries) || summaries.length !== r.extras.seasons.length ||
        new Set(r.extras.seasons.map(s => s.number)).size !== summaries.length)) return false;
    const files = new Map<number, number[]>();
    for (const s of Array.isArray((w as Record<string, unknown>).seasons) ? (w as { seasons: unknown[] }).seasons : []) if (obj(s) && Number.isInteger(s.number) && Array.isArray(s.files))
    {
      const ids = s.files.filter((n): n is number => Number.isInteger(n) && n >= 0 && n < 1000);
      if (ids.length !== s.files.length || ids.length > PACKAGED_LIMITS.seasonFiles || new Set(ids).size !== ids.length) return false;
      files.set(s.number as number, ids);
    }
    open.set(k, { files });
    o.catalog.merge({ entries: [r.entry], extras: new Map([[source, r.extras]]) });
    while (open.size > maxDetails) {
      // The oldest title goes back to its index fields; opening it again reads the file again.
      const old = open.keys().next().value!; open.delete(old); stats.evicted++;
      const light = o.index.part.extras.get(raw.get(old)!); if (light) put(old, light);
    }
    return true;
  }
  /** One season's episodes. Only the season last opened keeps its episodes in memory. */
  async function season(key: WorkKey, n: number): Promise<boolean> {
    const k = o.catalog.canonical(key), source = raw.get(k);
    if (!source) return false;
    if (!open.has(k)) await details(k);
    const list = touch(k)?.files.get(n), id = /^s:tmdb:([1-9][0-9]{0,9})$/.exec(source)?.[1];
    if (!list?.length || !id) return false;
    const read = await bounded(Promise.all(list.map(async i => { stats.reads++; const d = json(await o.read(`seasons/${id}-${i}.json`)); return d.workKey === source && Array.isArray(d.parts) ? d.parts : []; })));
    const x = o.catalog.extras(k);
    if (!read || !x) return false;
    const episodes: EpisodeInfo[] = [];
    for (const parts of read) {
      const part = parts.filter(p => obj(p) && p.season === n);
      if (part.length !== 1 || !obj(part[0]) || !Array.isArray(part[0].episodes)) return false;
      const batch = parseEpisodes(part[0].episodes);
      if (!batch.length || batch.length !== part[0].episodes.length || episodes.length + batch.length > TMDB_LIMITS.episodes) return false;
      episodes.push(...batch);
    }
    if (!episodes.length || new Set(episodes.map(e => e.number)).size !== episodes.length) return false;
    return put(k, { ...x, seasons: x.seasons.map(z => (z.number === n ? { ...z, episodes } : z.episodes.length ? { ...z, episodes: [] } : z)) });
  }
  return { has: (key: WorkKey) => raw.has(o.catalog.canonical(key)), details, season, search: async (_q: string) => false, remote: false as const, stats, open: () => open.size };
}
export type PackagedFeed = ReturnType<typeof createPackagedFeed>;

/** What the screens use: packaged files, the catalog service, or both. */
export interface ScreenFeed { details(k: WorkKey): Promise<boolean>; season(k: WorkKey, n: number): Promise<boolean>; search(q: string): Promise<boolean>;
  pinNavigation?(key: WorkKey | null): void;
  /** False when search covers only the titles on this TV. */
  remote?: boolean;
  answers?(q: string): CatalogEntry[]; searchMore?(): Promise<boolean>; rowMore?(id: string): Promise<WorkKey[]>; searchState?(): { failed: boolean; more: boolean } }
/**
 * Packaged files answer first (no waiting); the catalog service answers for every other title and for search. A
 * packaged title is also refreshed from the service in the background: newer metadata shows on its next opening.
 */
export function combineFeeds(packaged: PackagedFeed | null, remote: ScreenFeed | null): ScreenFeed | null {
  if (!remote) return packaged;
  if (!packaged) return { ...remote, remote: true };
  return { ...remote, remote: true,
    details: async k => { if (!packaged.has(k)) return remote.details(k); const c = await packaged.details(k); if (c) void remote.details(k).catch(() => false); return c; },
    season: async (k, n) => (await packaged.season(k, n)) || remote.season(k, n) };
}
