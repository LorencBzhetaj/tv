// Multi-Watch Quick Switch (owner decision 2026-12-05).
// On the UE50M70HAUXXH, two simultaneous streams are not possible: one video decoder per app, and HTML5
// <video> pauses AVPlay (hardware probe 2026-12-05). This finding is for this model only and is not
// generalised to other Samsung TVs. Multi-Watch is therefore a set of up to four pinned channels shown
// as tiles: a logo, Now/Next from the EPG, and the active channel marked. Exactly ONE stream plays, in
// the existing single-surface player; CH± there switches only between the pinned channels. Tiles never
// decode video. A static preview would appear only from a legitimate, packaged image source; none exists
// today, so tiles show the channel number and a monogram.
import type { GuideProgramme } from './xmltv';
import type { LiveService } from './live-service';

export const QUICK_SWITCH_MAX = 4;
const ID = /^[\x21-\x7e]{1,200}$/;

export interface QuickTile {
  id: string; number: number; name: string;
  /** Up to two letters for the logo badge (no remote logo is ever loaded: img-src 'self'). */
  monogram: string;
  now: GuideProgramme | null; next: GuideProgramme | null;
  playable: boolean;
  /** The channel the player is on, or was on when it closed. */
  active: boolean;
}

/** Sanitise a stored selection: valid ids, no duplicates, at most QUICK_SWITCH_MAX. */
export function cleanSelection(raw: unknown): string[] {
  if (!Array.isArray(raw)) return [];
  const out: string[] = [];
  for (const v of raw) if (typeof v === 'string' && ID.test(v) && !out.includes(v) && out.length < QUICK_SWITCH_MAX) out.push(v);
  return out;
}

export type ToggleResult = { list: string[]; result: 'added' | 'removed' | 'full' };
export function toggleQuick(list: readonly string[], id: string): ToggleResult {
  if (list.includes(id)) return { list: list.filter(x => x !== id), result: 'removed' };
  if (list.length >= QUICK_SWITCH_MAX) return { list: [...list], result: 'full' };
  return { list: [...list, id], result: 'added' };
}

export function monogram(name: string): string {
  const words = name.replace(/\(.*?\)/g, ' ').split(/[^\p{L}\p{N}]+/u).filter(Boolean);
  const letters = words.length >= 2 ? words[0]![0]! + words[1]![0]! : (words[0] ?? '?').slice(0, 2);
  return letters.toUpperCase();
}

/** Tiles for the pinned channels that still exist in the lineup, in pinned order. */
export function quickTiles(live: LiveService, ids: readonly string[], nowMs: number, activeId: string | null): QuickTile[] {
  const active = activeId ? live.get(activeId)?.id ?? null : null;
  const out: QuickTile[] = [];
  for (const id of ids) {
    const c = live.get(id); if (!c || out.some(t => t.id === c.id)) continue;
    const nn = live.nowNext(c.id, nowMs);
    out.push({ id: c.id, number: c.number, name: c.name, monogram: monogram(c.name), now: nn.now, next: nn.next, playable: c.playable, active: c.id === active });
  }
  return out;
}

/** The CH± ring for the player: pinned, existing channels in pinned order (null = whole lineup). */
export function quickRing(live: LiveService, ids: readonly string[]): string[] | null {
  const ring = ids.map(id => live.get(id)?.id).filter((x): x is string => !!x);
  return ring.length >= 2 ? [...new Set(ring)] : null;
}
