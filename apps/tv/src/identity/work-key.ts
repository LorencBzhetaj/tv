// WorkKey: the stable identity used by progress, lists, search, details and the resolver
// (Final-Spec-03 §4.2). Record ids stay provider-scoped; a WorkKey joins records across lanes.
// Never derived from titles.
export type WorkKind = 'movie' | 'series' | 'episode' | 'channel';
export type WorkKey = string;

const SEGMENT = /^[A-Za-z0-9][A-Za-z0-9._~-]{0,80}$/;
const RESERVED = new Set(['__proto__', 'constructor', 'prototype']);
const segment = (value: string): boolean => SEGMENT.test(value) && !RESERVED.has(value);
const positive = (value: number): boolean => Number.isSafeInteger(value) && value > 0;
const nonNegative = (value: number): boolean => Number.isSafeInteger(value) && value >= 0 && value <= 9999;

export function movieKey(tmdb: number): WorkKey { if (!positive(tmdb)) throw new Error('INVALID_TMDB_ID'); return `m:tmdb:${tmdb}`; }
export function seriesKey(tmdb: number): WorkKey { if (!positive(tmdb)) throw new Error('INVALID_TMDB_ID'); return `s:tmdb:${tmdb}`; }
export function episodeKey(tmdbSeries: number, season: number, episode: number): WorkKey {
  if (!positive(tmdbSeries) || !nonNegative(season) || !positive(episode)) throw new Error('INVALID_EPISODE_ID');
  return `e:tmdb:${tmdbSeries}:${season}:${episode}`;
}
export function channelKey(providerId: string, channelId: string): WorkKey {
  if (!segment(providerId) || !segment(channelId)) throw new Error('INVALID_CHANNEL_ID');
  return `c:${providerId}:${channelId}`;
}
/** Lane B channels: `c:user:<sourceId>:<tvg-id or normalized name + index>`. */
export function userChannelKey(sourceId: string, channelRef: string): WorkKey {
  if (!segment(sourceId) || !segment(channelRef)) throw new Error('INVALID_CHANNEL_ID');
  return `c:user:${sourceId}:${channelRef}`;
}
/** Provider-scoped fallback when no TMDB identity exists (DEC-23). */
export function providerWorkKey(kind: Exclude<WorkKind, 'channel'>, providerId: string, recordId: string): WorkKey {
  if (!segment(providerId) || !segment(recordId)) throw new Error('INVALID_PROVIDER_ID');
  return `${kind[0]}:p:${providerId}:${recordId}`;
}

export interface ParsedWorkKey { kind: WorkKind; scheme: 'tmdb' | 'provider' | 'user'; parts: string[] }
export function parseWorkKey(key: unknown): ParsedWorkKey | null {
  if (typeof key !== 'string' || key.length > 200) return null;
  const p = key.split(':');
  const kinds: Record<string, WorkKind> = { m: 'movie', s: 'series', e: 'episode', c: 'channel' };
  const kind = kinds[p[0] ?? ''];
  if (!kind) return null;
  const ints = (xs: string[]) => xs.every(x => /^(0|[1-9]\d{0,9})$/.test(x));
  if (p[1] === 'tmdb') {
    if (kind === 'episode' && p.length === 5 && ints(p.slice(2)) && Number(p[2]) > 0 && Number(p[4]) > 0) return { kind, scheme: 'tmdb', parts: p.slice(2) };
    if ((kind === 'movie' || kind === 'series') && p.length === 3 && ints([p[2] ?? '']) && Number(p[2]) > 0) return { kind, scheme: 'tmdb', parts: [p[2] ?? ''] };
    return null;
  }
  if (p[1] === 'p' && kind !== 'channel' && p.length === 4 && segment(p[2] ?? '') && segment(p[3] ?? '')) return { kind, scheme: 'provider', parts: p.slice(2) };
  if (kind === 'channel' && p[1] === 'user' && p.length === 4 && segment(p[2] ?? '') && segment(p[3] ?? '')) return { kind, scheme: 'user', parts: p.slice(2) };
  if (kind === 'channel' && p.length === 3 && p[1] !== 'user' && segment(p[1] ?? '') && segment(p[2] ?? '')) return { kind, scheme: 'provider', parts: p.slice(1) };
  return null;
}
export const isWorkKey = (key: unknown): key is WorkKey => parseWorkKey(key) !== null;

/** Versioned alias table: a reviewed re-mapping keeps progress (AC-ID-3). Cycles are refused. */
export class AliasTable {
  #map = new Map<WorkKey, WorkKey>();
  version = 0;
  set(from: WorkKey, to: WorkKey): void {
    const a = parseWorkKey(from), b = parseWorkKey(to);
    if (!a || !b || a.kind !== b.kind) throw new Error('INVALID_ALIAS');
    if (this.resolve(to) === from || from === to) throw new Error('ALIAS_CYCLE');
    this.#map.set(from, to);
    this.version++;
  }
  resolve(key: WorkKey): WorkKey {
    let current = key;
    for (let hops = 0; hops < 8; hops++) { const next = this.#map.get(current); if (!next) return current; current = next; }
    throw new Error('ALIAS_DEPTH');
  }
  entries(): Array<[WorkKey, WorkKey]> { return [...this.#map.entries()].sort((x, y) => x[0].localeCompare(y[0], 'en')); }
}
