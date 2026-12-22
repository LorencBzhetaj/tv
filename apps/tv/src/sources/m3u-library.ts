// The owner's M3U playlist as a Lane B library (package 3, W3): channels only. The playlist address is a secret
// (it often carries the account in its query); it is read from the credential store, fetched once per load
// through the injected transport (no cookies, no redirects) and never logged. Entries are parsed by the tolerant,
// bounded user parser; stream URLs stay in memory.
import { parseUserM3u } from '../live/user-m3u';
import { LibraryFailure, USER_LIBRARY_LIMITS as L, type LibraryChannel, type LibraryHttp, type UserLibrary } from './user-library';

export function createM3uLibrary(o: { sourceId: string; playlistUrl: string; allowPrivateHttp: boolean; http: LibraryHttp }): UserLibrary {
  const urls = new Map<string, string>();
  let generation = 0;
  return {
    async load(signal) {
      const epoch = ++generation;
      urls.clear();
      let r: { status: number; text: string };
      try { r = await o.http(o.playlistUrl, signal ? { signal } : {}); } catch (e) { throw e instanceof LibraryFailure ? e : new LibraryFailure('NETWORK'); }
      if (signal?.aborted || generation !== epoch) throw new LibraryFailure('NETWORK');
      if (r.status === 429) throw new LibraryFailure('RATE_LIMITED');
      if (r.status === 401 || r.status === 403) throw new LibraryFailure('UNAUTHORIZED');
      if (r.status < 200 || r.status > 299) throw new LibraryFailure('HTTP_STATUS');
      if (r.text.length > L.responseBytes) throw new LibraryFailure('TOO_LARGE');
      const parsed = parseUserM3u(r.text, { allowPrivateHttp: o.allowPrivateHttp });
      if (!parsed.ok) throw new LibraryFailure(parsed.reason === 'TOO_LARGE' ? 'TOO_LARGE' : 'INVALID_RESPONSE');
      const channels: LibraryChannel[] = parsed.channels.slice(0, L.channels).map((c, i) => {
        const id = String(i + 1); urls.set(id, c.url);
        return { id, name: c.name, group: c.group, tvgId: c.tvgId, logo: c.logo };
      });
      return { part: { id: o.sourceId, entries: [], candidates: new Map(), report: parsed.skipped.length ? [`${parsed.skipped.length} playlist entries skipped`] : [] }, channels };
    },
    async episodes() { return []; },
    candidates() { return []; },
    channelUrl: id => urls.get(id) ?? null,
  };
}
