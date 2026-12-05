// LORI Cast 07B stage 2 (LORI_CAST_SPEC "Compatible direct media URLs"): a phone sends one direct media
// URL; the TV checks it here, asks on screen, and plays it only if the URL ALSO passes the app's media
// origin gate (app/playback mediaOriginApproved). This check never widens what can play: an origin that
// is not already approved for this build is refused, so the field is not an open URL player.
// SSRF rules (spec v3.3/v3.5): https only, port 443, no credentials or fragment, no IP literals (which
// covers loopback, private, link-local and metadata addresses), no local/internal names, direct HLS or
// MP4 only, bounded length. The TV never fetches the URL itself; AVPlay does, after confirmation.
// Webpage URLs, DRM, expiring links and cookies are not supported and fail with a clear reason.
export type CastUrlRefusal = 'INVALID' | 'LENGTH' | 'SCHEME' | 'CREDENTIALS' | 'PORT' | 'IP_LITERAL' | 'LOCAL_NAME' | 'FORMAT';
export type CastUrlCheck = { ok: true; url: string; host: string; format: 'hls' | 'mp4' } | { ok: false; reason: CastUrlRefusal };
export const CAST_URL_MAX = 2048;

const UNSAFE = /[\u0000-\u0020\u007f-\u009f\u2028\u2029\u202a-\u202e\u2066-\u2069]/;
const LOCAL_SUFFIX = /(^|\.)(localhost|local|localdomain|internal|intranet|lan|home|corp|home\.arpa|in-addr\.arpa|ip6\.arpa)$/i;

export function checkCastUrl(raw: unknown): CastUrlCheck {
  if (typeof raw !== 'string' || !raw) return { ok: false, reason: 'INVALID' };
  if (raw.length > CAST_URL_MAX) return { ok: false, reason: 'LENGTH' };
  if (UNSAFE.test(raw)) return { ok: false, reason: 'INVALID' };
  let u: URL; try { u = new URL(raw); } catch { return { ok: false, reason: 'INVALID' }; }
  if (u.protocol !== 'https:') return { ok: false, reason: 'SCHEME' };
  if (u.username || u.password) return { ok: false, reason: 'CREDENTIALS' };
  if (u.hash) return { ok: false, reason: 'INVALID' };
  if (u.port && u.port !== '443') return { ok: false, reason: 'PORT' };
  const host = u.hostname.toLowerCase();
  // URL() normalises decimal/hex/octal IPv4 forms to dotted quads, so one test covers them all.
  if (host.startsWith('[') || /^\d{1,3}(\.\d{1,3}){3}$/.test(host)) return { ok: false, reason: 'IP_LITERAL' };
  if (!host.includes('.') || LOCAL_SUFFIX.test(host) || host.endsWith('.')) return { ok: false, reason: 'LOCAL_NAME' };
  const path = u.pathname.toLowerCase();
  const format = path.endsWith('.m3u8') ? 'hls' : path.endsWith('.mp4') ? 'mp4' : null;
  if (!format) return { ok: false, reason: 'FORMAT' };
  return { ok: true, url: u.href, host, format };
}
