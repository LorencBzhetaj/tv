// Media preflight for the controlled network gate (DEC-24 prerequisite). AVPlay ignores CSP and
// <access>, follows HTTP redirects itself and fetches HLS children (variant playlists, segments, keys,
// init maps) on its own, so the in-app origin check on the entry URL is not enough. Before a remote URL
// reaches the player this module:
//   1. refuses it while the build's network gate is closed (no request is made);
//   2. checks the entry URL (origin approval, no userinfo, not revoked);
//   3. fetches it and checks the FINAL URL after redirects with the same rules;
//   4. for a single file, requires a 206 answer (seeking works), refuses a web page, and refuses a redirect to a
//      different file on the same server ("not available" placeholder videos look like a successful answer);
//   5. for HLS, parses the playlist (bounded) and checks every child URI, one level into variant
//      playlists, and returns the final URL so the player does not re-follow the redirect.
// Residual risk (recorded, not hidden): AVPlay re-reads live media playlists later; a server can change
// them after preflight. Approve only origins whose rights holder controls the whole delivery chain.
// URLs are never logged or returned in errors: they may carry Lane B credentials.

export type PreflightReason =
  | 'NETWORK_GATE_CLOSED' | 'ORIGIN' | 'REVOKED' | 'REDIRECT_ORIGIN' | 'HTTP_STATUS' | 'NETWORK' | 'TIMEOUT'
  | 'REDIRECT_FILE' | 'NO_RANGES' | 'NOT_MEDIA'
  | 'PLAYLIST_TOO_LARGE' | 'PLAYLIST_INVALID' | 'CHILD_ORIGIN' | 'CHILD_LIMIT' | 'NOT_HLS';
export type PreflightResult = { ok: true; url: string; kind: 'hls' | 'file'; checkedUris: number } | { ok: false; reason: PreflightReason };

export interface PreflightResponse { ok: boolean; status: number; url: string; headers: { get(name: string): string | null }; text(): Promise<string> }
export type PreflightFetch = (url: string, init: { signal: AbortSignal; headers: Record<string, string>; credentials: 'omit'; redirect: 'follow'; cache: 'no-store' }) => Promise<PreflightResponse>;

export interface PreflightOptions {
  fetch: PreflightFetch;
  /** The build's network gate; false means no request is ever made. */
  gateOpen: () => boolean;
  /** Origin approval for one absolute URL (e.g. mediaOriginApproved or the Lane B source gate). */
  allowed: (url: string) => boolean;
  /** Canonical-URL revocation (Lane A revocations and the DEC-32 kill switch). */
  revoked: (url: string) => boolean;
  timeoutMs?: number;
  maxPlaylistChars?: number;
  maxUris?: number;
  maxVariants?: number;
}

/** Pause before the single retry of a dropped connection. */
export const PREFLIGHT_RETRY_MS = 300;
/** `requireHls`: see check(). `retryDropped`: one retry per check when a connection is dropped (NETWORK), never after a
 *  timeout, an HTTP answer or a refused origin, and never once `cancelled` says Back was pressed. */
export interface PreflightCheckOptions { requireHls?: boolean; retryDropped?: boolean; cancelled?: () => boolean;
  /** Ends every request of this check at once (Back, a newer Play). */
  signal?: AbortSignal;
  /** Time the whole check may take: redirects, playlist and variants together. */
  limitMs?: number;
  /** A playlist made by the owner's library server: it names each segment with a long address (LONG_PLAYLIST_CHARS). */
  longPlaylist?: boolean }

/** Still bounded, and the segment count limit is unchanged: a three-hour film from Jellyfin needs about 1.5 million. */
export const LONG_PLAYLIST_CHARS = 4 * 1024 * 1024;
const URI_ATTR = /URI="([^"]*)"/g;
const isHlsType = (t: string | null) => !!t && /mpegurl/i.test(t);
const looksHls = (url: string) => { try { return /\.m3u8$/i.test(new URL(url).pathname); } catch { return false; } };

/** Child URIs of one playlist: segment / variant lines and URI="…" attributes (EXT-X-KEY, -MAP, -MEDIA, -I-FRAME…). */
export function playlistUris(text: string, base: string): { uris: string[]; variants: string[] } | null {
  const lines = text.replace(/^﻿/, '').split(/\r?\n/);
  if (lines[0]?.trim() !== '#EXTM3U') return null;
  const uris: string[] = [], variants: string[] = [];
  let nextIsVariant = false;
  const resolve = (ref: string) => { try { return new URL(ref, base).href; } catch { return null; } };
  for (const raw of lines.slice(1)) {
    const line = raw.trim();
    if (!line) continue;
    if (line.startsWith('#')) {
      for (const m of line.matchAll(URI_ATTR)) { const u = resolve(m[1] ?? ''); if (!u) return null; uris.push(u); if (/^#EXT-X-(MEDIA|I-FRAME-STREAM-INF):/.test(line)) variants.push(u); }
      if (line.startsWith('#EXT-X-STREAM-INF')) nextIsVariant = true;
      continue;
    }
    const u = resolve(line); if (!u) return null;
    uris.push(u); if (nextIsVariant) variants.push(u); nextIsVariant = false;
  }
  return { uris, variants };
}

/** Variant playlists checked at the same time: a server answering slowly costs one wait per group, not one per variant. */
const VARIANTS_AT_ONCE = 4;
const monotonic = () => (typeof performance === 'undefined' ? Date.now() : performance.now());
const fileName = (url: string) => { try { return decodeURIComponent(new URL(url).pathname.split('/').pop() ?? ''); } catch { return null; } };

export function createMediaPreflight(o: PreflightOptions) {
  const timeoutMs = o.timeoutMs ?? 8000, maxChars = o.maxPlaylistChars ?? 512 * 1024, maxUris = o.maxUris ?? 5000, maxVariants = o.maxVariants ?? 8;
  const urlOk = (u: string): PreflightReason | null => (!o.allowed(u) ? 'ORIGIN' : o.revoked(u) ? 'REVOKED' : null);

  /**
   * mode 'hls': the URL is a playlist (.m3u8). 'probe': it MUST turn out to be a playlist (package 3, W6: an authorized
   * HLS address without the .m3u8 extension); anything else is refused without reading its body. 'file': a single file
   * is asked for one byte; a server that answers with a playlist type is asked again for the whole playlist.
   */
  async function get(url: string, mode: 'hls' | 'probe' | 'file', limitMs: number, signal?: AbortSignal, most = maxChars): Promise<{ res: PreflightResponse; body: string | null } | PreflightReason> {
    if (signal?.aborted || limitMs <= 0) return 'TIMEOUT';
    const ctl = new AbortController(), stop = () => ctl.abort(), timer = setTimeout(stop, Math.min(timeoutMs, limitMs));
    signal?.addEventListener('abort', stop, { once: true });
    try {
      let res = await o.fetch(url, { signal: ctl.signal, headers: mode === 'file' ? { Range: 'bytes=0-0' } : {}, credentials: 'omit', redirect: 'follow', cache: 'no-store' });
      if (!res.ok) return 'HTTP_STATUS';
      const typed = isHlsType(res.headers.get('content-type'));
      if (mode === 'probe' && !typed) { ctl.abort(); return 'NOT_HLS'; }
      if (mode === 'file' && typed && res.status === 206) {
        // The one-byte range was honoured on a playlist: fetch the whole (bounded) playlist from the same entry.
        res = await o.fetch(url, { signal: ctl.signal, headers: {}, credentials: 'omit', redirect: 'follow', cache: 'no-store' });
        if (!res.ok) return 'HTTP_STATUS';
        if (!isHlsType(res.headers.get('content-type'))) return 'PLAYLIST_INVALID';
      }
      const isHls = mode !== 'file' || typed;
      if (!isHls) { if (res.status !== 206) ctl.abort(); return { res, body: null }; } // A whole file was sent: only its headers were wanted.
      const len = Number(res.headers.get('content-length') ?? '0');
      if (len > most) return 'PLAYLIST_TOO_LARGE';
      const body = await res.text();
      return body.length > most ? 'PLAYLIST_TOO_LARGE' : { res, body };
    } catch { return ctl.signal.aborted ? 'TIMEOUT' : 'NETWORK'; } finally { clearTimeout(timer); signal?.removeEventListener('abort', stop); }
  }

  return {
    /** `requireHls`: the address has no media extension and is accepted only as a valid, fully checked playlist. */
    async check(entry: string, opts: PreflightCheckOptions = {}): Promise<PreflightResult> {
      if (!o.gateOpen()) return { ok: false, reason: 'NETWORK_GATE_CLOSED' };
      // video.blender.org drops about 1 connection in 15 (package 2; TV acceptance 2026-12-12, Tears of Steel at 720p).
      // One retry in the whole check, playlists and variants included, so an outage cannot turn into a request loop.
      let retries = opts.retryDropped ? 1 : 0;
      const most = opts.longPlaylist ? Math.max(maxChars, LONG_PLAYLIST_CHARS) : maxChars;
      const until = monotonic() + (opts.limitMs ?? Infinity), left = () => until - monotonic();
      const request = async (url: string, mode: 'hls' | 'probe' | 'file') => {
        const got = await get(url, mode, left(), opts.signal, most);
        if (got !== 'NETWORK' || retries === 0 || opts.cancelled?.() || left() <= PREFLIGHT_RETRY_MS) return got;
        retries--;
        await new Promise<void>(r => setTimeout(r, PREFLIGHT_RETRY_MS));
        return opts.cancelled?.() ? got : get(url, mode, left(), opts.signal, most);
      };
      const pre = urlOk(entry); if (pre) return { ok: false, reason: pre };
      const first = await request(entry, looksHls(entry) ? 'hls' : opts.requireHls ? 'probe' : 'file');
      if (typeof first === 'string') return { ok: false, reason: first };
      const final = first.res.url || entry;
      const post = urlOk(final); if (post) return { ok: false, reason: post === 'ORIGIN' ? 'REDIRECT_ORIGIN' : post };
      if (first.body === null) {
        if (fileName(final) !== fileName(entry)) return { ok: false, reason: 'REDIRECT_FILE' };
        if (/^\s*(text\/|application\/(json|xhtml))/i.test(first.res.headers.get('content-type') ?? '')) return { ok: false, reason: 'NOT_MEDIA' };
        // A raw TS channel is an endless stream: it cannot answer ranges and is never seeked.
        if (first.res.status !== 206 && !/\.ts$/i.test(fileName(final) ?? '')) return { ok: false, reason: 'NO_RANGES' };
        return { ok: true, url: final, kind: 'file', checkedUris: 1 };
      }
      let checked = 1;
      const checkList = (list: string[]): PreflightReason | null => {
        for (const u of list) { checked++; if (checked > maxUris) return 'CHILD_LIMIT'; const r = urlOk(u); if (r) return r === 'ORIGIN' ? 'CHILD_ORIGIN' : r; }
        return null;
      };
      const top = playlistUris(first.body, final); if (!top) return { ok: false, reason: 'PLAYLIST_INVALID' };
      const bad = checkList(top.uris); if (bad) return { ok: false, reason: bad };
      if (top.variants.length > maxVariants) return { ok: false, reason: 'CHILD_LIMIT' };
      const answers = new Map<string, Awaited<ReturnType<typeof request>>>();
      for (let i = 0; i < top.variants.length; i++) {
        const v = top.variants[i]!;
        if (!answers.has(v)) { const group = [...new Set(top.variants.slice(i, i + VARIANTS_AT_ONCE))]; (await Promise.all(group.map(u => request(u, 'hls')))).forEach((a, n) => answers.set(group[n]!, a)); }
        const got = answers.get(v)!;
        if (typeof got === 'string') return { ok: false, reason: got };
        const vFinal = got.res.url || v;
        const vr = urlOk(vFinal); if (vr) return { ok: false, reason: vr === 'ORIGIN' ? 'REDIRECT_ORIGIN' : vr };
        const child = got.body === null ? null : playlistUris(got.body, vFinal); if (!child) return { ok: false, reason: 'PLAYLIST_INVALID' };
        const cb = checkList(child.uris); if (cb) return { ok: false, reason: cb };
      }
      return { ok: true, url: final, kind: 'hls', checkedUris: checked };
    },
  };
}
export type MediaPreflight = ReturnType<typeof createMediaPreflight>;

/**
 * Wraps a session controller so every remote URL passes the preflight before AVPlay opens it; the
 * player then opens the checked final URL. Without a preflight (network gate closed in this build)
 * remote URLs are refused. Packaged relative paths and local file URIs pass through unchanged.
 * The check is asynchronous, so a Back (`epoch` changes) or a newer start during it cancels the open: without
 * this the film started behind the closed player (TV run 2026-12-10, Back 100 ms after Play).
 */
export function withPreflight<C extends { start(r: { url: string }): Promise<unknown> }>(controller: C, preflight: MediaPreflight | null, epoch: () => number = () => 0): C {
  let starts = 0;
  const remote = (url: string) => { try { const p = new URL(url).protocol; return p !== 'file:' && p !== 'blob:' && p !== 'data:'; } catch { return false; } };
  const start = async (request: Parameters<C['start']>[0]) => {
    const mine = ++starts, at = epoch();
    if (!remote(request.url)) return controller.start(request);
    const { expectHls, longPlaylist, limitMs, signal } = request as { expectHls?: boolean; longPlaylist?: boolean; limitMs?: number; signal?: AbortSignal }, began = monotonic();
    const r = preflight ? await preflight.check(request.url, { requireHls: expectHls === true, longPlaylist: longPlaylist === true, retryDropped: true, cancelled: () => mine !== starts || at !== epoch(), ...(signal ? { signal } : {}), ...(limitMs === undefined ? {} : { limitMs }) }) : { ok: false as const, reason: 'NETWORK_GATE_CLOSED' as const };
    if (mine !== starts || at !== epoch()) return { ok: false, failure: 'CANCELLED', code: 'released-during-preflight' };
    if (!r.ok) return { ok: false, failure: 'OPEN_FAILED', code: `preflight:${r.reason}` };
    return controller.start({ ...request, url: r.url, ...(limitMs === undefined ? {} : { limitMs: Math.max(0, limitMs - (monotonic() - began)) }) });
  };
  return { ...controller, start } as C;
}

/**
 * Live watchdog: while a remote live stream plays, the entry playlist (and one level of children) is
 * re-checked on an interval. Any violation (a child moved to an unapproved origin, a revocation, a
 * redirect change) stops playback through `onViolation`. This DETECTS and STOPS; it cannot prevent
 * AVPlay from fetching an off-policy resource that appeared between two checks (bounded by intervalMs).
 * Network and timeout failures are not violations (stream health handles them).
 */
export function createLiveWatchdog(o: { preflight: MediaPreflight; intervalMs?: number; onViolation: (reason: PreflightReason) => void;
  setTimer?: (fn: () => void, ms: number) => unknown; clearTimer?: (h: unknown) => void }) {
  const every = o.intervalMs ?? 15000, set = o.setTimer ?? ((fn, ms) => setTimeout(fn, ms)), clear = o.clearTimer ?? (h => clearTimeout(h as ReturnType<typeof setTimeout>));
  const transient = new Set<PreflightReason>(['NETWORK', 'TIMEOUT', 'HTTP_STATUS']);
  let timer: unknown = null, url: string | null = null, gen = 0;
  const tick = async (mine: number) => {
    if (mine !== gen || !url) return;
    const r = await o.preflight.check(url);
    if (mine !== gen) return;
    if (!r.ok && !transient.has(r.reason)) { stop(); o.onViolation(r.reason); return; }
    timer = set(() => { void tick(mine); }, every);
  };
  function stop() { gen++; url = null; if (timer !== null) clear(timer); timer = null; }
  return {
    start(entryUrl: string) { stop(); url = entryUrl; const mine = gen; timer = set(() => { void tick(mine); }, every); },
    stop,
    active: () => url !== null,
  };
}
