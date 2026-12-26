// Lane B libraries (package 3): the user's own Xtream account or Jellyfin server as catalog entries plus
// candidates resolved at Play time. Everything a server returns is untrusted: bounded, typed and cleaned here.
// Secrets live in the credential store; a URL that carries one is built only when Play asks for it, stays in
// memory and is never logged. Nothing here widens an origin: the source gate and the media preflight still decide.
import type { Candidate, MediaFormat } from '../providers/contracts';
import type { CatalogPart } from '../app/catalog-service';
import type { CatalogEntry } from '../catalog/unified';
import { movieKey, seriesKey, episodeKey, providerWorkKey, type WorkKey } from '../identity/work-key';
import type { GuideResult } from '../live/xmltv';

export const USER_LIBRARY_LIMITS = Object.freeze({ responseBytes: 16 * 1024 * 1024, movies: 5000, series: 2000, channels: 5000, episodes: 2000 });
export interface HttpRequest { method?: 'GET' | 'POST' | 'DELETE'; headers?: Record<string, string>; body?: string; signal?: AbortSignal }
/** Injected transport: bounded, no cookies, redirects refused (a redirect could carry the credential elsewhere). */
export type LibraryHttp = (url: string, init?: HttpRequest) => Promise<{ status: number; text: string }>;
export type LibraryError = 'RATE_LIMITED' | 'NETWORK' | 'HTTP_STATUS' | 'UNAUTHORIZED' | 'INVALID_RESPONSE' | 'TOO_LARGE' | 'NOT_ALLOWED' | 'NO_COMPATIBLE_STREAM';
export class LibraryFailure extends Error { constructor(readonly reason: LibraryError) { super(reason); } }
export interface LibraryChannel { id: string; name: string; group: string | null; tvgId: string | null; logo: string | null }
/** `audioIndex`: the audio track the viewer picked for this file. */
export interface ResolveOptions { signal?: AbortSignal; audioIndex?: number | undefined }
export interface UserLibrary {
  /** Asks the server, at Play time, how this candidate can be played now. Absent: the candidate is used as it is. */
  resolve?(candidate: Candidate, o?: ResolveOptions): Promise<Candidate>;
  load(signal?: AbortSignal): Promise<{ part: CatalogPart; channels: LibraryChannel[] }>;
  /** Episodes of one series, loaded when the user opens it (providers have no bulk list). */
  episodes(series: WorkKey, signal?: AbortSignal): Promise<NonNullable<CatalogPart['episodes']>>;
  /** Built at Play time; contains a credential, so it is never stored. */
  candidates(key: WorkKey): Candidate[];
  channelUrl(id: string): string | null;
  /** The provider's own TV guide (XMLTV), when it has one. Untrusted; parsed within the XMLTV limits. */
  guide?(nowMs: number, signal?: AbortSignal): Promise<GuideResult | null>;
}

export const rec = (v: unknown): Record<string, unknown> => (v && typeof v === 'object' && !Array.isArray(v) ? v as Record<string, unknown> : {});
export const list = (v: unknown): unknown[] => (Array.isArray(v) ? v : []);
export const text = (v: unknown, max: number): string => (typeof v === 'string' || typeof v === 'number' ? String(v).replace(/[\u0000-\u001f\u007f<>\u2028\u2029]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, max) : '');
export const int = (v: unknown, min: number, max: number): number | null => { const n = typeof v === 'number' ? v : typeof v === 'string' && /^\d{1,12}$/.test(v) ? Number(v) : NaN; return Number.isSafeInteger(n) && n >= min && n <= max ? n : null; };
export const tmdbId = (v: unknown) => int(v, 1, 2 ** 31);

/** MKV, AVI and similar are not listed: no Samsung evidence that this TV's AVPlay plays them. */
export function formatOf(container: string): MediaFormat | null {
  const c = container.toLowerCase().split(',');
  return c.some(x => ['mp4', 'm4v', 'mov'].includes(x)) ? 'mp4' : c.includes('m3u8') ? 'hls' : c.includes('ts') ? 'ts' : null;
}

export async function json(http: LibraryHttp, url: string, init?: HttpRequest): Promise<unknown> {
  let r: { status: number; text: string };
  try { r = await http(url, init); } catch (e) { throw e instanceof LibraryFailure ? e : new LibraryFailure('NETWORK'); }
  if (r.status === 429) throw new LibraryFailure('RATE_LIMITED');
  if (r.status === 401 || r.status === 403) throw new LibraryFailure('UNAUTHORIZED');
  if (r.status < 200 || r.status > 299) throw new LibraryFailure('HTTP_STATUS');
  if (r.text.length > USER_LIBRARY_LIMITS.responseBytes) throw new LibraryFailure('TOO_LARGE');
  try { return JSON.parse(r.text); } catch { throw new LibraryFailure('INVALID_RESPONSE'); }
}

export function entryOf(kind: 'movie' | 'series', workKey: WorkKey, e: { title: string; year: number | null; description: string; genres: string[]; playable: boolean }): CatalogEntry {
  return { workKey, kind, title: e.title, titles: { en: e.title }, aliases: [], description: e.description, year: e.year, genres: e.genres, people: [], posterUrl: null, rating: null,
    availability: e.playable ? 'playable' : 'unavailable', sourceCount: e.playable ? 1 : 0, lanes: e.playable ? ['user'] : [], offers: [], series: null };
}
export const workKeyOf = (kind: 'movie' | 'series', sourceId: string, id: string, tmdb: number | null): WorkKey =>
  (tmdb ? (kind === 'movie' ? movieKey(tmdb) : seriesKey(tmdb)) : providerWorkKey(kind, sourceId, id));
export const episodeKeyOf = (sourceId: string, seriesId: string, seriesTmdb: number | null, season: number, number: number): WorkKey =>
  (seriesTmdb ? episodeKey(seriesTmdb, season, number) : providerWorkKey('episode', sourceId, `${seriesId}~${season}~${number}`));

export function userCandidate(sourceId: string, name: string, workKey: WorkKey, id: string, url: string, format: MediaFormat, x: { credentialRef: string; quality?: string | null; audio?: string[] }): Candidate {
  return { stableSourceId: `${sourceId}:${id}`, workKey, providerId: sourceId, lane: 'user', name, url, format, kind: 'vod', qualityLabel: x.quality ?? null, groupLabel: null,
    audioLanguages: x.audio ?? [], subtitles: [], refresh: 'resolve-again', credentialRef: x.credentialRef, countryWhitelist: null, catalogSourceId: null };
}
