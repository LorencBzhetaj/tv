// Package 3B requirement 4: automatic subtitles by language priority (Albanian, English, Italian by
// default), configurable in Settings. Subtitles come only from sources that already passed the gate
// (packaged sidecars, in-stream tracks, approved add-on subtitle files); this module only orders them.
import type { PreferenceStorage } from '../preferences';

/** ISO 639-1 codes. An empty list means "off unless I choose". */
export const DEFAULT_SUBTITLE_LANGUAGES: readonly string[] = Object.freeze(['sq', 'en', 'it']);
export const SUBTITLE_PRESETS: readonly (readonly string[])[] = Object.freeze([
  DEFAULT_SUBTITLE_LANGUAGES, Object.freeze(['en', 'sq', 'it']), Object.freeze(['it', 'en', 'sq']), Object.freeze([]),
]);
const NAMES: Readonly<Record<string, string>> = { sq: 'Shqip', en: 'English', it: 'Italiano' };
const ALIASES: Readonly<Record<string, string>> = {
  sq: 'sq', sqi: 'sq', alb: 'sq', albanian: 'sq', shqip: 'sq',
  en: 'en', eng: 'en', english: 'en', anglisht: 'en',
  it: 'it', ita: 'it', italian: 'it', italiano: 'it', italisht: 'it',
};
/** A track or file label (e.g. "eng", "English", "en-GB", "sq [CC]") as an ISO 639-1 code, or null. */
export function normalizeLang(label: string): string | null {
  const word = label.toLowerCase().replace(/\[.*?\]|\(.*?\)/g, ' ').trim().split(/[\s_.,;:/-]+/)[0] ?? '';
  if (ALIASES[word]) return ALIASES[word]!;
  return /^[a-z]{2}$/.test(word) ? word : null;
}
/** The first track (by priority, then track order) whose language is in the list; 'off' when none or the list is empty. */
export function pickSubtitle(tracks: ReadonlyArray<{ label: string }>, priority: readonly string[]): number | 'off' {
  for (const lang of priority) { const i = tracks.findIndex(t => normalizeLang(t.label) === lang); if (i >= 0) return i; }
  return 'off';
}
/** Orders subtitle files by priority (unknown languages last, original order otherwise kept). */
export function rankSubtitles<T extends { language: string }>(subs: readonly T[], priority: readonly string[]): T[] {
  const rank = (s: T) => { const i = priority.indexOf(normalizeLang(s.language) ?? ''); return i < 0 ? priority.length : i; };
  return subs.map((s, i) => ({ s, i })).sort((a, b) => rank(a.s) - rank(b.s) || a.i - b.i).map(x => x.s);
}
export const presetLabel = (list: readonly string[]): string => list.map(l => NAMES[l] ?? l.toUpperCase()).join(' → ');

const KEY = 'lori-tv.subtitles.v1';
export function readSubtitlePriority(storage?: PreferenceStorage): string[] {
  try {
    const v: unknown = JSON.parse(storage?.getItem(KEY) ?? 'null');
    if (Array.isArray(v) && v.length <= 5 && v.every(x => typeof x === 'string' && /^[a-z]{2}$/.test(x))) return [...new Set(v as string[])];
  } catch { /* Corrupt storage falls back to the default. */ }
  return [...DEFAULT_SUBTITLE_LANGUAGES];
}
export function saveSubtitlePriority(storage: PreferenceStorage | undefined, list: readonly string[]): boolean {
  try { if (!storage) return false; storage.setItem(KEY, JSON.stringify(list)); return true; } catch { return false; }
}
/** Next preset after `current` (Settings cycles through them). */
export function nextPreset(current: readonly string[]): string[] {
  const i = SUBTITLE_PRESETS.findIndex(p => p.length === current.length && p.every((x, n) => x === current[n]));
  return [...SUBTITLE_PRESETS[(i + 1) % SUBTITLE_PRESETS.length]!];
}
