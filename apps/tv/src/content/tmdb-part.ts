// TMDB metadata in LORI TV (DEC-09). Input is the publisher's packaged metadata file, treated as
// untrusted: strict shapes, bounded counts and lengths, package-local images only. Everything it
// yields is METADATA ONLY: availability stays 'unavailable' unless a verified source part makes the
// same WorkKey playable. The TV never contacts TMDB; there is no token on this side.
import type { CatalogEntry } from '../catalog/unified';
import type { CatalogPart } from '../app/catalog-service';
import type { WorkKey } from '../identity/work-key';

export interface Trailer { site: 'youtube'; key: string; name: string; type: 'trailer' | 'teaser'; official: boolean }
export interface EpisodeInfo { number: number; title: string; overview: string; airDate: string | null; runtimeMin: number | null }
export interface SeasonInfo { number: number; name: string; episodeCount: number; airDate: string | null; episodes: EpisodeInfo[] }
export interface WorkExtras {
  backdropUrl: string | null; runtimeMin: number | null; certification: { country: string; rating: string } | null;
  directors: string[]; cast: Array<{ name: string; character: string | null }>; trailers: Trailer[]; seasons: SeasonInfo[]; originalTitle: string | null;
  /** Where to watch (TMDB watch providers, data by JustWatch), by region. Information only: never makes a title playable. */
  watch: Record<string, WatchOffer[]>;
  /** IMDb id (B1): the id add-ons are asked by. Never shown, never makes a title playable. */
  imdb?: string | null;
  /** First release (films) or first air date (series), ISO date. Upcoming rows show it. */
  releaseDate?: string | null;
  /** Film series this film belongs to (TMDB collection). */
  collection?: { id: number; name: string } | null;
  /** ISO 639-1 original language (filters; anime detection). */
  originalLanguage?: string | null;
  /** Series status as published (e.g. "Returning Series", "Ended"). */
  status?: string | null;
  /** Latest aired and next scheduled episode (series): "New episode" and "Next episode" labels. */
  lastEpisode?: EpisodeMark | null;
  nextEpisode?: EpisodeMark | null;
  /** Japanese animation (genre Animation + original language ja). */
  anime?: boolean;
}
export interface EpisodeMark { season: number; number: number; airDate: string | null }
export type OfferType = 'flatrate' | 'free' | 'ads' | 'rent' | 'buy';
export interface WatchOffer { providerId: number; provider: string; type: OfferType }
/** Display region order until the user's region is a setting: Albania, then UK, then US. */
export const WATCH_REGION_ORDER = ['AL', 'GB', 'US'] as const;
export function watchFor(x: Pick<WorkExtras, 'watch'> | null | undefined, regions: readonly string[] = WATCH_REGION_ORDER): { region: string; offers: WatchOffer[] } | null {
  for (const r of regions) { const o = x?.watch[r]; if (o?.length) return { region: r, offers: o }; }
  return null;
}
/**
 * Discovery rows (metadata only). Standard ids have localized titles on the TV; genre, collection and
 * service rows carry their name from the data. One grammar for the publisher file, the catalog API and the TV.
 */
export interface DiscoveryRow { id: string; keys: WorkKey[]; title?: string }
export const ROW_ID = /^((trending|popular|top_rated|upcoming|now_playing)-movies|(trending|popular|top_rated|on_the_air|airing_today)-series|anime-(movies|series)|genre-(movies|series)-[1-9][0-9]{0,5}|collection-[1-9][0-9]{0,9}|service-(movies|series)-[1-9][0-9]{0,6})$/;
export const STANDARD_ROW_IDS = Object.freeze(['trending-movies', 'trending-series', 'popular-movies', 'popular-series', 'top_rated-movies', 'top_rated-series',
  'upcoming-movies', 'now_playing-movies', 'on_the_air-series', 'airing_today-series', 'anime-movies', 'anime-series']);
/** Whether a row lists films or series (collections are films). */
export const rowKind = (id: string): 'movie' | 'series' => (/-series($|-)/.test(id) ? 'series' : 'movie');
export interface TmdbPart extends CatalogPart { rows: DiscoveryRow[]; extras: Map<WorkKey, WorkExtras> }

export const TMDB_LIMITS = { works: 2000, rows: 80, rowKeys: 40, text: 2000, title: 300, genres: 12, cast: 20, trailers: 3, seasons: 200, episodes: 3000 } as const;
const KEY = /^(m|s):tmdb:[1-9][0-9]{0,9}$/;
/** Images must be inside the package (img-src 'self'); anything else is dropped. */
const LOCAL_IMAGE = /^media\/tmdb\/w[0-9]{2,4}-[A-Za-z0-9_-]{1,80}\.(jpg|jpeg|png|webp)$/;
const obj = (v: unknown): v is Record<string, unknown> => !!v && typeof v === 'object' && !Array.isArray(v);
const arr = (v: unknown): unknown[] => (Array.isArray(v) ? v : []);
const str = (v: unknown, max: number = TMDB_LIMITS.text) => (typeof v === 'string' ? v.replace(/[\u0000-\u001f\u007f]/g, ' ').trim().slice(0, max) : '');
const int = (v: unknown, min = 0, max = 100000) => (Number.isInteger(v) && (v as number) >= min && (v as number) <= max ? (v as number) : null);
const IMDB = /^tt\d{5,10}$/;
const mark = (v: unknown): EpisodeMark | null => (obj(v) && int(v.season, 0, 500) !== null && int(v.number, 1, 5000) !== null ? { season: v.season as number, number: v.number as number, airDate: date(v.airDate) } : null);
const date = (v: unknown) => (typeof v === 'string' && /^\d{4}-\d\d-\d\d$/.test(v) ? v : null);
const img = (v: unknown) => (typeof v === 'string' && LOCAL_IMAGE.test(v) ? v : null);

export type ImageRule = (v: unknown) => string | null;
/** Package-local images (the bundled publisher file). */
export const packagedImage: ImageRule = img;
/** Untrusted episode list: bounded count and lengths. */
export function parseEpisodes(v: unknown): EpisodeInfo[] {
  return arr(v).filter(obj).filter(e => int(e.number, 1, 5000) !== null).slice(0, TMDB_LIMITS.episodes).map(e => ({ number: e.number as number, title: str(e.title, TMDB_LIMITS.title), overview: str(e.overview), airDate: date(e.airDate), runtimeMin: int(e.runtimeMin, 1, 1000) }));
}
/**
 * One untrusted work (publisher file or catalog API). Images pass through `image` (anything it refuses
 * becomes null). METADATA ONLY: availability 'unavailable', no sources, whatever the input says.
 */
const OFFER_TYPES: readonly OfferType[] = ['flatrate', 'free', 'ads', 'rent', 'buy'];
function parseWatch(v: unknown): Record<string, WatchOffer[]> {
  const out: Record<string, WatchOffer[]> = {};
  if (!obj(v)) return out;
  for (const [region, list] of Object.entries(v).slice(0, 10)) {
    if (!/^[A-Z]{2}$/.test(region)) continue;
    const offers = arr(list).filter(obj).flatMap(o => { const id = int(o.providerId, 1, 1e7), name = str(o.provider, 60), type = o.type as OfferType; return id !== null && name && OFFER_TYPES.includes(type) ? [{ providerId: id, provider: name, type }] : []; }).slice(0, 30);
    if (offers.length) out[region] = offers;
  }
  return out;
}
export function parseWork(w: unknown, image: ImageRule, mode?: 'packed-details'): { ok: true; entry: CatalogEntry; extras: WorkExtras } | { ok: false; reason: string } {
  if (!obj(w) || typeof w.workKey !== 'string' || !KEY.test(w.workKey)) return { ok: false, reason: 'tmdb: invalid work' };
  const kind = w.workKey.startsWith('m:') ? 'movie' : 'series';
  if (w.kind !== kind || w.playable !== false) return { ok: false, reason: `${w.workKey}: invalid kind/playable` };
  const title = str(w.title, TMDB_LIMITS.title); if (!title) return { ok: false, reason: `${w.workKey}: no title` };
  const r = obj(w.rating) && typeof w.rating.value === 'number' && w.rating.value >= 0 && w.rating.value <= 10 && int(w.rating.votes, 1, 1e9) ? { value: w.rating.value, votes: w.rating.votes as number } : null;
  const cast = arr(w.cast).filter(obj).map(c => ({ name: str(c.name, 120), character: str(c.character, 120) || null })).filter(c => c.name).slice(0, TMDB_LIMITS.cast);
  const entry: CatalogEntry = { workKey: w.workKey, kind, title, titles: { en: title }, aliases: [str(w.originalTitle, TMDB_LIMITS.title)].filter(o => o && o !== title), description: str(w.overview),
    year: int(w.year, 1800, 3000), genres: arr(w.genres).map(g => str(g, 60)).filter(Boolean).slice(0, TMDB_LIMITS.genres), people: cast.map(c => c.name),
    posterUrl: image(w.posterUrl), rating: r, availability: 'unavailable', sourceCount: 0, lanes: [], offers: [], series: null };
  const cert = obj(w.certification) && /^[A-Z]{2}$/.test(String(w.certification.country)) && str(w.certification.rating, 12) ? { country: String(w.certification.country), rating: str(w.certification.rating, 12) } : null;
  const details = new Map(arr(w.seasonDetails).filter(obj).map(s => [s.number, s]));
  const extras: WorkExtras = {
    backdropUrl: image(w.backdropUrl), runtimeMin: int(w.runtimeMin, 1, 1000), certification: cert, originalTitle: str(w.originalTitle, TMDB_LIMITS.title) || null,
    directors: arr(w.directors).filter(obj).map(d => str(d.name, 120)).filter(Boolean).slice(0, 3), cast,
    trailers: arr(w.trailers).filter(obj).filter(t => t.site === 'youtube' && typeof t.key === 'string' && /^[A-Za-z0-9_-]{6,20}$/.test(t.key))
      .map(t => ({ site: 'youtube' as const, key: t.key as string, name: str(t.name, 120), type: t.type === 'teaser' ? 'teaser' as const : 'trailer' as const, official: t.official === true })).slice(0, TMDB_LIMITS.trailers),
    watch: parseWatch(w.watch),
    imdb: typeof w.imdb === 'string' && IMDB.test(w.imdb) ? w.imdb : null,
    releaseDate: date(kind === 'movie' ? w.releaseDate : w.firstAirDate),
    collection: obj(w.collection) && int(w.collection.id, 1, 1e10) !== null && str(w.collection.name, 120) ? { id: w.collection.id as number, name: str(w.collection.name, 120) } : null,
    originalLanguage: typeof w.originalLanguage === 'string' && /^[a-z]{2}$/.test(w.originalLanguage) ? w.originalLanguage : null,
    status: str(w.status, 40) || null,
    lastEpisode: mark(w.lastEpisode), nextEpisode: mark(w.nextEpisode),
    anime: w.anime === true,
    // Season 0 holds specials (B2): kept, listed after the regular seasons by the screens.
    seasons: arr(w.seasons).filter(obj).filter(s => int(s.number, 0, mode ? 9999 : 500) !== null).slice(0, mode ? 600 : TMDB_LIMITS.seasons).map(s => {
      const d = details.get(s.number);
      return { number: s.number as number, name: str(s.name, 120), episodeCount: int(s.episodeCount) ?? 0, airDate: date(s.airDate),
        episodes: parseEpisodes(d?.episodes) };
    }),
  };
  return { ok: true, entry, extras };
}

/** The exact notice of the TMDB API Terms §3 (owner confirmed personal, non-commercial use 2026-12-10). */
export const TMDB_NOTICE = 'This application uses TMDB and the TMDB APIs but is not endorsed, certified, or otherwise approved by TMDB.';
/** API Terms §1.C: TMDB data may not be cached longer than 6 months. Kept below that in every calendar. */
export const TMDB_MAX_AGE_MS = 180 * 86400000;
/** `nowMs`: packaged data past the cache limit (or without a valid date) is refused, so an old package stops showing it. */
export function parseTmdbPart(doc: unknown, nowMs?: number): { ok: true; part: TmdbPart } | { ok: false; reason: string } {
  if (!obj(doc) || doc.schema !== 1 || doc.source !== 'tmdb' || !Array.isArray(doc.works)) return { ok: false, reason: 'TMDB_DOC_INVALID' };
  if (nowMs !== undefined) {
    const at = typeof doc.generatedAt === 'string' ? Date.parse(doc.generatedAt) : NaN;
    if (!Number.isFinite(at) || nowMs - at > TMDB_MAX_AGE_MS) return { ok: false, reason: 'TMDB_DATA_EXPIRED' };
  }
  if (doc.works.length > TMDB_LIMITS.works) return { ok: false, reason: 'TMDB_DOC_TOO_LARGE' };
  const entries: CatalogEntry[] = [], extras = new Map<WorkKey, WorkExtras>(), report: string[] = [];
  for (const w of doc.works) {
    if (obj(w) && typeof w.workKey === 'string' && extras.has(w.workKey)) { report.push('tmdb: invalid work'); continue; }
    const r = parseWork(w, img);
    if (!r.ok) { report.push(r.reason); continue; }
    entries.push(r.entry); extras.set(r.entry.workKey, r.extras);
  }
  const seen = new Set<string>();
  const rows: DiscoveryRow[] = arr(doc.rows).filter(obj).filter(r => typeof r.id === 'string' && ROW_ID.test(r.id) && !seen.has(r.id) && !!seen.add(r.id)).slice(0, TMDB_LIMITS.rows)
    .map(r => { const title = STANDARD_ROW_IDS.includes(r.id as string) ? '' : str(r.title, 80);
      return { id: r.id as string, keys: arr(r.keys).filter((k): k is string => typeof k === 'string' && extras.has(k) && k.startsWith(rowKind(r.id as string) === 'series' ? 's:' : 'm:')).slice(0, TMDB_LIMITS.rowKeys), ...(title ? { title } : {}) }; });
  // B1: IMDb id → WorkKey, first title wins (add-ons are asked by this id; it never changes a WorkKey).
  const imdb = new Map<string, WorkKey>();
  for (const [k, x] of extras) if (x.imdb && !imdb.has(x.imdb)) imdb.set(x.imdb, k);
  const attribution = arr(doc.attribution).map(a => str(a, 300)).filter(Boolean).slice(0, 3);
  return { ok: true, part: { id: 'tmdb', entries, candidates: new Map(), report, attribution, rows, extras, imdb } };
}
