// Sports Center (UI_UX_SPEC 04_sports; roadmap row 11): schedule, live, results and sport filters from a
// feed, plus event → channel mapping onto the user's own live lineup. The feed is untrusted input and
// bounded. Rules from the spec: never fabricate results; a stale feed is labelled; an event without a
// mapped, playable channel is information only; "live" alone never creates a Watch action.
// Until a licensed data source is chosen (DEC open), only the clearly labelled test fixture is used.
import { mergeKey } from '../live/channel-merge';
import { fold } from '../search/index';
import type { LiveService } from '../live/live-service';

export type EventStatus = 'upcoming' | 'live' | 'finished' | 'postponed' | 'cancelled';
export interface SportsEvent {
  eventTitle?: string;
  id: string; sport: string; competition: string; home: string; away: string;
  startMs: number; status: EventStatus; score: { home: number; away: number } | null;
  /** Broadcaster channel names (or tvg-ids) as published by the feed for the user's region. */
  broadcasters: string[];
}
export interface SportsFeed { origin: 'fixture' | 'licensed'; provider: string; fetchedAt: number; events: SportsEvent[] }
export type FeedParse = { ok: true; feed: SportsFeed; dropped: number } | { ok: false; reason: 'NOT_JSON' | 'SHAPE' | 'TOO_LARGE' };
export const SPORTS_LIMITS = Object.freeze({ bytes: 2 * 1024 * 1024, events: 2000, text: 120, broadcasters: 12, staleMs: 15 * 60000 });

const ID = /^[A-Za-z0-9._:-]{1,80}$/;
const STATUS: readonly EventStatus[] = ['upcoming', 'live', 'finished', 'postponed', 'cancelled'];
const clean = (x: unknown) => (typeof x === 'string' ? x.replace(/[\u0000-\u001f\u007f<>]/g, '').replace(/\s+/g, ' ').trim().slice(0, SPORTS_LIMITS.text) : '');

/** Strict parse of an untrusted feed: invalid events are dropped (counted), never repaired into fiction. */
export function parseSportsFeed(text: string, origin: SportsFeed['origin'], fetchedAt: number): FeedParse {
  if (text.length > SPORTS_LIMITS.bytes) return { ok: false, reason: 'TOO_LARGE' };
  let raw: unknown; try { raw = JSON.parse(text); } catch { return { ok: false, reason: 'NOT_JSON' }; }
  const r = raw as { provider?: unknown; events?: unknown };
  if (!r || typeof r !== 'object' || !Array.isArray(r.events)) return { ok: false, reason: 'SHAPE' };
  const events: SportsEvent[] = []; let dropped = 0; const seen = new Set<string>();
  for (const e of r.events.slice(0, SPORTS_LIMITS.events) as Array<Record<string, unknown>>) {
    const startMs = typeof e?.start === 'string' && /^\d{4}-\d\d-\d\dT\d\d:\d\d(:\d\d(\.\d+)?)?(Z|[+-]\d\d:\d\d)$/.test(e.start) ? Date.parse(e.start) : NaN;
    const status = STATUS.includes(e?.status as EventStatus) ? e.status as EventStatus : null;
    const ev = { id: String(e?.id ?? ''), sport: clean(e?.sport), competition: clean(e?.competition), home: clean(e?.home), away: clean(e?.away) };
    const sc = e?.score as { home?: unknown; away?: unknown } | null | undefined;
    const score = sc && Number.isInteger(sc.home) && Number.isInteger(sc.away) && (sc.home as number) >= 0 && (sc.away as number) >= 0 && (sc.home as number) < 1000 && (sc.away as number) < 1000 ? { home: sc.home as number, away: sc.away as number } : null;
    const eventTitle = !ev.home && !ev.away && ev.competition ? clean(e?.eventTitle) : '';
    if (!ID.test(ev.id) || seen.has(ev.id) || !ev.sport || (!eventTitle && (!ev.home || !ev.away)) || !Number.isFinite(startMs) || !status) { dropped++; continue; }
    // A finished event without a score stays without one: results are never invented.
    seen.add(ev.id);
    events.push({ ...ev, ...(eventTitle ? { eventTitle } : {}), startMs, status, score: eventTitle || status === 'upcoming' ? null : score, broadcasters: (Array.isArray(e.broadcasters) ? e.broadcasters : []).slice(0, SPORTS_LIMITS.broadcasters).map(clean).filter(Boolean) });
  }
  dropped += Math.max(0, r.events.length - SPORTS_LIMITS.events);
  events.sort((a, b) => a.startMs - b.startMs || a.id.localeCompare(b.id));
  return { ok: true, feed: { origin, provider: clean(r.provider) || 'unknown', fetchedAt, events }, dropped };
}

export type SportsTab = 'live' | 'upcoming' | 'results';
export function tabOf(e: SportsEvent): SportsTab { return e.status === 'live' ? 'live' : e.status === 'finished' ? 'results' : 'upcoming'; }
export function sportsList(feed: SportsFeed, tab: SportsTab, sport: string | null): SportsEvent[] {
  const list = feed.events.filter(e => tabOf(e) === tab && (!sport || e.sport === sport));
  return tab === 'results' ? list.reverse() : list;
}
export const sportsOf = (feed: SportsFeed) => [...new Set(feed.events.map(e => e.sport))].sort((a, b) => a.localeCompare(b));
export const isStale = (feed: SportsFeed, nowMs: number) => nowMs - feed.fetchedAt > SPORTS_LIMITS.staleMs;

export interface ChannelMatch { channelId: string; channelName: string; method: 'broadcaster' | 'guide'; playable: boolean }
/**
 * Event → channel on the user's lineup: (1) a broadcaster name/tvg-id that maps to a channel by the same
 * merge key the lineup uses; (2) a guide programme on a mapped channel whose title names both teams and
 * which airs around the start. Several matches are kept (fallbacks); playable ones first.
 */
export function mapEventToChannels(e: SportsEvent, live: LiveService | null): ChannelMatch[] {
  if (!live) return [];
  const out = new Map<string, ChannelMatch>();
  const channels = live.channels();
  const byKey = new Map(channels.map(c => [mergeKey(c.name), c] as const));
  for (const b of e.broadcasters) {
    const c = channels.find(x => x.epg?.guideId === b) ?? byKey.get(mergeKey(b));
    if (c && !out.has(c.id)) out.set(c.id, { channelId: c.id, channelName: c.name, method: 'broadcaster', playable: c.playable });
  }
  // A named race or fight card requires explicit broadcaster mapping. Never infer it from a league name.
  const team = (s: string) => fold(e.sport) === 'football' ? fold(s).replace(/^vllaznia shkoder$/, 'vllaznia') : fold(s);
  const home = team(e.home), away = team(e.away);
  if (home !== away && home.length >= 3 && away.length >= 3) {
    for (const c of channels) {
      if (out.has(c.id)) continue;
      const hit = live.schedule(c.id, e.startMs - 30 * 60000, e.startMs + 30 * 60000, 6).some(p => {
        const t = ' ' + fold(p.title) + ' ';
        return t.includes(' ' + home + ' ') && t.includes(' ' + away + ' ');
      });
      if (hit) out.set(c.id, { channelId: c.id, channelName: c.name, method: 'guide', playable: c.playable });
    }
  }
  return [...out.values()].sort((a, b) => Number(b.playable) - Number(a.playable));
}
/** Watch is offered only for a live (or about-to-start) event with a mapped, playable channel. */
export function watchTarget(e: SportsEvent, matches: readonly ChannelMatch[], nowMs: number): ChannelMatch | null {
  const soon = e.status === 'upcoming' && e.startMs - nowMs <= 15 * 60000 && e.startMs > nowMs - 3 * 3600000;
  if (e.status !== 'live' && !soon) return null;
  return matches.find(m => m.playable) ?? null;
}
