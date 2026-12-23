// Local search (Final-Spec-03 §6, FR-S1..S6): titles, aliases, original titles, cast, genres and
// year; accent- and case-folded; scoped; playable before metadata-only; no network per keystroke.
import type { CatalogEntry } from '../catalog/unified';
import type { KeyValueStore } from '../storage/kv';

export type Scope = 'all' | 'movies' | 'series' | 'channels';
export interface SearchHit { entry: CatalogEntry; score: number; matched: 'title' | 'alias' | 'person' | 'genre' | 'year' }
export interface PersonHit { name: string; entries: CatalogEntry[] }
export interface SearchResult { hits: SearchHit[]; people: PersonHit[] }

/** Unicode NFD fold plus Albanian/European letters that NFD leaves intact. */
export function fold(text: string): string {
  return text.normalize('NFD').replace(/[̀-ͯ]/g, '')
    .replace(/[ßẞ]/g, 'ss').replace(/[æÆ]/g, 'ae').replace(/[øØ]/g, 'o').replace(/[łŁ]/g, 'l').replace(/[đĐ]/g, 'd')
    .toLowerCase().replace(/[^\p{L}\p{N}]+/gu, ' ').trim();
}
const scopeKinds: Record<Scope, ReadonlyArray<CatalogEntry['kind']>> = { all: ['movie', 'series', 'channel'], movies: ['movie'], series: ['series'], channels: ['channel'] };

interface Doc { entry: CatalogEntry; titles: string[]; aliases: string[]; people: Array<{ raw: string; folded: string }>; genres: string[]; year: string; from: readonly unknown[] }
/** Folded text per title, kept between index builds: only new or changed titles are folded again (folding is the slow part on the TV). */
export type SearchDocs = WeakMap<CatalogEntry, Doc>;
function docOf(e: CatalogEntry, cache?: SearchDocs): Doc {
  const from = [e.title, e.titles, e.aliases, e.people, e.genres, e.year], known = cache?.get(e);
  if (known && known.from.every((x, i) => x === from[i])) return known;
  const doc: Doc = { entry: e, from, titles: [...new Set([e.title, ...Object.values(e.titles)].map(fold).filter(Boolean))], aliases: e.aliases.map(fold).filter(Boolean),
    people: e.people.map(p => ({ raw: p, folded: fold(p) })), genres: e.genres.map(fold), year: e.year ? String(e.year) : '' };
  cache?.set(e, doc);
  return doc;
}
export function createSearchIndex(entries: readonly CatalogEntry[], cache?: SearchDocs) {
  const docs = entries.filter(e => e.kind !== 'episode').map(e => docOf(e, cache));
  function score(d: (typeof docs)[number], q: string, tokens: string[]): Pick<SearchHit, 'score' | 'matched'> | null {
    if (d.titles.some(t => t === q)) return { score: 100, matched: 'title' };
    if (d.titles.some(t => t.startsWith(q))) return { score: 80, matched: 'title' };
    if (d.titles.some(t => tokens.every(tok => t.split(' ').some(w => w.startsWith(tok))))) return { score: 60, matched: 'title' };
    if (d.aliases.some(a => a === q || a.startsWith(q))) return { score: 50, matched: 'alias' };
    if (d.aliases.some(a => tokens.every(tok => a.split(' ').some(w => w.startsWith(tok))))) return { score: 45, matched: 'alias' };
    if (d.people.some(p => p.folded === q || tokens.every(tok => p.folded.split(' ').some(w => w.startsWith(tok))))) return { score: 40, matched: 'person' };
    if (d.genres.some(g => g === q)) return { score: 20, matched: 'genre' };
    if (/^\d{4}$/.test(q) && d.year === q) return { score: 10, matched: 'year' };
    return null;
  }
  return {
    get size() { return docs.length; },
    /** CatalogService supplies title/key sorted entries. Metadata fills never rename a title. */
    update(entry: CatalogEntry, compare: (a: CatalogEntry, b: CatalogEntry) => number, remove = false) {
      if (entry.kind === 'episode') return;
      let lo = 0, hi = docs.length;
      while (lo < hi) {
        const mid = (lo + hi) >>> 1;
        if (compare(docs[mid]!.entry, entry) < 0) lo = mid + 1;
        else hi = mid;
      }
      const exists = docs[lo]?.entry.workKey === entry.workKey;
      if (remove) { if (exists) docs.splice(lo, 1); }
      else docs.splice(lo, exists ? 1 : 0, docOf(entry, cache));
    },
    search(query: string, scope: Scope = 'all', limit = 60): SearchResult {
      const q = fold(query).slice(0, 80);
      if (!q) return { hits: [], people: [] };
      const tokens = q.split(' ');
      const kinds = scopeKinds[scope];
      const hits: SearchHit[] = [];
      const people = new Map<string, CatalogEntry[]>();
      for (const d of docs) {
        if (!kinds.includes(d.entry.kind)) continue;
        const s = score(d, q, tokens);
        if (!s) continue;
        hits.push({ entry: d.entry, ...s });
        if (s.matched === 'person') for (const p of d.people) if (tokens.every(tok => p.folded.split(' ').some(w => w.startsWith(tok)))) people.set(p.raw, [...(people.get(p.raw) ?? []), d.entry]);
      }
      const rank = (a: CatalogEntry['availability']) => (a === 'playable' ? 0 : a === 'handoff' ? 1 : 2);
      hits.sort((x, y) => rank(x.entry.availability) - rank(y.entry.availability) || y.score - x.score || x.entry.title.localeCompare(y.entry.title, 'en') || x.entry.workKey.localeCompare(y.entry.workKey, 'en'));
      return { hits: hits.slice(0, limit), people: [...people].map(([name, list]) => ({ name, entries: list.filter(e => e.availability === 'playable') })).filter(p => p.entries.length) };
    },
    suggest(prefix: string, limit = 8): string[] {
      const q = fold(prefix);
      if (q.length < 2) return [];
      const seen = new Set<string>();
      for (const d of docs) for (const t of d.titles) if (t.startsWith(q) && !seen.has(d.entry.title)) { seen.add(d.entry.title); if (seen.size >= limit) return [...seen]; }
      return [...seen];
    },
  };
}

/** Recent searches per profile: the last 10, newest first, clearable (FR-S6). */
export function createRecentSearches(kv: KeyValueStore) {
  const key = (profileId: string) => { if (!/^[A-Za-z0-9_-]{1,40}$/.test(profileId)) throw new Error('INVALID_PROFILE'); return `recent-search/${profileId}`; };
  return {
    async list(profileId: string): Promise<string[]> { return (await kv.get<string[]>(key(profileId))) ?? []; },
    async add(profileId: string, query: string): Promise<void> {
      const q = query.trim().slice(0, 80);
      if (!q) return;
      const list = (await kv.get<string[]>(key(profileId))) ?? [];
      await kv.put(key(profileId), [q, ...list.filter(x => fold(x) !== fold(q))].slice(0, 10));
    },
    async clear(profileId: string): Promise<void> { await kv.delete(key(profileId)); },
  };
}
