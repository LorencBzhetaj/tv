// B5 core UI view models (Final-Spec-03 §10–§12; AC-HOME, AC-DET, AC-SRCH, AC-WL). Pure functions over
// the unified catalog and stores. They decide what each screen shows and which single primary action
// a title gets; DOM rendering lives elsewhere. Metadata-only titles never get a Play action.
import type { CatalogEntry } from '../catalog/unified';
import type { ProgressRecord, ListEntry } from '../storage/stores';
import type { ContinueEntry, EpisodeRef } from '../progress/policy';
import { resumePosition, nextEpisode, isWatched, PROGRESS_RULES } from '../progress/policy';
import type { SearchResult } from '../search/index';
import type { WorkKey } from '../identity/work-key';

export type UiLocale = 'en' | 'sq';
export function clock(ms: number): string {
  const s = Math.max(0, Math.floor(ms / 1000)), h = Math.floor(s / 3600), m = Math.floor((s % 3600) / 60), r = String(s % 60).padStart(2, '0');
  return h ? `${h}:${String(m).padStart(2, '0')}:${r}` : `${String(m).padStart(2, '0')}:${r}`;
}

export type PrimaryAction =
  | { kind: 'play'; workKey: WorkKey; startMs: number; label: string }
  | { kind: 'handoff'; appName: string; label: string }
  | { kind: 'unavailable'; reason: string; label: string };

const words = {
  en: { play: 'Play', cont: 'Continue', inApp: (a: string) => `Available in ${a}`, none: 'Not available', unavailable: (r: string) => `Unavailable – ${r}`, noEpisodes: 'no playable episodes' },
  sq: { play: 'Luaj', cont: 'Vazhdo', inApp: (a: string) => `Në dispozicion në ${a}`, none: 'Nuk është në dispozicion', unavailable: (r: string) => `Jo në dispozicion – ${r}`, noEpisodes: 'nuk ka episode të luajtshme' },
} as const;

export interface DetailsContext {
  locale: UiLocale;
  progress: readonly ProgressRecord[];
  /** Episodes of this series known to the catalog; `eligible` means a playable source exists. */
  episodes?: readonly EpisodeRef[];
  /** A playable title that policy blocks right now (PIN, revoked provider, …). */
  blockedReason?: string | null;
}

/** AC-DET-3 / AC-DET-4: exactly one primary action, whose label matches the state. */
export function primaryAction(entry: CatalogEntry, ctx: DetailsContext): PrimaryAction {
  const w = words[ctx.locale];
  if (entry.availability === 'handoff') { const app = entry.offers[0]?.appName ?? '?'; return { kind: 'handoff', appName: app, label: w.inApp(app) }; }
  if (entry.availability !== 'playable') return { kind: 'unavailable', reason: 'no-source', label: w.none };
  if (ctx.blockedReason) return { kind: 'unavailable', reason: ctx.blockedReason, label: w.unavailable(ctx.blockedReason) };
  const rec = new Map(ctx.progress.map(r => [r.workKey, r]));
  if (entry.kind !== 'series') {
    const r = rec.get(entry.workKey);
    const start = resumePosition(r);
    return start > 0 ? { kind: 'play', workKey: entry.workKey, startMs: start, label: `${w.cont} ${clock(start)}` } : { kind: 'play', workKey: entry.workKey, startMs: 0, label: w.play };
  }
  const eps = [...(ctx.episodes ?? [])].filter(e => e.seriesKey === entry.workKey).sort((a, b) => a.season - b.season || a.number - b.number);
  const tag = (e: EpisodeRef) => `S${e.season} E${e.number}`;
  const last = ctx.progress.filter(r => eps.some(e => e.workKey === r.workKey)).sort((a, b) => b.updatedAt.localeCompare(a.updatedAt))[0];
  if (last) {
    const ep = eps.find(e => e.workKey === last.workKey)!;
    if (last.state === 'started' && ep.eligible) { const start = resumePosition(last); return { kind: 'play', workKey: ep.workKey, startMs: start, label: start > 0 ? `${w.cont} ${tag(ep)} · ${clock(start)}` : `${w.cont} ${tag(ep)}` }; }
    const next = nextEpisode(ep, eps, [...ctx.progress]);
    if (next) return { kind: 'play', workKey: next.workKey, startMs: 0, label: `${w.play} ${tag(next)}` };
  }
  const first = eps.find(e => e.eligible && !isWatched(rec.get(e.workKey)));
  return first ? { kind: 'play', workKey: first.workKey, startMs: 0, label: `${w.play} ${tag(first)}` } : { kind: 'unavailable', reason: 'no-episodes', label: w.unavailable(w.noEpisodes) };
}

export type RailId = 'continue' | 'live' | 'movies' | 'series' | 'watchlist' | 'elsewhere';
export interface Card { workKey: WorkKey; title: string; posterUrl: string | null; availability: CatalogEntry['availability']; badge: string | null; progress: number | null }
export interface Rail { id: RailId; cards: Card[] }
export interface HomeModel { rails: Rail[]; initialFocus: { rail: RailId; workKey: WorkKey } | null }
const RAIL_MAX = 40;

const card = (e: CatalogEntry, extra: Partial<Card> = {}): Card => ({ workKey: e.workKey, title: e.title, posterUrl: e.posterUrl, availability: e.availability,
  badge: e.availability === 'handoff' ? e.offers[0]?.appName ?? null : null, progress: null, ...extra });

/**
 * AC-HOME-1/2: Continue Watching (hidden when empty, ≤ 20, newest first), then playable Live,
 * Movies and Series, the Watchlist, and "On other apps" (Lane C offers). Unavailable titles are
 * not promoted on Home; Search and Details still show them with their label.
 */
export function homeModel(entries: readonly CatalogEntry[], input: { continueWatching: readonly ContinueEntry[]; progress: readonly ProgressRecord[]; watchlist: readonly ListEntry[]; episodes?: readonly EpisodeRef[];
  /** True when a source for this key can be looked for (a provider is connected): a title in progress keeps its card. */
  canFind?: (k: WorkKey) => boolean }): HomeModel {
  const by = new Map(entries.map(e => [e.workKey, e]));
  const rec = new Map(input.progress.map(r => [r.workKey, r]));
  const sortTitle = (a: CatalogEntry, b: CatalogEntry) => a.title.localeCompare(b.title, 'en') || a.workKey.localeCompare(b.workKey, 'en');
  const pick = (kind: CatalogEntry['kind']) => entries.filter(e => e.kind === kind && e.availability === 'playable').sort(sortTitle).slice(0, RAIL_MAX).map(e => card(e));
  const shown = new Set<WorkKey>();
  const cont = [...input.continueWatching].sort((a, b) => b.updatedAt.localeCompare(a.updatedAt)).slice(0, PROGRESS_RULES.continueMax).flatMap(c => {
    // An episode shows as its series card (Details resumes the right episode); one card per series.
    const ep = by.has(c.workKey) ? null : input.episodes?.find(x => x.workKey === c.workKey) ?? null;
    const e = by.get(ep ? ep.seriesKey : c.workKey); if (!e || (e.availability !== 'playable' && !(c.kind === 'resume' && input.canFind?.(c.workKey))) || shown.has(e.workKey)) return [];
    shown.add(e.workKey);
    const r = rec.get(c.workKey);
    return [card(e, { progress: c.kind === 'resume' && r && r.durationMs > 0 ? Math.min(1, r.positionMs / r.durationMs) : null })];
  });
  const rails = ([
    { id: 'continue', cards: cont },
    { id: 'live', cards: pick('channel') },
    { id: 'movies', cards: pick('movie') },
    { id: 'series', cards: pick('series') },
    { id: 'watchlist', cards: input.watchlist.flatMap(w => { const e = by.get(w.workKey); return e ? [card(e)] : []; }).slice(0, RAIL_MAX) },
    { id: 'elsewhere', cards: entries.filter(e => e.availability === 'handoff' && e.kind !== 'episode').sort(sortTitle).slice(0, RAIL_MAX).map(e => card(e)) },
  ] satisfies Rail[]).filter(r => r.cards.length > 0) as Rail[];
  const first = rails[0];
  return { rails, initialFocus: first ? { rail: first.id, workKey: first.cards[0]!.workKey } : null };
}

export interface SearchGroup { id: 'playable' | 'handoff' | 'unavailable'; cards: Card[] }
export interface SearchModel { groups: SearchGroup[]; people: Array<{ name: string; count: number }>; empty: boolean; actions: Array<'clear' | 'edit'> }
/** AC-SRCH-4/6: playable first, each other result carries its availability; zero results offer Clear and Edit. */
export function searchModel(result: SearchResult): SearchModel {
  // A catalog-wide search finds many titles with the same name: the year tells them apart.
  const same = new Map<string, number>(); for (const h of result.hits) same.set(h.entry.title, (same.get(h.entry.title) ?? 0) + 1);
  const groups: SearchGroup[] = (['playable', 'handoff', 'unavailable'] as const).map(id => ({ id, cards: result.hits.filter(h => h.entry.availability === id).map(h => card(h.entry, same.get(h.entry.title)! > 1 && h.entry.year ? { title: `${h.entry.title} (${h.entry.year})` } : {})) })).filter(g => g.cards.length);
  const empty = !groups.length && !result.people.length;
  return { groups, people: result.people.map(p => ({ name: p.name, count: p.entries.length })), empty, actions: empty ? ['clear', 'edit'] : [] };
}

/** AC-WL-2: after removing a card, focus the next card, else the previous one, else nothing. */
export function nearestSurvivor(ids: readonly string[], removed: string): string | null {
  const i = ids.indexOf(removed);
  if (i < 0) return ids[0] ?? null;
  return ids[i + 1] ?? ids[i - 1] ?? null;
}

export interface SourceRow { id: string; label: string; quality: string | null; lane: 'catalog' | 'user'; note: string | null }
/** Details "Sources" panel: one row per candidate, in resolver order; never shown for metadata-only titles. */
export function sourcesPanel(entry: CatalogEntry, candidates: ReadonlyArray<{ stableSourceId: string; label: string; quality: string | null; lane: 'catalog' | 'user'; lastFailureClass?: string | null }>): SourceRow[] {
  if (entry.availability !== 'playable') return [];
  return candidates.map(c => ({ id: c.stableSourceId, label: c.label, quality: c.quality, lane: c.lane, note: c.lastFailureClass ? `last failure: ${c.lastFailureClass}` : null }));
}
