// Dynamic catalog feed: connects the catalog client (content/catalog-client.ts) to the CatalogService
// the screens read. Rows load progressively, page by page; search, title details and seasons load on
// demand. Everything arrives through CatalogService.merge, which is METADATA ONLY: it never changes
// availability, sources or Lane A eligibility.
// Results that come back for a superseded query, after stop(), or after the timeout are dropped. The
// number of titles the feed adds is bounded.
// Bundled results are skipped because the service already holds the bundled part.
// NETWORK STAYS CLOSED: no entry point creates a real transport until DEC-24 is accepted.
import type { CatalogClient, RowPage, Source } from '../content/catalog-client';
import type { CatalogEntry } from '../catalog/unified';
import type { DiscoveryRow, WorkExtras } from '../content/tmdb-part';
import type { WorkKey } from '../identity/work-key';
import type { CatalogService } from './catalog-service';

export const FEED_LIMITS = Object.freeze({ works: 1000, rowPages: 3, timeoutMs: 1500 });
const DISCOVERY = new Set<string>(['trending-movies', 'trending-series', 'popular-movies', 'popular-series', 'top_rated-movies', 'top_rated-series']);
export type FeedChange = 'rows' | 'search' | 'details';

export interface CatalogFeedOptions {
  client: Pick<CatalogClient, 'rows' | 'search' | 'title' | 'season'>;
  catalog: CatalogService;
  /** Called after a merge that changed the catalog. Screens decide when to show it (never under focus). */
  onChange?: (what: FeedChange) => void;
  timeoutMs?: number;
  maxWorks?: number;
  setTimer?: (fn: () => void, ms: number) => unknown;
  clearTimer?: (handle: unknown) => void;
}

export function createCatalogFeed(o: CatalogFeedOptions) {
  const timeoutMs = Math.max(100, Math.min(o.timeoutMs ?? FEED_LIMITS.timeoutMs, 10_000)), maxWorks = o.maxWorks ?? FEED_LIMITS.works;
  const setTimer = o.setTimer ?? ((fn: () => void, ms: number) => setTimeout(fn, ms));
  const clearTimer = o.clearTimer ?? ((h: unknown) => clearTimeout(h as ReturnType<typeof setTimeout>));
  const added = new Set<WorkKey>();
  const stats = { merges: 0, dropped: 0, timeouts: 0, capped: 0, errors: 0 };
  let stopped = false, searchSeq = 0;

  /** Resolves null on timeout or error; the late result is ignored. */
  function bounded<T>(p: Promise<T>): Promise<T | null> {
    return new Promise(resolve => {
      let done = false;
      const h = setTimer(() => { if (!done) { done = true; stats.timeouts++; resolve(null); } }, timeoutMs);
      p.then(v => { if (!done) { done = true; clearTimer(h); resolve(v); } }, () => { if (!done) { done = true; clearTimer(h); stats.errors++; resolve(null); } });
    });
  }
  /** New titles beyond the bound are skipped; titles already in the catalog may still gain metadata. */
  function admit(entries: readonly CatalogEntry[]): CatalogEntry[] {
    return entries.filter(e => {
      if (o.catalog.get(e.workKey) || added.has(e.workKey)) return true;
      if (added.size >= maxWorks) { stats.capped++; return false; }
      added.add(e.workKey); return true;
    });
  }
  function merge(what: FeedChange, part: { entries: readonly CatalogEntry[]; rows?: DiscoveryRow[]; extras?: Map<WorkKey, WorkExtras> }): boolean {
    if (stopped) return false;
    const changed = o.catalog.merge({ ...part, entries: admit(part.entries) });
    if (changed) { stats.merges++; o.onChange?.(what); }
    return changed;
  }
  const fresh = (source: Source) => source !== 'bundled';

  /** Discovery rows, page by page (each page is merged and announced as it arrives). */
  async function start(): Promise<void> {
    let cursor: string | null = null;
    for (let page = 0; page < FEED_LIMITS.rowPages && !stopped; page++) {
      const r: { rows: RowPage[]; next: string | null; source: Source } | null = await bounded(o.client.rows(cursor));
      if (!r || stopped || !fresh(r.source)) return;
      const rows = r.rows.filter(x => DISCOVERY.has(x.id)).map(x => ({ id: x.id as DiscoveryRow['id'], keys: x.items.map(e => e.workKey) }));
      merge('rows', { entries: r.rows.flatMap(x => x.items), rows });
      if (!r.next) return;
      cursor = r.next;
    }
  }
  /** Remote search for `q`; true when new or richer titles were merged and `q` is still the latest query. */
  async function search(q: string): Promise<boolean> {
    const mine = ++searchSeq;
    const r = await bounded(o.client.search(q));
    if (!r || mine !== searchSeq) { if (r) stats.dropped++; return false; }
    return fresh(r.source) && merge('search', { entries: r.items });
  }
  /** Title details on demand (backdrop, cast, seasons ...). */
  async function details(key: WorkKey): Promise<boolean> {
    const r = await bounded(o.client.title(key));
    if (!r || !fresh(r.source) || r.entry.workKey !== key) return false;
    return merge('details', { entries: [r.entry], extras: new Map([[key, r.extras]]) });
  }
  /** One season's episodes, merged into the title's extras. */
  async function season(key: WorkKey, n: number): Promise<boolean> {
    const x = o.catalog.extras(key);
    if (!x) return false;
    const r = await bounded(o.client.season(key, n));
    if (!r || !fresh(r.source)) return false;
    const now = o.catalog.extras(key) ?? x, known = now.seasons.some(z => z.number === n);
    const seasons = known ? now.seasons.map(z => (z.number === n ? { ...z, episodes: r.season.episodes, episodeCount: Math.max(z.episodeCount, r.season.episodes.length) } : z))
      : [...now.seasons, r.season].sort((a, b) => a.number - b.number);
    const entry = o.catalog.get(key);
    return !!entry && merge('details', { entries: [entry], extras: new Map([[key, { ...now, seasons }]]) });
  }
  return { start, search, details, season, stats, stop: () => { stopped = true; }, added: () => added.size };
}
export type CatalogFeed = ReturnType<typeof createCatalogFeed>;
