// Add-on transport on the TV (W6): no cookies, no redirects, size and time bounded (AC-ADD-7). URLs are never logged.
import type { AddonTransport } from './stremio-client';

export function fetchAddonTransport(fetchImpl: typeof fetch, signal?: AbortSignal): AddonTransport {
  return {
    async get(url, limits) {
      const ctl = new AbortController(), timer = setTimeout(() => ctl.abort(), limits.timeoutMs);
      const abort = () => ctl.abort();
      const signals = [signal, limits.signal].filter((x): x is AbortSignal => !!x);
      for (const x of signals) if (x.aborted) abort(); else x.addEventListener('abort', abort, { once: true });
      try {
        const r = await fetchImpl(url, { credentials: 'omit', redirect: 'error', cache: 'no-store', signal: ctl.signal });
        if (r.status === 429) throw new Error('ADDON_RATE_LIMITED');
        if (!r.ok) throw new Error('ADDON_HTTP');
        if (Number(r.headers.get('content-length') ?? '0') > limits.maxBytes) throw new Error('ADDON_TOO_LARGE');
        if (r.body) {
          const reader = r.body.getReader(), buffer = new Uint8Array(limits.maxBytes);
          let used = 0;
          for (;;) {
            const chunk = await reader.read();
            if (chunk.done) return buffer.slice(0, used);
            if (used + chunk.value.byteLength > buffer.length) throw new Error('ADDON_TOO_LARGE');
            buffer.set(chunk.value, used);
            used += chunk.value.byteLength;
          }
        }
        const bytes = new Uint8Array(await r.arrayBuffer());
        if (bytes.length > limits.maxBytes) throw new Error('ADDON_TOO_LARGE');
        return bytes;
      } finally { clearTimeout(timer); for (const x of signals) x.removeEventListener('abort', abort); abort(); }
    },
  };
}
