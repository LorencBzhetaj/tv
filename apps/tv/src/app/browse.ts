// Package 3B / B3: browsing rules, DOM-free. Availability states, filters, "What tonight?", row titles,
// upcoming and episode labels, season order. Metadata never makes a title playable: every state here is
// read from the catalog's own availability and lanes, which only verified sources change.
import type { CatalogEntry } from '../catalog/unified';
import type { DiscoveryRow, SeasonInfo, WorkExtras } from '../content/tmdb-part';
import type { WorkKey } from '../identity/work-key';

/** The four states a viewer sees (plan §1): plays in LORI, plays from the owner's source, on an app, not available. */
export type AvailabilityState = 'lori' | 'source' | 'app' | 'none';
export function availabilityState(e: Pick<CatalogEntry, 'availability' | 'lanes'>): AvailabilityState {
  if (e.availability === 'playable') return e.lanes.includes('catalog') ? 'lori' : 'source';
  if (e.availability === 'handoff') return 'app';
  return 'none';
}

export interface BrowseFilter { playableOnly: boolean; genre: string | null; decade: number | null; language: string | null }
export const NO_FILTER: BrowseFilter = Object.freeze({ playableOnly: false, genre: null, decade: null, language: null });
type Extras = (k: WorkKey) => WorkExtras | null;
export const decadeOf = (year: number | null): number | null => (year === null ? null : Math.floor(year / 10) * 10);

export function applyFilter(entries: readonly CatalogEntry[], f: BrowseFilter, extras: Extras): CatalogEntry[] {
  return entries.filter(e => (!f.playableOnly || e.availability === 'playable')
    && (f.genre === null || e.genres.includes(f.genre))
    && (f.decade === null || decadeOf(e.year) === f.decade)
    && (f.language === null || extras(e.workKey)?.originalLanguage === f.language));
}

/** Values present in this list, most common first (genres, languages) or newest first (decades). Bounded. */
export function filterOptions(entries: readonly CatalogEntry[], extras: Extras): { genres: string[]; decades: number[]; languages: string[] } {
  const count = <T>(xs: T[]) => { const m = new Map<T, number>(); for (const x of xs) m.set(x, (m.get(x) ?? 0) + 1); return m; };
  const byCount = <T>(m: Map<T, number>) => [...m].sort((a, b) => b[1] - a[1] || String(a[0]).localeCompare(String(b[0]), 'en')).map(([k]) => k);
  const genres = byCount(count(entries.flatMap(e => e.genres))).slice(0, 20);
  const decades = [...new Set(entries.map(e => decadeOf(e.year)).filter((d): d is number => d !== null))].sort((a, b) => b - a).slice(0, 12);
  const languages = byCount(count(entries.map(e => extras(e.workKey)?.originalLanguage).filter((l): l is string => !!l))).slice(0, 12);
  return { genres, decades, languages };
}

/** Next value in a cycle that starts and ends with "any" (null). */
export function cycle<T>(options: readonly T[], current: T | null): T | null {
  if (current === null) return options[0] ?? null;
  const i = options.indexOf(current);
  return i < 0 || i + 1 >= options.length ? null : options[i + 1]!;
}

/**
 * "What tonight?": a playable title the profile has not finished, best rated first; `pick` chooses among
 * the top few so the answer varies. Null when nothing is playable: an unplayable title is never suggested.
 */
export function whatTonight(entries: readonly CatalogEntry[], finished: ReadonlySet<WorkKey>, pick: (n: number) => number = () => 0): WorkKey | null {
  const pool = entries.filter(e => e.availability === 'playable' && !finished.has(e.workKey))
    .sort((a, b) => (b.rating?.value ?? 0) - (a.rating?.value ?? 0) || a.title.localeCompare(b.title, 'en')).slice(0, 5);
  if (!pool.length) return null;
  const i = Math.max(0, Math.min(pool.length - 1, Math.floor(pick(pool.length))));
  return pool[i]!.workKey;
}

/** Locale key for a standard row; null means the row carries its own name (genre, collection, service). */
export function rowTitleKey(id: string): string | null {
  const m = /^(trending|popular|top_rated|upcoming|now_playing|on_the_air|airing_today|anime)-(movies|series)$/.exec(id);
  if (!m) return null;
  return ({ trending: 'discoverTrending', popular: 'discoverPopular', top_rated: 'discoverTopRated', upcoming: 'rowUpcoming', now_playing: 'rowNowPlaying',
    on_the_air: 'rowOnTheAir', airing_today: 'rowAiringToday', anime: 'rowAnime' } as Record<string, string>)[m[1]!]!;
}
/** Rows for the Movies or Series screen, in a stable order: standard rows, anime, genres, collections, services. */
export function rowsFor(rows: readonly DiscoveryRow[], kind: 'movie' | 'series'): DiscoveryRow[] {
  const order = (id: string) => (/^(trending|popular|top_rated|upcoming|now_playing|on_the_air|airing_today)-/.test(id) ? 0 : id.startsWith('anime-') ? 1 : id.startsWith('service-') ? 2 : id.startsWith('collection-') ? 3 : 4);
  const mine = rows.filter(r => (kind === 'series' ? /-series($|-)/.test(r.id) : !/-series($|-)/.test(r.id)));
  return mine.map((r, i) => ({ r, i })).sort((a, b) => order(a.r.id) - order(b.r.id) || a.i - b.i).map(x => x.r);
}

/** "Coming <date>" for a title not released yet (by the published date), else null. */
export function upcomingDate(x: WorkExtras | null | undefined, nowIso: string): string | null {
  const d = x?.releaseDate; return d && d > nowIso.slice(0, 10) ? d : null;
}
/** New episode in the last 7 days, or the next scheduled one. */
export function episodeNews(x: WorkExtras | null | undefined, nowIso: string): { kind: 'new'; season: number; number: number } | { kind: 'next'; season: number; number: number; date: string } | null {
  const today = nowIso.slice(0, 10), weekAgo = new Date(Date.parse(today) - 7 * 86400000).toISOString().slice(0, 10);
  const l = x?.lastEpisode, n = x?.nextEpisode;
  if (l?.airDate && l.airDate <= today && l.airDate >= weekAgo) return { kind: 'new', season: l.season, number: l.number };
  if (n?.airDate && n.airDate >= today) return { kind: 'next', season: n.season, number: n.number, date: n.airDate };
  return null;
}
/** Regular seasons in order, specials (season 0) last. */
export function seasonOrder(seasons: readonly SeasonInfo[]): SeasonInfo[] {
  return [...seasons].sort((a, b) => (a.number === 0 ? 1 : 0) - (b.number === 0 ? 1 : 0) || a.number - b.number);
}
/** Other films of the same collection that the catalog knows, in collection-row order when there is one. */
export function collectionMates(k: WorkKey, x: WorkExtras | null | undefined, rows: readonly DiscoveryRow[], has: (k: WorkKey) => boolean): WorkKey[] {
  if (!x?.collection) return [];
  const row = rows.find(r => r.id === `collection-${x.collection!.id}`);
  return (row?.keys ?? []).filter(m => m !== k && has(m)).slice(0, 20);
}
