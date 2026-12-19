// Progress rules (Final-Spec-03 §9) and the DEC-11/DEC-27 autoplay decision. Pure functions.
import type { ProgressRecord } from '../storage/stores';
import type { WorkKey } from '../identity/work-key';

export const PROGRESS_RULES = Object.freeze({ startedMs: 120000, startedRatio: 0.03, completedRatio: 0.9, resumeBackMs: 10000, continueMax: 20, nextEpisodeDays: 30 });
export const AUTOPLAY_RULES = Object.freeze({ countdownMs: 10000, chainLimit: 3 });

export function progressState(positionMs: number, durationMs: number, ended = false): 'none' | 'started' | 'completed' {
  if (ended || (durationMs > 0 && positionMs >= durationMs * PROGRESS_RULES.completedRatio)) return 'completed';
  if (positionMs > PROGRESS_RULES.startedMs || (durationMs > 0 && positionMs > durationMs * PROGRESS_RULES.startedRatio)) return 'started';
  return 'none';
}
export function resumePosition(record: ProgressRecord | undefined): number {
  if (!record || record.state !== 'started') return 0;
  return Math.max(0, record.positionMs - PROGRESS_RULES.resumeBackMs);
}
/** Builds the record to store, or null when nothing should be stored (below the started rule). */
export function nextProgress(workKey: WorkKey, positionMs: number, durationMs: number, ended: boolean, at: string, sourceId: string | null): ProgressRecord | null {
  const state = progressState(positionMs, durationMs, ended);
  if (state === 'none') return null;
  return { workKey, positionMs: Math.max(0, Math.round(positionMs)), durationMs: Math.max(0, Math.round(durationMs)), state, updatedAt: at, lastSourceStableId: sourceId };
}

/** Watched = finished at least once, independent of the current (re)watch position. */
export function isWatched(record: ProgressRecord | undefined): boolean {
  return !!record && (record.state === 'completed' || typeof record.completedAt === 'string');
}
/**
 * Merges a new record with the stored one: a rewatch of a finished title keeps its completedAt while the new
 * position is tracked; finishing again refreshes completedAt. Null (below the started rule) keeps the stored record.
 */
export function mergeProgress(prev: ProgressRecord | undefined, next: ProgressRecord | null): ProgressRecord | null {
  if (!next) return null;
  if (next.state === 'completed') return { ...next, completedAt: next.updatedAt };
  const completedAt = prev?.completedAt ?? (prev?.state === 'completed' ? prev.updatedAt : undefined);
  return completedAt ? { ...next, completedAt } : next;
}

/** Episode row state: "Watched", "Continue 01:23", both while a watched episode is rewatched, or nothing. */
export function episodeRowState(record: ProgressRecord | undefined, words: { watched: string; resumeAt: (clock: string) => string }, clock: (ms: number) => string): string {
  const start = resumePosition(record);
  const resume = start > 0 ? words.resumeAt(clock(start)) : '';
  return isWatched(record) ? (resume ? `${words.watched} · ${resume}` : words.watched) : resume;
}

export interface EpisodeRef { workKey: WorkKey; seriesKey: WorkKey; season: number; number: number; eligible: boolean }
/** Episodes known only from progress (played from a source found on demand): their series still gets one card. */
export function episodesFromProgress(records: readonly ProgressRecord[], known: readonly EpisodeRef[]): EpisodeRef[] {
  const have = new Set(known.map(e => e.workKey));
  return records.flatMap(r => { const m = have.has(r.workKey) ? null : /^e:tmdb:(\d+):(\d+):(\d+)$/.exec(r.workKey); return m ? [{ workKey: r.workKey, seriesKey: `s:tmdb:${m[1]}` as WorkKey, season: +m[2]!, number: +m[3]!, eligible: false }] : []; });
}
export interface ContinueEntry { workKey: WorkKey; kind: 'resume' | 'next'; positionMs: number; updatedAt: string }

/** Continue Watching: started items, plus the next episode after a recently completed one. */
export function continueWatching(records: ProgressRecord[], episodes: EpisodeRef[], now: string, hidden: ReadonlySet<WorkKey> = new Set()): ContinueEntry[] {
  const bySeries = new Map<WorkKey, EpisodeRef[]>();
  for (const e of episodes) { const list = bySeries.get(e.seriesKey) ?? []; list.push(e); bySeries.set(e.seriesKey, list); }
  for (const list of bySeries.values()) list.sort((a, b) => a.season - b.season || a.number - b.number);
  const episodeOf = new Map(episodes.map(e => [e.workKey, e]));
  const out = new Map<WorkKey, ContinueEntry>();
  const horizon = Date.parse(now) - PROGRESS_RULES.nextEpisodeDays * 86400000;
  const sorted = [...records].sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
  for (const r of sorted) {
    const ep = episodeOf.get(r.workKey);
    const slot = ep ? ep.seriesKey : r.workKey;
    if (out.has(slot) || hidden.has(slot)) continue;
    if (r.state === 'started') { out.set(slot, { workKey: r.workKey, kind: 'resume', positionMs: resumePosition(r), updatedAt: r.updatedAt }); continue; }
    if (ep && Date.parse(r.updatedAt) >= horizon) {
      const next = nextEpisode(ep, bySeries.get(ep.seriesKey) ?? [], records);
      if (next) out.set(slot, { workKey: next.workKey, kind: 'next', positionMs: 0, updatedAt: r.updatedAt });
    }
  }
  return [...out.values()].slice(0, PROGRESS_RULES.continueMax);
}
export function nextEpisode(current: EpisodeRef, seriesEpisodes: EpisodeRef[], records: ProgressRecord[] = []): EpisodeRef | null {
  const done = new Set(records.filter(isWatched).map(r => r.workKey));
  const ordered = [...seriesEpisodes].sort((a, b) => a.season - b.season || a.number - b.number);
  const index = ordered.findIndex(e => e.workKey === current.workKey);
  return ordered.slice(index + 1).find(e => e.eligible && !done.has(e.workKey)) ?? null;
}

export interface AutoplayInputs {
  enabled: boolean; contentKind: 'episode' | 'movie' | 'live' | 'trailer'; completed: boolean; endOfStream: boolean;
  playerPlaying: boolean; appVisible: boolean; sleepTimerExpired: boolean; next: EpisodeRef | null; pinRequired: boolean; chainCount: number;
}
export type AutoplayDecision = { action: 'none'; reason: string } | { action: 'up-next'; reason: string } | { action: 'still-watching' } | { action: 'countdown'; ms: number };
/** DEC-11/DEC-27: optional, Off by default; countdown only when every condition holds. */
export function autoplayDecision(i: AutoplayInputs): AutoplayDecision {
  if (i.contentKind !== 'episode') return { action: 'none', reason: 'not-an-episode' };
  if (!i.next || !i.next.eligible) return { action: 'none', reason: 'no-eligible-next' };
  if (!i.enabled) return { action: 'up-next', reason: 'setting-off' };
  if (!i.endOfStream || !i.completed) return { action: 'none', reason: 'not-completed' };
  if (!i.playerPlaying || !i.appVisible || i.sleepTimerExpired) return { action: 'up-next', reason: 'state' };
  if (i.pinRequired) return { action: 'up-next', reason: 'pin-required' };
  if (i.chainCount >= AUTOPLAY_RULES.chainLimit) return { action: 'still-watching' };
  return { action: 'countdown', ms: AUTOPLAY_RULES.countdownMs };
}
