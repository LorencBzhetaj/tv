// Fetch-based CatalogTransport for the dynamic catalog (DEC-24 prerequisite). NOT WIRED: no entry point
// imports it until DEC-24 is accepted and a catalog host (DEC-19) is approved. Like media-preflight, the
// fetch function and the build's network gate are injected; while the gate is closed no request is made.
// Rules: one pinned origin, GET only, paths from the client's own fixed shapes, no credentials, no
// redirects, no referrer, timeout, JSON content type for 200, bounded body. Errors are codes and never
// contain the URL.
import type { CatalogTransport } from './catalog-client';

export type CatalogTransportError = 'NETWORK_GATE_CLOSED' | 'PATH' | 'NETWORK' | 'TIMEOUT' | 'REDIRECT' | 'CONTENT_TYPE' | 'TOO_LARGE';
export interface CatalogFetchResponse { status: number; url: string; headers: { get(name: string): string | null }; text(): Promise<string> }
export type CatalogFetch = (url: string, init: { method: 'GET'; signal: AbortSignal; credentials: 'omit'; redirect: 'error'; referrerPolicy: 'no-referrer'; cache: 'no-cache'; headers: Record<string, string> }) => Promise<CatalogFetchResponse>;
export interface CatalogTransportOptions {
  /** The single catalog origin (must equal the client's origin and the CSP entry). */
  origin: string;
  fetch: CatalogFetch;
  /** The build's network gate; false means no request is ever made. */
  gateOpen: () => boolean;
  timeoutMs?: number;
  maxBytes?: number;
  setTimer?: (fn: () => void, ms: number) => unknown;
  clearTimer?: (handle: unknown) => void;
}

const ORIGIN = /^(https:\/\/[a-z0-9.-]{1,253}(:[0-9]{1,5})?|http:\/\/(127\.0\.0\.1|localhost)(:[0-9]{1,5})?)$/;
/** Only the client's own path shapes: /v1/<segments>[?query], no dot segments, no backslashes, no fragments. */
const PATH = /^\/v1\/[A-Za-z0-9_:%-]+(\/[A-Za-z0-9_:%.-]+){0,4}(\?[A-Za-z0-9_=&%.~+!*'()-]{1,400})?$/;

export class CatalogTransportFailure extends Error { constructor(readonly code: CatalogTransportError) { super(code); } }

export function createCatalogTransport(o: CatalogTransportOptions): CatalogTransport {
  if (!ORIGIN.test(o.origin)) throw new Error('CATALOG_ORIGIN_INVALID');
  const timeoutMs = Math.max(1000, Math.min(o.timeoutMs ?? 10_000, 30_000)), maxBytes = Math.max(1024, Math.min(o.maxBytes ?? 512 * 1024, 2 * 1024 * 1024));
  const setTimer = o.setTimer ?? ((fn: () => void, ms: number) => setTimeout(fn, ms));
  const clearTimer = o.clearTimer ?? ((h: unknown) => clearTimeout(h as ReturnType<typeof setTimeout>));
  return {
    async get(path: string, signal?: AbortSignal) {
      if (!o.gateOpen()) throw new CatalogTransportFailure('NETWORK_GATE_CLOSED');
      if (typeof path !== 'string' || !PATH.test(path) || path.includes('..')) throw new CatalogTransportFailure('PATH');
      const url = o.origin + path;
      const parsed = new URL(url);
      if (parsed.origin !== o.origin) throw new CatalogTransportFailure('PATH');
      const ctl = new AbortController();
      if (signal?.aborted) throw new CatalogTransportFailure('NETWORK');
      const cancel = () => ctl.abort();
      signal?.addEventListener('abort', cancel, { once: true });
      let timedOut = false;
      const timer = setTimer(() => { timedOut = true; ctl.abort(); }, timeoutMs);
      try {
        let res: CatalogFetchResponse;
        try { res = await o.fetch(url, { method: 'GET', signal: ctl.signal, credentials: 'omit', redirect: 'error', referrerPolicy: 'no-referrer', cache: 'no-cache', headers: { Accept: 'application/json' } }); }
        catch { throw new CatalogTransportFailure(timedOut ? 'TIMEOUT' : 'NETWORK'); }
        // redirect:'error' already refuses redirects; a final URL elsewhere is refused anyway.
        // Compared in normalized form (the URL parser percent-encodes e.g. ' in the query).
        if (res.url && res.url !== url && res.url !== parsed.href) throw new CatalogTransportFailure('REDIRECT');
        const declared = Number(res.headers.get('content-length'));
        if (Number.isFinite(declared) && declared > maxBytes) throw new CatalogTransportFailure('TOO_LARGE');
        if (res.status === 200 && !/^application\/json\s*(;|$)/i.test(res.headers.get('content-type') ?? '')) throw new CatalogTransportFailure('CONTENT_TYPE');
        let body: string;
        try { body = await res.text(); } catch { throw new CatalogTransportFailure(timedOut ? 'TIMEOUT' : 'NETWORK'); }
        if (ctl.signal.aborted) throw new CatalogTransportFailure(timedOut ? 'TIMEOUT' : 'NETWORK');
        if (body.length > maxBytes) throw new CatalogTransportFailure('TOO_LARGE');
        return { status: res.status, body };
      } finally { signal?.removeEventListener('abort', cancel); clearTimer(timer); }
    },
  };
}
