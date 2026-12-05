// Live TV service (M4; AC-LIVE-1..5). One ordered list of CANONICAL channels plus their guides, built
// from a Lane A/B playlist and XMLTV that are already validated (live-m3u / user-m3u / xmltv parsers).
// - Duplicate playlist entries ("Sport 1 HD", "Sport 1 FHD") merge into one canonical channel whose
//   members are quality variants (channel-merge; manual merges/unmerges win).
// - Guides are linked with the ordered EPG ladder across prioritised sources (epg-match); manual EPG
//   corrections win, and ambiguous or near names are suggestions only.
// - Playability is decided here once per variant with the same final media gate the player uses, so
//   the Live list, the Guide and CH± zapping agree: a channel without a playable variant is shown as
//   "Not available" and is skipped by zapping, never opened.
// - Merging never makes anything playable: each variant keeps its own gate result.
import { nowNext, type GuideProgramme, type GuideResult } from './xmltv';
import { mergeChannels, qualityRank, variantOrder, type ManualMerges, type QualityCap } from './channel-merge';
import { fold } from '../search/index';
import { matchEpg, coverageOf, type EpgLink, type EpgSuggestion, type GuideSource } from './epg-match';

export interface ProgrammeHit { channelId: string; channelName: string; programme: GuideProgramme; live: boolean; wordStart: boolean }
export interface LiveChannelInput { id: string; name: string; url: string; group?: string | null; tvgId?: string | null }
export interface LiveVariant { id: string; name: string; url: string; quality: number; playable: boolean }
export interface LiveChannel {
  /** The head member's playlist id: stable when a better variant arrives later. */
  id: string;
  /** Canonical identity (`canon:…`, `manual:…` or `chan:…`) used by Manager and zapping history. */
  canonicalId: string;
  number: number; name: string;
  /** Best playable variant within no cap (the head's URL when none is playable). */
  url: string;
  group: string | null;
  /** Linked guide channel id (null = no guide). */
  guideId: string | null;
  epg: EpgLink | null;
  playable: boolean;
  /** Every member, best declared quality first. */
  variants: LiveVariant[];
  manual: boolean;
}
export interface LiveGuideInput { id: string; priority: number; guide: GuideResult }
export interface LiveService {
  channels(): readonly LiveChannel[];
  /** By head id, canonical id or any member id. */
  get(id: string): LiveChannel | undefined;
  nowNext(id: string, nowMs: number): { now: GuideProgramme | null; next: GuideProgramme | null };
  /** Programmes for a channel overlapping [fromMs, toMs), in start order, at most `limit`. */
  schedule(id: string, fromMs: number, toMs: number, limit?: number): GuideProgramme[];
  /** Programme search over the mapped guides (roadmap row 13): airing now first, then by start, within `windowMs`. */
  searchProgrammes(query: string, nowMs: number, o?: { windowMs?: number; limit?: number }): ProgrammeHit[];
  /** Playable variants in fallback order for the quality cap (declared quality, not measured). */
  variants(id: string, cap?: QualityCap): LiveVariant[];
  /** EPG suggestions for Manager (never applied automatically). */
  suggestions(): readonly EpgSuggestion[];
  /** Where the data came from: shown in the UI so synthetic test data is never mistaken for real TV. */
  origin: 'synthetic' | 'user' | 'catalog';
}

export function createLiveService(o: {
  channels: readonly LiveChannelInput[];
  /** Single guide (priority 0). Kept for simple callers; `guides` adds prioritised sources. */
  guide?: GuideResult | null;
  guides?: readonly LiveGuideInput[];
  playable: (url: string) => boolean;
  origin: LiveService['origin'];
  merge?: { acrossGroups?: boolean; manual?: ManualMerges; strip?: readonly string[] } | false;
  epgManual?: ReadonlyMap<string, { sourceId: string; guideId: string }>;
  nowMs?: number;
}): LiveService {
  const seen = new Set<string>(), inputs: LiveChannelInput[] = [];
  for (const c of o.channels) { if (seen.has(c.id)) continue; seen.add(c.id); inputs.push(c); }
  const byInput = new Map(inputs.map(c => [c.id, c]));
  const gate = new Map(inputs.map(c => [c.id, o.playable(c.url)]));
  const groups = o.merge === false
    ? inputs.map(c => ({ canonicalId: `chan:${c.id}`, head: c.id, members: [c.id], key: '', manual: false }))
    : mergeChannels(inputs.map(c => ({ id: c.id, name: c.name, group: c.group ?? null })), o.merge ?? {});

  // Guides: the single `guide` is priority 0; programmes are keyed per source so two sources may reuse ids.
  const sources: LiveGuideInput[] = [...(o.guide ? [{ id: 'primary', priority: 0, guide: o.guide }] : []), ...(o.guides ?? [])];
  const byGuide = new Map<string, GuideProgramme[]>();
  const gkey = (src: string, g: string) => `${src}\u0000${g}`;
  for (const s of sources) for (const p of s.guide.programmes) { const k = gkey(s.id, p.channelId); (byGuide.get(k) ?? byGuide.set(k, []).get(k)!).push(p); }
  for (const l of byGuide.values()) l.sort((a, b) => a.startMs - b.startMs);
  const nowMs = o.nowMs ?? Date.now();
  const epgSources: GuideSource[] = sources.map(s => ({ id: s.id, priority: s.priority, channels: s.guide.channels, coverageUntil: coverageOf(s.guide.programmes) }));
  const matched = sources.length ? matchEpg(inputs.map(c => ({ id: c.id, name: c.name, tvgId: c.tvgId ?? null })), epgSources, { nowMs, ...(o.epgManual ? { manual: o.epgManual } : {}) }) : { links: new Map<string, EpgLink>(), suggestions: [] as EpgSuggestion[] };

  const list: LiveChannel[] = [];
  const lookup = new Map<string, LiveChannel>();
  for (const g of groups) {
    const head = byInput.get(g.head)!;
    const variants: LiveVariant[] = g.members.map(id => { const c = byInput.get(id)!; return { id, name: c.name, url: c.url, quality: qualityRank(c.name), playable: gate.get(id) === true }; });
    // The guide of the head wins; otherwise the first member (best quality first) that matched.
    const link = [g.head, ...g.members].map(id => matched.links.get(id)).find(Boolean) ?? null;
    const best = variants.find(v => v.playable);
    const ch: LiveChannel = { id: head.id, canonicalId: g.canonicalId, number: list.length + 1, name: head.name, url: best?.url ?? head.url, group: head.group ?? null,
      guideId: link ? link.guideId : null, epg: link, playable: !!best, variants, manual: g.manual };
    list.push(ch);
    lookup.set(ch.id, ch); lookup.set(ch.canonicalId, ch);
    for (const m of g.members) if (!lookup.has(m)) lookup.set(m, ch);
  }
  const programmesOf = (id: string) => { const c = lookup.get(id); return c?.epg ? byGuide.get(gkey(c.epg.sourceId, c.epg.guideId)) ?? [] : []; };
  return {
    channels: () => list,
    get: id => lookup.get(id),
    nowNext: (id, now) => { const c = lookup.get(id); return c?.guideId ? nowNext(programmesOf(id), c.guideId, now) : { now: null, next: null }; },
    schedule: (id, fromMs, toMs, limit = 6) => programmesOf(id).filter(p => p.stopMs > fromMs && p.startMs < toMs).slice(0, limit),
    searchProgrammes(query, nowMs, o = {}) {
      const q = fold(query).trim();
      if (q.length < 2 || q.length > 100) return [];
      const until = nowMs + Math.min(o.windowMs ?? 86400000, 7 * 86400000), limit = Math.min(o.limit ?? 20, 50);
      const hits: ProgrammeHit[] = [];
      for (const c of list) {
        if (!c.epg) continue;
        for (const p of programmesOf(c.id)) {
          if (p.stopMs <= nowMs || p.startMs >= until) continue;
          const title = fold(p.title);
          const at = title.indexOf(q);
          if (at < 0) continue;
          // Word-start matches rank above mid-word ones; the same airing is listed once per canonical channel.
          hits.push({ channelId: c.id, channelName: c.name, programme: p, live: p.startMs <= nowMs, wordStart: at === 0 || title[at - 1] === ' ' });
        }
      }
      hits.sort((a, b) => Number(b.live) - Number(a.live) || Number(b.wordStart) - Number(a.wordStart) || a.programme.startMs - b.programme.startMs || a.channelName.localeCompare(b.channelName));
      return hits.slice(0, limit);
    },
    variants(id, cap = 'best') {
      const c = lookup.get(id); if (!c) return [];
      const v = new Map(c.variants.map(x => [x.id, x]));
      const group = { canonicalId: c.canonicalId, head: c.id, members: c.variants.map(x => x.id), key: '', manual: c.manual };
      return variantOrder(group, id2 => v.get(id2)!.name, id2 => v.get(id2)!.playable, cap).map(id2 => v.get(id2)!);
    },
    suggestions: () => matched.suggestions,
    origin: o.origin,
  };
}
