// Live TV service (M4; AC-LIVE-1..5). One ordered channel list plus the parsed guide, built from a
// Lane A/B playlist and XMLTV that are already validated (live-m3u / user-m3u / xmltv parsers).
// Playability is decided here once per channel with the same final media gate the player uses, so
// the Live list, the Guide and CH± zapping agree: an unapproved or revoked channel is shown as
// "Not available" and is skipped by zapping, never opened.
import { nowNext, type GuideProgramme, type GuideResult } from './xmltv';

export interface LiveChannelInput { id: string; name: string; url: string; group?: string | null; tvgId?: string | null }
export interface LiveChannel { id: string; number: number; name: string; url: string; group: string | null; guideId: string | null; playable: boolean }
export interface LiveService {
  channels(): readonly LiveChannel[];
  get(id: string): LiveChannel | undefined;
  nowNext(id: string, nowMs: number): { now: GuideProgramme | null; next: GuideProgramme | null };
  /** Programmes for a channel overlapping [fromMs, toMs), in start order, at most `limit`. */
  schedule(id: string, fromMs: number, toMs: number, limit?: number): GuideProgramme[];
  /** Where the data came from: shown in the UI so synthetic test data is never mistaken for real TV. */
  origin: 'synthetic' | 'user' | 'catalog';
}

export function createLiveService(o: { channels: readonly LiveChannelInput[]; guide: GuideResult | null; playable: (url: string) => boolean; origin: LiveService['origin'] }): LiveService {
  const seen = new Set<string>();
  const list: LiveChannel[] = [];
  for (const c of o.channels) {
    if (seen.has(c.id)) continue; seen.add(c.id);
    list.push({ id: c.id, number: list.length + 1, name: c.name, url: c.url, group: c.group ?? null, guideId: c.tvgId ?? null, playable: o.playable(c.url) });
  }
  const byId = new Map(list.map(c => [c.id, c]));
  const programmes = o.guide?.programmes ?? [];
  const byGuide = new Map<string, GuideProgramme[]>();
  for (const p of programmes) (byGuide.get(p.channelId) ?? byGuide.set(p.channelId, []).get(p.channelId)!).push(p);
  for (const l of byGuide.values()) l.sort((a, b) => a.startMs - b.startMs);
  return {
    channels: () => list,
    get: id => byId.get(id),
    nowNext: (id, nowMs) => { const g = byId.get(id)?.guideId; return g ? nowNext(byGuide.get(g) ?? [], g, nowMs) : { now: null, next: null }; },
    schedule(id, fromMs, toMs, limit = 6) {
      const g = byId.get(id)?.guideId;
      return g ? (byGuide.get(g) ?? []).filter(p => p.stopMs > fromMs && p.startMs < toMs).slice(0, limit) : [];
    },
    origin: o.origin,
  };
}
