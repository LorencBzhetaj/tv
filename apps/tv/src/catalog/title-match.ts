// One title across sources (package 3, W2; Competitive-03 §06 "Matching titles between sources").
// Order of rules:
//  1. Same TMDB id (the WorkKey itself), or an IMDb id mapped to it: one title. Handled by the WorkKey join.
//  2. A source without such an id: same normalised title AND same year, and when both lengths are known they differ
//     by at most 5 %. Then it is linked to the existing title. More than one possible target: no link (never guess).
//  3. Anything else stays separate. Never on title alone: no year means no link.
//  4. The owner's "Not the same title" (split) and manual joins win over every automatic run and survive refreshes.
// A link never creates or changes a WorkKey (WorkKeys are never derived from titles); it only says that the sources
// of one key also play another key's title.
import type { KeyValueStore } from '../storage/kv';
import { parseWorkKey, type WorkKey } from '../identity/work-key';

export const LENGTH_TOLERANCE = 0.05;
export const TITLE_LINK_LIMIT = 2000;

export function normalTitle(s: string): string {
  // A year in brackets at the end ("Sintel (2010)") is the year, not the title; the year is compared separately.
  return s.replace(/\s*[([]\s*(19|20)\d{2}\s*[)\]]\s*$/, '').normalize('NFKD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/&/g, ' and ').replace(/[^a-z0-9]+/g, ' ').trim().replace(/\s+/g, ' ');
}
export interface MatchInfo { workKey: WorkKey; kind: string; titles: string[]; year: number | null; runtimeMin: number | null }
export const pairKey = (a: WorkKey, b: WorkKey) => (a < b ? `${a}|${b}` : `${b}|${a}`);
/** Only provider-scoped keys (no TMDB identity) are ever linked by title. */
export const linkable = (k: WorkKey) => { const p = parseWorkKey(k); return !!p && p.scheme !== 'tmdb' && (p.kind === 'movie' || p.kind === 'series'); };

export interface TitleLinks { splits: ReadonlySet<string>; joins: ReadonlyMap<WorkKey, WorkKey> }
export const NO_LINKS: TitleLinks = { splits: new Set(), joins: new Map() };

/** Index of existing titles by kind, normalised title and year. */
export function createTitleIndex(items: Iterable<MatchInfo>) {
  const by = new Map<string, MatchInfo[]>();
  const keyOf = (kind: string, t: string, y: number) => `${kind}|${y}|${t}`;
  const add = (m: MatchInfo) => {
    if (m.year === null) return;
    for (const t of new Set(m.titles.map(normalTitle).filter(Boolean))) { const k = keyOf(m.kind, t, m.year); const l = by.get(k) ?? []; if (!l.some(x => x.workKey === m.workKey)) l.push(m); by.set(k, l); }
  };
  for (const m of items) add(m);
  return {
    add,
    /** The single existing title this source matches, or null (no year, no match, ambiguous, length too different, or split). */
    match(src: MatchInfo, links: TitleLinks = NO_LINKS): WorkKey | null {
      const manual = links.joins.get(src.workKey);
      if (manual) return manual;
      if (!linkable(src.workKey) || src.year === null) return null;
      const found = new Map<WorkKey, MatchInfo>();
      for (const t of new Set(src.titles.map(normalTitle).filter(Boolean))) for (const m of by.get(keyOf(src.kind, t, src.year)) ?? []) if (m.workKey !== src.workKey) found.set(m.workKey, m);
      const ok = [...found.values()].filter(m => !links.splits.has(pairKey(m.workKey, src.workKey)) &&
        !(m.runtimeMin && src.runtimeMin && Math.abs(m.runtimeMin - src.runtimeMin) > LENGTH_TOLERANCE * Math.max(m.runtimeMin, src.runtimeMin)));
      return ok.length === 1 ? ok[0]!.workKey : null;
    },
  };
}

/** The owner's decisions, kept per TV (not per profile: they describe the sources, not a viewer). */
export function createTitleLinkStore(kv: KeyValueStore) {
  const KEY = 'catalog/title-links';
  const read = async (): Promise<{ splits: string[]; joins: Array<[WorkKey, WorkKey]> }> => {
    const v = await kv.get<{ splits?: unknown; joins?: unknown }>(KEY).catch(() => undefined);
    const splits = Array.isArray(v?.splits) ? (v!.splits as unknown[]).filter((x): x is string => typeof x === 'string' && x.length < 420) : [];
    const joins = Array.isArray(v?.joins) ? (v!.joins as unknown[]).filter((x): x is [WorkKey, WorkKey] => Array.isArray(x) && x.length === 2 && linkable(String(x[0])) && !!parseWorkKey(x[1])) : [];
    return { splits: splits.slice(-TITLE_LINK_LIMIT), joins: joins.slice(-TITLE_LINK_LIMIT) };
  };
  const write = (v: { splits: string[]; joins: Array<[WorkKey, WorkKey]> }) => kv.put(KEY, { splits: v.splits.slice(-TITLE_LINK_LIMIT), joins: v.joins.slice(-TITLE_LINK_LIMIT) });
  return {
    async load(): Promise<TitleLinks> { const v = await read(); return { splits: new Set(v.splits), joins: new Map(v.joins) }; },
    /** "Not the same title": the two keys are never linked again, and a manual join between them is removed. */
    async split(a: WorkKey, b: WorkKey): Promise<TitleLinks> {
      const v = await read(), p = pairKey(a, b);
      if (!v.splits.includes(p)) v.splits.push(p);
      v.joins = v.joins.filter(([x, y]) => pairKey(x, y) !== p);
      await write(v); return this.load();
    },
    /** Manual join: the provider-scoped title \`alias\` is shown and played as \`target\`. */
    async join(alias: WorkKey, target: WorkKey): Promise<TitleLinks> {
      if (!linkable(alias) || alias === target) throw new Error('NOT_LINKABLE');
      const v = await read(), p = pairKey(alias, target);
      v.splits = v.splits.filter(x => x !== p);
      v.joins = [...v.joins.filter(([x]) => x !== alias), [alias, target]];
      await write(v); return this.load();
    },
  };
}
export type TitleLinkStore = ReturnType<typeof createTitleLinkStore>;
