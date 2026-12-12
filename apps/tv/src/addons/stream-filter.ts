// DEC-28 stream filter for Stremio-protocol `stream` objects. Only HTTPS HLS/MP4 `url` streams on
// approved origins become candidates; `externalUrl` becomes a handoff offer; everything that needs
// torrents, usenet, archives, proxies, header spoofing or a non-web-ready path is dropped.
import type { Candidate, HandoffOffer, MediaFormat } from '../providers/contracts';
import type { WorkKey } from '../identity/work-key';
import type { SubtitleRef } from '../content/v2';

export type FilterResult =
  | { accept: true; candidate: Candidate }
  | { accept: false; reason: string }
  | { handoff: HandoffOffer };

const PRIVATE_HOST = /^(10\.\d{1,3}\.\d{1,3}\.\d{1,3}|192\.168\.\d{1,3}\.\d{1,3}|172\.(1[6-9]|2\d|3[01])\.\d{1,3}\.\d{1,3}|[a-z0-9-]{1,63}\.local)$/i;
const FORBIDDEN_FIELDS = ['infoHash', 'fileIdx', 'nzbUrl', 'servers', 'rarUrls', 'zipUrls', '7zipUrls', 'tgzUrls', 'tarUrls', 'ytId', 'sources'];
const LANG = /^[a-z]{2,3}(-[A-Za-z0-9]{2,8})*$/;
const plain = (v: unknown): v is Record<string, unknown> => !!v && typeof v === 'object' && !Array.isArray(v);
const text = (v: unknown, max: number) => (typeof v === 'string' ? v.replace(/[\x00-\x1f]/g, ' ').trim().slice(0, max) : '');

export interface FilterPolicy {
  addonId: string; lane: 'catalog' | 'user'; workKey: WorkKey; kind: 'vod' | 'live';
  approvedMediaOrigins: ReadonlySet<string>; approvedSubtitleOrigins: ReadonlySet<string>;
  /** Lane B only, after the user's explicit acknowledgement (DEC-06). */
  allowPrivateHttp: boolean;
}

export function mediaUrlAllowed(url: string, policy: Pick<FilterPolicy, 'approvedMediaOrigins' | 'allowPrivateHttp'>): string | null {
  let u: URL;
  try { u = new URL(url); } catch { return 'URL_INVALID'; }
  if (u.username || u.password) return 'URL_CREDENTIALS';
  if (u.href !== url && u.href !== url + '/') return 'URL_NOT_CANONICAL';
  if (u.protocol === 'http:') { if (!(policy.allowPrivateHttp && PRIVATE_HOST.test(u.hostname))) return 'HTTP_PUBLIC_HOST'; }
  else if (u.protocol !== 'https:') return 'SCHEME';
  if (!policy.approvedMediaOrigins.has(u.origin)) return 'ORIGIN_NOT_APPROVED';
  return null;
}
/** No extension on the last path segment, or a script/playlist endpoint commonly used for HLS. */
export function probeable(url: string): boolean {
  try { const last = new URL(url).pathname.split('/').pop() ?? ''; return !last.includes('.') || /\.(php|m3u)$/i.test(last); } catch { return false; }
}
export function detectFormat(url: string): MediaFormat | null {
  const path = new URL(url).pathname.toLowerCase();
  if (path.endsWith('.m3u8')) return 'hls';
  // QuickTime .mov is the same progressive ISO-BMFF family; playability is decided on the device (HW-F1), not here.
  if (path.endsWith('.mp4') || path.endsWith('.m4v') || path.endsWith('.mov')) return 'mp4';
  return null;
}

export function filterStream(stream: unknown, policy: FilterPolicy): FilterResult {
  if (!plain(stream)) return { accept: false, reason: 'NOT_AN_OBJECT' };
  for (const f of FORBIDDEN_FIELDS) if (f in stream && stream[f] !== undefined && stream[f] !== null) return { accept: false, reason: `FORBIDDEN_${f.toUpperCase()}` };
  const hints = plain(stream.behaviorHints) ? stream.behaviorHints : {};
  if (hints.proxyHeaders !== undefined) return { accept: false, reason: 'PROXY_HEADERS' };
  if (hints.notWebReady === true) return { accept: false, reason: 'NOT_WEB_READY' };
  const name = text(stream.name, 80) || text(stream.title, 80) || policy.addonId;
  if (typeof stream.externalUrl === 'string') {
    let u: URL | null = null;
    try { u = new URL(stream.externalUrl); } catch { /* Rejected below. */ }
    if (!u || u.protocol !== 'https:' || u.username || u.password) return { accept: false, reason: 'EXTERNAL_URL_INVALID' };
    return { handoff: { workKey: policy.workKey, appName: name, appId: null, url: u.href, offerType: 'unknown', sourceRef: `addon:${policy.addonId}` } };
  }
  if (typeof stream.url !== 'string' || stream.url.length > 2048) return { accept: false, reason: 'NO_URL' };
  const denied = mediaUrlAllowed(stream.url, policy);
  if (denied) return { accept: false, reason: denied };
  // An address without a media extension (many HLS services) is accepted only as a probe: the media check must then
  // find an HLS playlist type and a valid playlist whose every child passes the origin rules (W6). Others stay refused.
  const known = detectFormat(stream.url), probe = !known && probeable(stream.url);
  const format = known ?? (probe ? 'hls' : null);
  if (!format) return { accept: false, reason: 'FORMAT_UNKNOWN' };
  const subtitles: SubtitleRef[] = [];
  if (Array.isArray(stream.subtitles)) for (const s of stream.subtitles.slice(0, 16)) {
    if (!plain(s) || typeof s.url !== 'string') continue;
    let su: URL;
    try { su = new URL(s.url); } catch { continue; }
    if (su.protocol !== 'https:' || !policy.approvedSubtitleOrigins.has(su.origin)) continue;
    const lang = typeof s.lang === 'string' && LANG.test(s.lang) ? s.lang : null;
    const fmt = su.pathname.toLowerCase().endsWith('.srt') ? 'srt' : su.pathname.toLowerCase().endsWith('.ttml') ? 'ttml' : 'webvtt';
    if (lang) subtitles.push({ language: lang, format: fmt, url: su.href, default: false });
  }
  const whitelist = Array.isArray(hints.countryWhitelist) && hints.countryWhitelist.every(c => typeof c === 'string' && /^[a-z]{3}$/.test(c)) ? hints.countryWhitelist as string[] : null;
  const group = typeof hints.bingeGroup === 'string' ? text(hints.bingeGroup, 80) : null;
  const quality = /\b(2160p|4k|1080p|720p|576p|480p|360p)\b/i.exec(`${String(stream.name ?? '')} ${String(stream.description ?? stream.title ?? '')}`)?.[1]?.toLowerCase() ?? null;
  return {
    accept: true,
    candidate: {
      stableSourceId: `addon:${policy.addonId}:${stableHash(`${policy.workKey}|${stream.url}`)}`,
      workKey: policy.workKey, providerId: `addon:${policy.addonId}`, lane: policy.lane, name, url: stream.url, format, kind: policy.kind,
      qualityLabel: quality, groupLabel: group, audioLanguages: [], subtitles, refresh: 'static', credentialRef: null, ...(probe ? { formatProbe: true } : {}),
      countryWhitelist: whitelist, catalogSourceId: null,
    },
  };
}
/** Short, deterministic, non-cryptographic id fragment (stability only, not security). */
export function stableHash(value: string): string {
  let h1 = 0x811c9dc5, h2 = 0x01000193;
  for (let i = 0; i < value.length; i++) { const c = value.charCodeAt(i); h1 = Math.imul(h1 ^ c, 16777619) >>> 0; h2 = Math.imul(h2 + c, 2246822519) >>> 0; }
  return (h1.toString(16).padStart(8, '0') + h2.toString(16).padStart(8, '0'));
}
