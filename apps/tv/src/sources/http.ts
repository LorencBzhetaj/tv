// Transport for the owner's sources (W3/W5/W6): no cookies, no redirects (a redirect could carry an account to
// another server), bounded size, and a time limit. It never logs a URL: library URLs may carry credentials.
import { LibraryFailure, USER_LIBRARY_LIMITS, type LibraryHttp } from './user-library';

export const SOURCE_HTTP_TIMEOUT_MS = 20000;
export function browserLibraryHttp(fetchImpl: typeof fetch, o: { timeoutMs?: number; maxBytes?: number } = {}): LibraryHttp {
  const max = o.maxBytes ?? USER_LIBRARY_LIMITS.responseBytes;
  return async (url, init = {}) => {
    const ctl = new AbortController(), timer = setTimeout(() => ctl.abort(), o.timeoutMs ?? SOURCE_HTTP_TIMEOUT_MS);
    const outer = init.signal; if (outer) { if (outer.aborted) ctl.abort(); else outer.addEventListener('abort', () => ctl.abort(), { once: true }); }
    try {
      const r = await fetchImpl(url, { method: init.method ?? 'GET', ...(init.headers ? { headers: init.headers } : {}), ...(init.body !== undefined ? { body: init.body } : {}), credentials: 'omit', redirect: 'error', cache: 'no-store', signal: ctl.signal });
      const declared = Number(r.headers.get('content-length') ?? '0');
      if (declared > max) throw new LibraryFailure('TOO_LARGE');
      const text = await r.text();
      if (text.length > max) throw new LibraryFailure('TOO_LARGE');
      return { status: r.status, text };
    } finally { clearTimeout(timer); }
  };
}
