// Stremio-compatible add-on client (Final-Spec-03 §5.3, DEC-28). Data only: JSON is parsed by the
// bounded parser and shape-checked; no add-on code, HTML or script is ever executed or rendered.
// The transport is injected (on the TV: a bounded fetch; in tests: fixtures).
import { parseBoundedJson } from '../content/validation.js';

export interface AddonTransport { get(url: string, limits: { maxBytes: number; timeoutMs: number; signal?: AbortSignal }): Promise<Uint8Array> }
export const ADDON_LIMITS = Object.freeze({ maxBytes: 2097152, timeoutMs: 10000, concurrency: 4, metas: 500, streams: 100, videos: 2000, catalogs: 50 });

export interface AddonResource { name: string; types: string[] | null; idPrefixes: string[] | null }
export interface AddonManifest {
  id: string; version: string; name: string; description: string; types: string[];
  resources: AddonResource[]; catalogs: Array<{ type: string; id: string; name: string; extra: string[] }>;
  idPrefixes: string[] | null; epgProvider: boolean;
}
export interface MetaPreview { id: string; type: string; name: string; poster: string | null; releaseInfo: string | null; genres: string[] }
export interface MetaVideo { id: string; title: string; season: number | null; episode: number | null; released: string | null; startTime: string | null; endTime: string | null }
export interface MetaDetail extends MetaPreview { description: string; cast: string[]; imdbRating: number | null; runtime: string | null; videos: MetaVideo[] }

const plain = (v: unknown): v is Record<string, unknown> => !!v && typeof v === 'object' && !Array.isArray(v);
const text = (v: unknown, max = 200): string => (typeof v === 'string' ? v.replace(/[\x00-\x1f‪-‮]/g, ' ').trim().slice(0, max) : '');
const ID = /^[A-Za-z0-9][A-Za-z0-9:._~%-]{0,191}$/;
const TYPES = new Set(['movie', 'series', 'channel', 'tv', 'other']);
const httpsUrl = (v: unknown): string | null => { try { const u = new URL(String(v)); return u.protocol === 'https:' && !u.username && !u.password ? u.href : null; } catch { return null; } };
const iso = (v: unknown): string | null => (typeof v === 'string' && v.length <= 40 && Number.isFinite(Date.parse(v)) ? new Date(Date.parse(v)).toISOString() : null);
const strings = (v: unknown, max: number, len = 80): string[] => (Array.isArray(v) ? v.filter(x => typeof x === 'string').slice(0, max).map(x => text(x, len)).filter(Boolean) : []);
const PRIVATE_HOST = /^(10\.\d{1,3}\.\d{1,3}\.\d{1,3}|192\.168\.\d{1,3}\.\d{1,3}|172\.(1[6-9]|2\d|3[01])\.\d{1,3}\.\d{1,3}|[a-z0-9-]{1,63}\.local)$/i;

/** The add-on base for a typed manifest URL: HTTPS, or HTTP to a private host when explicitly allowed. */
export function addonBase(manifestUrl: string, allowPrivateHttp = false): string {
  let u: URL;
  try { u = new URL(manifestUrl); } catch { throw new Error('ADDON_URL_INVALID'); }
  if (u.username || u.password || u.search || u.hash) throw new Error('ADDON_URL_INVALID');
  if (!(u.protocol === 'https:' || (allowPrivateHttp && u.protocol === 'http:' && PRIVATE_HOST.test(u.hostname)))) throw new Error('ADDON_URL_SCHEME');
  if (!u.pathname.endsWith('/manifest.json')) throw new Error('ADDON_URL_NOT_MANIFEST');
  return u.origin + u.pathname.slice(0, -'/manifest.json'.length);
}
export function routeUrl(base: string, resource: string, type: string, id: string, extra: Record<string, string> = {}): string {
  if (!['catalog', 'meta', 'stream', 'subtitles'].includes(resource) || !TYPES.has(type) || !ID.test(id)) throw new Error('ADDON_ROUTE_INVALID');
  const keys = Object.keys(extra).filter(k => /^[A-Za-z]{1,32}$/.test(k)).sort();
  const extraPart = keys.length ? '/' + keys.map(k => `${k}=${encodeURIComponent(String(extra[k]).slice(0, 200))}`).join('&') : '';
  return `${base}/${resource}/${type}/${encodeURIComponent(id)}${extraPart}.json`;
}

export function parseManifest(value: unknown): { ok: true; value: AddonManifest } | { ok: false; reason: string } {
  if (!plain(value)) return { ok: false, reason: 'MANIFEST_NOT_OBJECT' };
  const id = text(value.id, 120), version = text(value.version, 40), name = text(value.name, 80);
  if (!/^[A-Za-z0-9][A-Za-z0-9._-]{0,119}$/.test(id) || !version || !name) return { ok: false, reason: 'MANIFEST_IDENTITY' };
  const types = strings(value.types, 10).filter(t => TYPES.has(t));
  if (!Array.isArray(value.resources) || !value.resources.length) return { ok: false, reason: 'MANIFEST_RESOURCES' };
  const resources: AddonResource[] = [];
  for (const r of value.resources.slice(0, 10)) {
    if (typeof r === 'string') resources.push({ name: r, types: null, idPrefixes: null });
    else if (plain(r) && typeof r.name === 'string') resources.push({ name: r.name, types: Array.isArray(r.types) ? strings(r.types, 10) : null, idPrefixes: Array.isArray(r.idPrefixes) ? strings(r.idPrefixes, 20, 40) : null });
  }
  const known = resources.filter(r => ['catalog', 'meta', 'stream', 'subtitles', 'addon_catalog'].includes(r.name));
  if (!known.length) return { ok: false, reason: 'MANIFEST_RESOURCES' };
  const catalogs = (Array.isArray(value.catalogs) ? value.catalogs : []).slice(0, ADDON_LIMITS.catalogs).filter(plain)
    .filter(c => TYPES.has(String(c.type)) && ID.test(String(c.id)))
    .map(c => ({ type: String(c.type), id: String(c.id), name: text(c.name, 80) || String(c.id),
      extra: Array.isArray(c.extra) ? c.extra.filter(plain).map(e => text(e.name, 32)).filter(Boolean) : [] }));
  const hints = plain(value.behaviorHints) ? value.behaviorHints : {};
  return { ok: true, value: { id, version, name, description: text(value.description, 400), types, resources: known, catalogs,
    idPrefixes: Array.isArray(value.idPrefixes) ? strings(value.idPrefixes, 20, 40) : null, epgProvider: hints.epgProvider === true } };
}

function preview(m: Record<string, unknown>): MetaPreview | null {
  const id = String(m.id ?? ''), type = String(m.type ?? '');
  const name = text(m.name, 200);
  if (!ID.test(id) || !TYPES.has(type) || !name) return null;
  return { id, type, name, poster: httpsUrl(m.poster), releaseInfo: text(m.releaseInfo, 20) || null, genres: strings(m.genres ?? m.genre, 10, 40) };
}
function video(v: Record<string, unknown>): MetaVideo | null {
  const id = String(v.id ?? '');
  if (!ID.test(id)) return null;
  const int = (x: unknown) => (Number.isSafeInteger(x) && (x as number) >= 0 && (x as number) < 10000 ? x as number : null);
  return { id, title: text(v.title ?? v.name, 200), season: int(v.season), episode: int(v.episode ?? v.number), released: iso(v.released ?? v.firstAired), startTime: iso(v.startTime), endTime: iso(v.endTime) };
}

export function createAddonClient(options: { manifestUrl: string; transport: AddonTransport; allowPrivateHttp?: boolean }) {
  const base = addonBase(options.manifestUrl, options.allowPrivateHttp ?? false);
  let active = 0;
  const queue: Array<() => void> = [];
  let cached: AddonManifest | null = null;
  async function getJson(url: string, signal?: AbortSignal): Promise<unknown> {
    if (active >= ADDON_LIMITS.concurrency) await new Promise<void>(resolve => queue.push(resolve));
    active++;
    try { return parseBoundedJson(await options.transport.get(url, { maxBytes: ADDON_LIMITS.maxBytes, timeoutMs: ADDON_LIMITS.timeoutMs, ...(signal ? { signal } : {}) }), ADDON_LIMITS.maxBytes); }
    finally { active--; queue.shift()?.(); }
  }
  const client = {
    base,
    async manifest(): Promise<AddonManifest> {
      if (cached) return cached;
      const parsed = parseManifest(await getJson(`${base}/manifest.json`));
      if (!parsed.ok) throw new Error(parsed.reason);
      cached = parsed.value;
      return cached;
    },
    async supports(resource: string, type: string, id: string): Promise<boolean> {
      const m = await client.manifest();
      const r = m.resources.find(x => x.name === resource);
      if (!r) return false;
      if (!(r.types ?? m.types).includes(type)) return false;
      const prefixes = r.idPrefixes ?? m.idPrefixes;
      return !prefixes || prefixes.some(p => id.startsWith(p));
    },
    async catalog(type: string, id: string, extra: Record<string, string> = {}): Promise<MetaPreview[]> {
      const body = await getJson(routeUrl(base, 'catalog', type, id, extra));
      const metas = plain(body) && Array.isArray(body.metas) ? body.metas : [];
      return metas.slice(0, ADDON_LIMITS.metas).filter(plain).map(preview).filter((x): x is MetaPreview => !!x);
    },
    /** Guide catalogs (`tv` + `date` extra) return `metasDetailed`. */
    async guide(id: string, date: string): Promise<MetaDetail[]> {
      if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) throw new Error('GUIDE_DATE');
      const body = await getJson(routeUrl(base, 'catalog', 'tv', id, { date }));
      const metas = plain(body) && Array.isArray(body.metasDetailed) ? body.metasDetailed : [];
      return metas.slice(0, ADDON_LIMITS.metas).filter(plain).map(detail).filter((x): x is MetaDetail => !!x);
    },
    async meta(type: string, id: string): Promise<MetaDetail | null> {
      const body = await getJson(routeUrl(base, 'meta', type, id));
      return plain(body) && plain(body.meta) ? detail(body.meta) : null;
    },
    /** All pages of a catalog through the `skip` extra (W6), bounded by ADDON_LIMITS.metas; stops on an empty or repeated page. */
    async catalogAll(type: string, id: string, extra: Record<string, string> = {}): Promise<MetaPreview[]> {
      const out: MetaPreview[] = [], seen = new Set<string>();
      for (let page = 0; page < 20 && out.length < ADDON_LIMITS.metas; page++) {
        const got = await client.catalog(type, id, out.length ? { ...extra, skip: String(out.length) } : extra);
        const fresh = got.filter(m => !seen.has(m.id));
        if (!fresh.length) break;
        for (const m of fresh) { seen.add(m.id); out.push(m); }
      }
      return out.slice(0, ADDON_LIMITS.metas);
    },
    /** Subtitles resource (W6): raw entries, bounded; callers keep only approved origins and known languages. */
    async subtitles(type: string, videoId: string, signal?: AbortSignal): Promise<Array<{ url: string; lang: string }>> {
      const body = await getJson(routeUrl(base, 'subtitles', type, videoId), signal);
      return (plain(body) && Array.isArray(body.subtitles) ? body.subtitles : []).slice(0, 32).filter(plain)
        .flatMap(x => (typeof x.url === 'string' && typeof x.lang === 'string' ? [{ url: x.url.slice(0, 2048), lang: x.lang.slice(0, 16) }] : []));
    },
    /** Raw stream objects, bounded; callers must pass them through `filterStream`. */
    async streams(type: string, videoId: string, signal?: AbortSignal): Promise<unknown[]> {
      const body = await getJson(routeUrl(base, 'stream', type, videoId), signal);
      return plain(body) && Array.isArray(body.streams) ? body.streams.slice(0, ADDON_LIMITS.streams) : [];
    },
  };
  return client;
}
function detail(m: Record<string, unknown>): MetaDetail | null {
  const p = preview(m);
  if (!p) return null;
  const rating = Number(m.imdbRating);
  const videos = Array.isArray(m.videos) ? m.videos.slice(0, ADDON_LIMITS.videos).filter(plain).map(video).filter((x): x is MetaVideo => !!x) : [];
  return { ...p, description: text(m.description, 2000), cast: strings(m.cast, 20, 80), imdbRating: Number.isFinite(rating) && rating >= 0 && rating <= 10 ? rating : null,
    runtime: text(m.runtime, 20) || null, videos };
}
export type AddonClient = ReturnType<typeof createAddonClient>;
