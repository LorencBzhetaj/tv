// Shaka feasibility (DEC-24 option 1): the PREVENTIVE request boundary. With MSE playback the app fetches
// every playlist, segment, init map and key itself, so each request passes this check BEFORE any byte
// leaves the TV (unlike AVPlay, which ignores CSP and WARP). Pure TypeScript, no Shaka dependency, so it
// is host-tested; the lab page registers it as Shaka's only networking path for the schemes it uses.
//
// Rules:
// - only listed schemes and exact origins (no subdomain wildcards, default ports only);
// - no userinfo, no fragments, bounded URL length;
// - redirects are refused (the final URL must be the checked URL);
// - credentials are never sent; responses are size-capped per request type.

export type RequestKind = 'manifest' | 'segment' | 'license' | 'key' | 'timing' | 'other';
export interface GuardPolicy {
  /** Exact origins such as `https://media.example`. Package files use the scheme rule below instead. */
  origins: readonly string[];
  /** Schemes allowed without an origin check (lab: `file`, `lori-lab`). Never `http`/`https`. */
  localSchemes?: readonly string[];
  /** Response caps in bytes. */
  maxBytes?: Partial<Record<RequestKind, number>>;
}
export type GuardDecision = { ok: true; url: string } | { ok: false; reason: 'URL_INVALID' | 'SCHEME' | 'ORIGIN' | 'USERINFO' | 'FRAGMENT' | 'TOO_LONG' | 'KIND' };
export const GUARD_DEFAULTS = Object.freeze({ maxUrl: 4096, maxBytes: { manifest: 2 * 1024 * 1024, segment: 32 * 1024 * 1024, license: 64 * 1024, key: 1024, timing: 4096, other: 1024 * 1024 } as Record<RequestKind, number> });

export function createRequestGuard(p: GuardPolicy) {
  const origins = new Set<string>();
  for (const o of p.origins) {
    let u: URL; try { u = new URL(o); } catch { throw new Error('POLICY_ORIGIN'); }
    if (u.protocol !== 'https:' || u.origin !== o || u.username || u.password) throw new Error('POLICY_ORIGIN');
    origins.add(o);
  }
  const local = new Set((p.localSchemes ?? []).map(s => s.toLowerCase()));
  if (local.has('http') || local.has('https')) throw new Error('POLICY_SCHEME');
  const caps = { ...GUARD_DEFAULTS.maxBytes, ...(p.maxBytes ?? {}) };

  function check(raw: string, kind: RequestKind = 'other'): GuardDecision {
    if (!(kind in caps)) return { ok: false, reason: 'KIND' };
    if (typeof raw !== 'string' || raw.length > GUARD_DEFAULTS.maxUrl) return { ok: false, reason: 'TOO_LONG' };
    let u: URL; try { u = new URL(raw); } catch { return { ok: false, reason: 'URL_INVALID' }; }
    const scheme = u.protocol.slice(0, -1).toLowerCase();
    if (u.username || u.password) return { ok: false, reason: 'USERINFO' };
    if (u.hash) return { ok: false, reason: 'FRAGMENT' };
    if (local.has(scheme)) return { ok: true, url: u.href };
    if (scheme !== 'https') return { ok: false, reason: 'SCHEME' };
    if (!origins.has(u.origin)) return { ok: false, reason: 'ORIGIN' };
    return { ok: true, url: u.href };
  }

  /**
   * The only fetch path for guarded requests: checked URL, no credentials, no redirects, no referrer,
   * and a byte cap enforced while reading (a lying Content-Length cannot exceed it).
   */
  async function fetchChecked(fetchImpl: (url: string, init: RequestInit) => Promise<Response>, raw: string, kind: RequestKind, init: { headers?: Record<string, string>; signal?: AbortSignal; resolve?: (checkedUrl: string) => string } = {}): Promise<{ ok: true; data: ArrayBuffer; status: number; url: string; headers: Record<string, string> } | { ok: false; reason: string }> {
    const d = check(raw, kind);
    if (!d.ok) return d;
    // A local scheme may map to a package path (lab: lori-pkg://pkg/<path> → the page's own files).
    const target = init.resolve ? init.resolve(d.url) : d.url;
    let res: Response;
    try {
      res = await fetchImpl(target, { method: 'GET', credentials: 'omit', redirect: 'error', referrerPolicy: 'no-referrer', cache: 'no-store', mode: 'cors', ...(init.headers ? { headers: init.headers } : {}), ...(init.signal ? { signal: init.signal } : {}) });
    } catch { return { ok: false, reason: 'NETWORK' }; }
    // fetch() with redirect:'error' rejects on redirects; a response URL that differs is refused as well.
    if (res.url && res.url !== target && !local.has(new URL(d.url).protocol.slice(0, -1))) return { ok: false, reason: 'REDIRECT' };
    if (!(res.status >= 200 && res.status < 300) && res.status !== 0) return { ok: false, reason: `HTTP_${res.status}` };
    const cap = caps[kind];
    const declared = Number(res.headers.get('content-length') ?? '');
    if (Number.isFinite(declared) && declared > cap) return { ok: false, reason: 'TOO_LARGE' };
    const body = res.body;
    let data: ArrayBuffer;
    if (body && typeof body.getReader === 'function') {
      const reader = body.getReader(), parts: Uint8Array[] = [];
      let total = 0;
      for (;;) {
        const { done, value } = await reader.read();
        if (done) break;
        total += value.byteLength;
        if (total > cap) { await reader.cancel().catch(() => undefined); return { ok: false, reason: 'TOO_LARGE' }; }
        parts.push(value);
      }
      const out = new Uint8Array(total); let at = 0; for (const p2 of parts) { out.set(p2, at); at += p2.byteLength; }
      data = out.buffer;
    } else {
      data = await res.arrayBuffer();
      if (data.byteLength > cap) return { ok: false, reason: 'TOO_LARGE' };
    }
    const headers: Record<string, string> = {};
    res.headers.forEach((v, k) => { headers[k] = v; });
    return { ok: true, data, status: res.status, url: d.url, headers };
  }
  /** Removes an origin at runtime (DEC-24 row N9: a revoked origin is refused before any request). */
  const revoke = (origin: string): boolean => origins.delete(origin);
  return { check, fetchChecked, revoke, origins: () => [...origins] };
}
export type RequestGuard = ReturnType<typeof createRequestGuard>;

/**
 * Synthetic live HLS window over packaged segments (lab only: exercises Shaka's live path, playlist
 * refresh and sliding window with no network). Segment i plays at startMs + i * dur and loops over the
 * packaged set; the window holds `size` segments ending at the newest complete one.
 */
export function liveWindow(o: { segments: readonly string[]; init: string; durationS: number; size: number; startMs: number; nowMs: number }): string {
  if (!o.segments.length || o.durationS <= 0 || o.size < 3) throw new Error('LIVE_WINDOW');
  const newest = Math.max(0, Math.floor((o.nowMs - o.startMs) / (o.durationS * 1000)) - 1);
  const first = Math.max(0, newest - o.size + 1);
  const lines = ['#EXTM3U', '#EXT-X-VERSION:7', `#EXT-X-TARGETDURATION:${Math.ceil(o.durationS)}`, `#EXT-X-MEDIA-SEQUENCE:${first}`, `#EXT-X-DISCONTINUITY-SEQUENCE:${Math.floor(first / o.segments.length)}`, `#EXT-X-MAP:URI="${o.init}"`];
  for (let i = first; i <= newest; i++) {
    if (i > first && i % o.segments.length === 0) lines.push('#EXT-X-DISCONTINUITY');
    lines.push(`#EXTINF:${o.durationS.toFixed(3)},`, o.segments[i % o.segments.length]!);
  }
  return lines.join('\n') + '\n';
}
