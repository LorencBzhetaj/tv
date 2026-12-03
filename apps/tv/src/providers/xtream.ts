// Xtream-style user sources (M5, Lane B; S1 H10 on the UE50M70HAUXXH: path, query and userinfo
// credential forms all play; raw TS plays; bad credentials fail cleanly). LORI builds only the
// documented path form, from a credential handle resolved at open time (AC-LANE-2). Credentials never
// enter logs, errors, IndexedDB records or the catalog; `redact` is the only way to display a URL.
export interface XtreamServer { origin: string }
export interface XtreamCredential { username: string; password: string }
export type XtreamKind = 'live' | 'movie' | 'series';

const SAFE = /^[A-Za-z0-9._~-]{1,128}$/;
const PRIVATE = /^(10\.|127\.|192\.168\.|172\.(1[6-9]|2\d|3[01])\.)/;

/** Server origin check: https anywhere, http only on a private LAN host the user approved. */
export function xtreamServer(raw: string, allowPrivateHttp: boolean): XtreamServer | { error: string } {
  let u: URL; try { u = new URL(raw); } catch { return { error: 'URL_INVALID' }; }
  if (u.username || u.password) return { error: 'CREDENTIALS_IN_URL' };
  if (u.pathname !== '/' && u.pathname !== '') return { error: 'PATH_NOT_ALLOWED' };
  if (u.search || u.hash) return { error: 'QUERY_NOT_ALLOWED' };
  if (u.protocol === 'https:') return { origin: u.origin };
  if (u.protocol === 'http:' && allowPrivateHttp && PRIVATE.test(u.hostname)) return { origin: u.origin };
  return { error: 'HTTPS_REQUIRED' };
}

/** Path form `/{kind}/{user}/{pass}/{id}.{ext}`. Built at open time only; never stored. */
export function xtreamStreamUrl(server: XtreamServer, cred: XtreamCredential, kind: XtreamKind, streamId: string, ext: 'ts' | 'm3u8' | 'mp4' | 'mkv'): string | { error: string } {
  if (!SAFE.test(cred.username) || !SAFE.test(cred.password)) return { error: 'CREDENTIAL_CHARSET' };
  if (!/^\d{1,12}$/.test(streamId)) return { error: 'STREAM_ID' };
  return `${server.origin}/${kind}/${encodeURIComponent(cred.username)}/${encodeURIComponent(cred.password)}/${streamId}.${ext}`;
}

/** Display/log form: credentials replaced in path, query and userinfo. */
export function redact(url: string): string {
  try {
    const u = new URL(url); u.username = ''; u.password = '';
    for (const k of [...u.searchParams.keys()]) if (/user|pass|token|key|auth/i.test(k)) u.searchParams.set(k, '***');
    u.pathname = u.pathname.replace(/^\/(live|movie|series)\/[^/]+\/[^/]+\//, '/$1/***/***/');
    return u.toString();
  } catch { return '[invalid url]'; }
}
