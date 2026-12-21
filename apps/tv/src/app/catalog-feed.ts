// Dynamic catalog feed: connects the catalog client (content/catalog-client.ts) to the CatalogService
// the screens read. Rows load progressively, page by page; search, title details and seasons load on
// demand. Everything arrives through CatalogService.merge, which is METADATA ONLY: it never changes
// availability, sources or Lane A eligibility.
// Results that come back for a superseded query, after stop(), or after the timeout are dropped. The
// number of titles the feed adds is bounded: the least recently used ones are forgotten first, never a title on the
// watchlist or in progress.
// Bundled results are skipped because the service already holds the bundled part.
// NETWORK STAYS CLOSED: no entry point creates a real transport until DEC-24 is accepted.
import type { CatalogClient, RowPage, Source } from '../content/catalog-client';
import type { CatalogEntry } from '../catalog/unified';
import { ROW_ID, type DiscoveryRow, type WorkExtras } from '../content/tmdb-part';
import type { WorkKey } from '../identity/work-key';
import type { CatalogService } from './catalog-service';

export const FEED_LIMITS = Object.freeze({ works: 1000, rowPages: 3, timeoutMs: 1500, restore: 40 });
/** Reserve a bounded remote window even with a full 2,000-title packaged index. */
export const dynamicCapacity = (packaged: number) => Math.max(256, Math.min(FEED_LIMITS.works, 2000 - packaged));
export type FeedChange = 'rows' | 'search' | 'details';

export interface CatalogFeedOptions {
  client: Pick<CatalogClient, 'rows' | 'search' | 'title' | 'season'> & Partial<Pick<CatalogClient, 'row'>>;
  catalog: CatalogService;
  /** Called after a merge that changed the catalog. Screens decide when to show it (never under focus). */
  onChange?: (what: FeedChange) => void;
  /** Titles that must stay (watchlist, progress); asked only when the bound is reached. */
  protect?: () => Promise<ReadonlySet<WorkKey>>;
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
  let active: WorkKey | null = null;
  const stats = { merges: 0, dropped: 0, timeouts: 0, capped: 0, errors: 0, evicted: 0 };
  let kept: ReadonlySet<WorkKey> = new Set();
  /** Where to continue: the next page of the current search and of each row. */
  let more: { q: string; next: string } | null = null, searchFailed = false;
  /** What the service answered for the current query. It also knows translated and original titles the local index does not. */
  let answer: { q: string; keys: WorkKey[] } = { q: '', keys: [] };
  const rowNext = new Map<string, string>(), rowBusy = new Set<string>();
  let stopped = false, searchSeq = 0;

  /** Resolves null on timeout or error; the late result is ignored. */
  const pending = new Set<AbortController>(), searches = new Set<AbortController>();
  function bounded<T>(request: (signal: AbortSignal) => Promise<T>, search = false): Promise<T | null> {
    if (stopped) return Promise.resolve(null);
    const ctl = new AbortController();
    pending.add(ctl);
    if (search) searches.add(ctl);
    return new Promise(resolve => {
      const finish = (value: T | null) => {
        if (!pending.delete(ctl)) return;
        searches.delete(ctl);
        clearTimer(timer);
        resolve(value);
      };
      const timer = setTimer(() => { stats.timeouts++; ctl.abort(); }, timeoutMs);
      ctl.signal.addEventListener('abort', () => finish(null), { once: true });
      const failed = () => { if (!ctl.signal.aborted) stats.errors++; finish(null); };
      try { request(ctl.signal).then(finish, failed); } catch { failed(); }
    });
  }
  /** New titles beyond the bound are skipped; titles already in the catalog may still gain metadata. */
  function admit(entries: readonly CatalogEntry[]): CatalogEntry[] {
    const now = new Set(entries.map(e => e.workKey)), out: WorkKey[] = [];
    const list = entries.filter(e => {
      if (added.delete(e.workKey)) { added.add(e.workKey); return true; } // used again: newest
      if (o.catalog.get(e.workKey)) return true;
      if (added.size >= maxWorks) {
        let old: WorkKey | null = null;
        for (const k of added) if (k !== active && !now.has(k) && !kept.has(k)) { old = k; break; }
        if (!old) { stats.capped++; return false; }
        added.delete(old); out.push(old); stats.evicted++;
      }
      added.add(e.workKey); return true;
    });
    if (out.length) o.catalog.drop(out);
    return list;
  }
  function merge(what: FeedChange, part: { entries: readonly CatalogEntry[]; rows?: DiscoveryRow[]; extras?: Map<WorkKey, WorkExtras> }): boolean {
    if (stopped) return false;
    const changed = o.catalog.merge({ ...part, entries: admit(part.entries) });
    if (changed) { stats.merges++; o.onChange?.(what); }
    return changed;
  }
  /** Reads the protected titles when the next merge could reach the bound. */
  async function room(n: number): Promise<void> {
    if (added.size + n > maxWorks && o.protect) kept = await o.protect().catch(() => new Set(added));
  }
  const fresh = (source: Source) => source !== 'bundled';

  /** Discovery rows, page by page (each page is merged and announced as it arrives). */
  async function start(): Promise<void> {
    let cursor: string | null = null;
    for (let page = 0; page < FEED_LIMITS.rowPages && !stopped; page++) {
      const r: { rows: RowPage[]; next: string | null; source: Source } | null = await bounded(signal => o.client.rows(cursor, signal));
      if (!r || stopped || !fresh(r.source)) return;
      const rows: DiscoveryRow[] = r.rows.filter(x => ROW_ID.test(x.id)).map(x => ({ id: x.id, keys: x.items.map(e => e.workKey), ...(x.title && x.title !== x.id ? { title: x.title } : {}) }));
      for (const x of r.rows) if (x.next) rowNext.set(x.id, x.next); else rowNext.delete(x.id);
      const entries = r.rows.flatMap(x => x.items); await room(entries.length);
      merge('rows', { entries, rows });
      if (!r.next) return;
      cursor = r.next;
    }
  }
  /** Remote search for `q`; true when new or richer titles were merged and `q` is still the latest query. */
  async function search(q: string): Promise<boolean> {
    const mine = ++searchSeq;
    for (const ctl of searches) ctl.abort();
    more = null; searchFailed = false; answer = { q, keys: [] };
    const r = await bounded(signal => o.client.search(q, null, signal), true);
    if (mine !== searchSeq) { if (r) stats.dropped++; return false; }
    if (!r || !fresh(r.source)) { searchFailed = true; return false; }
    if (r.next) more = { q, next: r.next };
    await room(r.items.length);
    if (mine !== searchSeq) return false;
    answer.keys = r.items.map(e => e.workKey);
    return merge('search', { entries: r.items });
  }
  /** Following pages of the current search. A page can hold only known titles: at most 3 such pages are skipped. */
  async function searchMore(): Promise<boolean> {
    const mine = searchSeq;
    for (let empty = 0; more && empty < 3; empty++) {
      const at: { q: string; next: string } = more, r = await bounded(signal => o.client.search(at.q, at.next, signal), true);
      if (mine !== searchSeq || !r || !fresh(r.source)) return false;
      more = r.next ? { q: at.q, next: r.next } : null;
      await room(r.items.length);
      if (mine !== searchSeq) return false;
      answer.keys = [...new Set([...answer.keys, ...r.items.map(e => e.workKey)])];
      if (merge('search', { entries: r.items })) return true;
    }
    return false;
  }
  /** The next page of one row: its new titles in order, [] when the row has no more. */
  async function rowMore(id: string): Promise<WorkKey[]> {
    const cursor = rowNext.get(id), row = o.catalog.discovery.find(x => x.id === id);
    if (!cursor || !row || !o.client.row || rowBusy.has(id)) return [];
    rowBusy.add(id);
    try {
      const r = await bounded(signal => o.client.row!(id, cursor, signal));
      if (!r || !fresh(r.source) || stopped) return [];
      if (r.next) rowNext.set(id, r.next); else rowNext.delete(id);
      await room(r.items.length);
      const known = new Set(row.keys), next = r.items.map(e => o.catalog.canonical(e.workKey)).filter(k => !known.has(k));
      merge('rows', { entries: r.items, rows: [{ ...row, keys: [...row.keys, ...next] }] });
      return next.filter(k => !!o.catalog.get(k));
    } finally { rowBusy.delete(id); }
  }
  /** Title details on demand (backdrop, cast, seasons ...). */
  async function details(key: WorkKey): Promise<boolean> {
    const r = await bounded(signal => o.client.title(key, signal));
    if (!r || !fresh(r.source) || r.entry.workKey !== key) return false;
    await room(1);
    return merge('details', { entries: [r.entry], extras: new Map([[key, r.extras]]) });
  }
  /** One season's episodes, merged into the title's extras. */
  async function season(key: WorkKey, n: number): Promise<boolean> {
    const x = o.catalog.extras(key);
    if (!x) return false;
    const r = await bounded(signal => o.client.season(key, n, signal));
    if (!r || !fresh(r.source)) return false;
    const now = o.catalog.extras(key) ?? x, known = now.seasons.some(z => z.number === n);
    const seasons = known ? now.seasons.map(z => (z.number === n ? { ...z, episodes: r.season.episodes, episodeCount: Math.max(z.episodeCount, r.season.episodes.length) } : z))
      : [...now.seasons, r.season].sort((a, b) => a.number - b.number);
    const entry = o.catalog.get(key);
    return !!entry && merge('details', { entries: [entry], extras: new Map([[key, { ...now, seasons }]]) });
  }
  /** Titles on the watchlist or in progress that only the service knows: read again after a restart, one at a time. */
  async function restore(keys: Iterable<WorkKey>): Promise<void> {
    let left = FEED_LIMITS.restore;
    for (const k of keys) {
      if (stopped || left <= 0) return;
      if (!/^[ms]:tmdb:[1-9][0-9]{0,9}$/.test(k) || o.catalog.get(k)) continue;
      left--;
      if (!(await details(k)) && stats.errors + stats.timeouts > 5) return; // service not reachable: no request storm
    }
  }
  return { start, restore, search, searchMore, rowMore, details, season, stats,
    pinNavigation: (key: WorkKey | null) => { active = key && o.catalog.canonical(key); },
    /** What the last search did, so the screen can tell "nothing found" from "service not reachable". */
    /** Titles of the service's answer to `q`, in its order; empty for any other query. */
    answers: (q: string): CatalogEntry[] => (answer.q === q ? answer.keys.flatMap(k => o.catalog.get(k) ?? []) : []),
    searchState: (): { failed: boolean; more: boolean } => ({ failed: searchFailed, more: !!more }), stop: () => { stopped = true; searchSeq++; for (const ctl of pending) ctl.abort(); }, added: () => added.size };
}
export type CatalogFeed = ReturnType<typeof createCatalogFeed>;
