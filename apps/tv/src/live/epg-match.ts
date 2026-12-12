// Ordered EPG matching (M4 Live; research 02 concept, clean-room). The first hit wins:
//   1. manual mapping (never overwritten);
//   2. exact tvg-id, across guide sources by priority;
//   3. exact name after light normalisation;
//   4. rule-normalised name (quality tags dropped), preferring the candidate whose "+1" matches;
//   5. country pass (package 3, W4; IPTV Deck's second pass): a provider tag such as "AL| Top Channel" or
//      "Rai 1 (IT)" is removed, and the rest must match a guide channel of the same country (tvg-id "….it");
//   6. near names (one edit apart): SUGGESTIONS ONLY, never applied automatically.
// Ambiguous hits are suggestions only, never applied. A hit is ambiguous when one step finds different
// guide channels in the same source.
// A source whose guide has run out for a channel gives way to the next source that still has programmes.
import { mergeKey } from './channel-merge';
import type { GuideChannel } from './xmltv';

export interface EpgChannelIn { id: string; name: string; tvgId: string | null }
export interface GuideSource {
  id: string;
  /** Lower number = preferred. */
  priority: number;
  channels: readonly GuideChannel[];
  /** Last programme stop per guide channel (ms). Missing = no programmes. */
  coverageUntil: ReadonlyMap<string, number>;
}
export type MatchMethod = 'manual' | 'tvg-id' | 'name' | 'normalized' | 'country';
const TAG_FRONT = /^\s*[[(]?([A-Z]{2})[\])]?\s*[|:\-]\s*/, TAG_BACK = /\s*[|[(\-]\s*([A-Z]{2})\s*[\])]?\s*$/;
/** A two-letter provider country tag at the start or end of a channel name, and the name without it. */
export function countryTag(name: string): { country: string; rest: string } | null {
  const f = TAG_FRONT.exec(name); if (f && name.slice(f[0].length).trim()) return { country: f[1]!.toLowerCase(), rest: name.slice(f[0].length).trim() };
  const b = TAG_BACK.exec(name); if (b && name.slice(0, b.index).trim()) return { country: b[1]!.toLowerCase(), rest: name.slice(0, b.index).trim() };
  return null;
}
const guideCountry = (id: string) => { const m = /\.([a-z]{2})$/i.exec(id); return m ? m[1]!.toLowerCase() : null; };
export interface EpgLink { sourceId: string; guideId: string; method: MatchMethod }
export interface EpgSuggestion { channelId: string; candidates: Array<{ sourceId: string; guideId: string; name: string; reason: 'ambiguous' | 'near-name' }> }
export const EPG_MATCH_LIMITS = Object.freeze({ channels: 50_000, sources: 8, suggestions: 5 });

const light = (s: string) => s.normalize('NFKC').toLowerCase().replace(/\s+/g, ' ').trim();
const PLUS_ONE = /\+\s?1\b/;
const isPlusOne = (s: string) => PLUS_ONE.test(s);
const ruleKey = (s: string) => mergeKey(s.replace(PLUS_ONE, ' '));
/** True when a and b differ by at most one insertion, deletion or substitution. */
export function oneEdit(a: string, b: string): boolean {
  if (a === b) return true;
  if (Math.abs(a.length - b.length) > 1) return false;
  let i = 0, j = 0, edits = 0;
  while (i < a.length && j < b.length) {
    if (a[i] === b[j]) { i++; j++; continue; }
    if (++edits > 1) return false;
    if (a.length > b.length) i++; else if (b.length > a.length) j++; else { i++; j++; }
  }
  return edits + (a.length - i) + (b.length - j) <= 1;
}

export function matchEpg(channels: readonly EpgChannelIn[], sources: readonly GuideSource[], o: { nowMs: number; manual?: ReadonlyMap<string, { sourceId: string; guideId: string }> }): { links: Map<string, EpgLink>; suggestions: EpgSuggestion[] } {
  const ordered = [...sources].slice(0, EPG_MATCH_LIMITS.sources).sort((a, b) => a.priority - b.priority || a.id.localeCompare(b.id));
  const live = (s: GuideSource, g: string) => (s.coverageUntil.get(g) ?? -Infinity) > o.nowMs;
  const index = ordered.map(s => {
    const byId = new Map<string, GuideChannel>(), byName = new Map<string, GuideChannel[]>(), byRule = new Map<string, GuideChannel[]>();
    for (const c of s.channels) {
      byId.set(c.id, c);
      const push = (m: Map<string, GuideChannel[]>, k: string) => { if (k) (m.get(k) ?? m.set(k, []).get(k)!).push(c); };
      push(byName, light(c.name)); push(byRule, ruleKey(c.name));
    }
    return { s, byId, byName, byRule };
  });
  const links = new Map<string, EpgLink>(), suggestions: EpgSuggestion[] = [];
  for (const ch of channels.slice(0, EPG_MATCH_LIMITS.channels)) {
    const manual = o.manual?.get(ch.id);
    if (manual && index.some(x => x.s.id === manual.sourceId && x.byId.has(manual.guideId))) { links.set(ch.id, { ...manual, method: 'manual' }); continue; }
    let done = false;
    const ambiguous: EpgSuggestion['candidates'] = [];
    const steps: Array<[MatchMethod, (x: typeof index[number]) => GuideChannel[]]> = [
      ['tvg-id', x => (ch.tvgId && x.byId.has(ch.tvgId) ? [x.byId.get(ch.tvgId)!] : [])],
      ['name', x => x.byName.get(light(ch.name)) ?? []],
      ['normalized', x => {
        const all = x.byRule.get(ruleKey(ch.name)) ?? [];
        const same = all.filter(c => isPlusOne(c.name) === isPlusOne(ch.name));
        return same.length ? same : all.filter(() => !isPlusOne(ch.name));
      }],
      ['country', x => {
        const tag = countryTag(ch.name); if (!tag) return [];
        const key = ruleKey(tag.rest); if (!key) return [];
        return x.s.channels.filter(c => guideCountry(c.id) === tag.country && ruleKey(countryTag(c.name)?.rest ?? c.name) === key && isPlusOne(c.name) === isPlusOne(tag.rest));
      }],
    ];
    for (const [method, find] of steps) {
      // Sources by priority; one whose guide ran out for this channel is skipped in favour of the next.
      for (const x of index) {
        const hits = find(x).filter(c => live(x.s, c.id));
        const ids = [...new Set(hits.map(h => h.id))];
        if (ids.length === 1) { links.set(ch.id, { sourceId: x.s.id, guideId: ids[0]!, method }); done = true; break; }
        if (ids.length > 1) for (const h of hits) ambiguous.push({ sourceId: x.s.id, guideId: h.id, name: h.name, reason: 'ambiguous' });
      }
      if (done) break;
    }
    if (done) continue;
    const near: EpgSuggestion['candidates'] = [];
    const key = ruleKey(ch.name);
    if (key.length >= 4) for (const x of index) for (const c of x.s.channels) { const k = ruleKey(c.name); if (k !== key && oneEdit(k, key)) near.push({ sourceId: x.s.id, guideId: c.id, name: c.name, reason: 'near-name' }); }
    const seen = new Set<string>();
    const candidates = [...ambiguous, ...near].filter(c => { const k = `${c.sourceId}\u0000${c.guideId}`; if (seen.has(k)) return false; seen.add(k); return true; }).slice(0, EPG_MATCH_LIMITS.suggestions);
    if (candidates.length) suggestions.push({ channelId: ch.id, candidates });
  }
  return { links, suggestions };
}

/** Coverage map from parsed programmes (last stop per guide channel). */
export function coverageOf(programmes: ReadonlyArray<{ channelId: string; stopMs: number }>): Map<string, number> {
  const m = new Map<string, number>();
  for (const p of programmes) if ((m.get(p.channelId) ?? -Infinity) < p.stopMs) m.set(p.channelId, p.stopMs);
  return m;
}
