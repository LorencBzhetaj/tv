// Add-on transport on the TV (W6): no cookies, no redirects, size and time bounded (AC-ADD-7). URLs are never logged.
import type { AddonTransport } from './stremio-client';

export function fetchAddonTransport(fetchImpl: typeof fetch): AddonTransport {
  return {
    async get(url, limits) {
      const ctl = new AbortController(), timer = setTimeout(() => ctl.abort(), limits.timeoutMs);
      try {
        const r = await fetchImpl(url, { credentials: 'omit', redirect: 'error', cache: 'no-store', signal: ctl.signal });
        if (!r.ok) throw new Error('ADDON_HTTP');
        if (Number(r.headers.get('content-length') ?? '0') > limits.maxBytes) throw new Error('ADDON_TOO_LARGE');
        const bytes = new Uint8Array(await r.arrayBuffer());
        if (bytes.length > limits.maxBytes) throw new Error('ADDON_TOO_LARGE');
        return bytes;
      } finally { clearTimeout(timer); }
    },
  };
}
