// The user's own Jellyfin server as a Lane B library. Sign-in is Quick Connect: the TV shows a code, the user
// approves it in Jellyfin, and only the access token is kept (credential store); no password is typed on the TV.
// Playback is direct play of the original file (`static=true`), so a file this TV cannot play is listed as
// unavailable rather than transcoded. API: Jellyfin source and "jf-dev-auth" notes, read 2026-12-10. Version 12
// drops `api_key` and the X-Emby headers, so requests use the Authorization header and media URLs use `ApiKey`.
import type { CatalogPart } from '../app/catalog-service';
import type { WorkKey } from '../identity/work-key';
import { USER_LIBRARY_LIMITS as L, LibraryFailure, entryOf, episodeKeyOf, formatOf, int, json, list, rec, text, tmdbId, userCandidate, workKeyOf, type LibraryHttp, type UserLibrary } from './user-library';

export interface JellyfinSession { token: string; userId: string }
export interface JellyfinClient { deviceId: string; version: string }
const ID = /^[0-9a-f]{32}$|^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i, TOKEN = /^[A-Za-z0-9]{16,128}$/;
const header = (c: JellyfinClient, token?: string) => ({ Authorization: `MediaBrowser ${token ? `Token="${token}", ` : ''}Client="LORI TV", Device="Samsung TV", DeviceId="${encodeURIComponent(c.deviceId)}", Version="${encodeURIComponent(c.version)}"` });

/** Quick Connect: `begin` gives the code to show; `poll` returns the session once the user approved it. */
export function jellyfinQuickConnect(o: { origin: string; client: JellyfinClient; http: LibraryHttp }) {
  return {
    async begin(signal?: AbortSignal): Promise<{ code: string; secret: string }> {
      const r = rec(await json(o.http, `${o.origin}/QuickConnect/Initiate`, { ...(signal ? { signal } : {}), method: 'POST', headers: header(o.client) }));
      const code = text(r.Code, 12), secret = text(r.Secret, 128);
      if (!/^\w{4,12}$/.test(code) || !/^[A-Za-z0-9]{16,128}$/.test(secret)) throw new LibraryFailure('INVALID_RESPONSE');
      return { code, secret };
    },
    async poll(secret: string, signal?: AbortSignal): Promise<JellyfinSession | null> {
      const state = rec(await json(o.http, `${o.origin}/QuickConnect/Connect?secret=${encodeURIComponent(secret)}`, { ...(signal ? { signal } : {}), headers: header(o.client) }));
      if (state.Authenticated !== true) return null;
      const r = rec(await json(o.http, `${o.origin}/Users/AuthenticateWithQuickConnect`, { ...(signal ? { signal } : {}), method: 'POST', headers: { ...header(o.client), 'Content-Type': 'application/json' }, body: JSON.stringify({ Secret: secret }) }));
      const token = text(r.AccessToken, 128), userId = text(rec(r.User).Id, 40);
      if (!TOKEN.test(token) || !ID.test(userId)) throw new LibraryFailure('INVALID_RESPONSE');
      return { token, userId };
    },
  };
}

interface File { itemId: string; sourceId: string; container: string; quality: string | null; subtitles: string[]; audio: string[] }
const quality = (h: number | null) => (h === null ? null : h > 1100 ? '2160p' : h > 800 ? '1080p' : h > 500 ? '720p' : '480p');

export function createJellyfinLibrary(o: { sourceId: string; name: string; credentialRef: string; origin: string; client: JellyfinClient; session: JellyfinSession; http: LibraryHttp; pageSize?: number }): UserLibrary & {
  subtitleLanguages(key: WorkKey): string[];
  signOut(forget: (ref: string) => Promise<void>, signal?: AbortSignal): Promise<void>;
} {
  const files = new Map<WorkKey, File[]>(), series = new Map<WorkKey, { id: string; tmdb: number | null }>();
  let closed = false, revision = 0;
  function invalidate() { closed = true; revision++; files.clear(); series.clear(); }
  const page = o.pageSize ?? 200, init = (signal?: AbortSignal) => ({ headers: header(o.client, o.session.token), ...(signal ? { signal } : {}) });
  const all = async (path: string, q: Record<string, string>, max: number, signal?: AbortSignal) => {
    const epoch = revision;
    const check = () => {
      if (closed) throw new LibraryFailure('UNAUTHORIZED');
      if (signal?.aborted || epoch !== revision) throw new LibraryFailure('NETWORK');
    };
    const out: unknown[] = []; let total = Infinity;
    while (out.length < Math.min(total, max)) {
      check();
      const r = rec(await json(o.http, `${o.origin}${path}?${new URLSearchParams({ userId: o.session.userId, ...q, startIndex: String(out.length), limit: String(page) })}`, init(signal)).catch(error => {
        if (error instanceof LibraryFailure && error.reason === 'UNAUTHORIZED') invalidate();
        throw error;
      }));
      check();
      const items = list(r.Items); total = int(r.TotalRecordCount, 0, 1e7) ?? items.length;
      if (!items.length) break; // A server that repeats an empty page must not loop.
      out.push(...items);
    }
    return { items: out.slice(0, max), total, check };
  };
  /** Only the original file, and only containers this TV is known to play. */
  const register = (key: WorkKey, itemId: string, sources: unknown) => {
    const found: File[] = list(sources).slice(0, 8).flatMap(x => {
      const m = rec(x), id = text(m.Id, 40), container = text(m.Container, 60), streams = list(m.MediaStreams).map(rec);
      if (!ID.test(id) || formatOf(container) !== 'mp4') return [];
      const video = streams.find(s => s.Type === 'Video');
      return [{ itemId, sourceId: id, container: 'mp4', quality: quality(int(video?.Height, 1, 10000)), subtitles: [...new Set(streams.filter(s => s.Type === 'Subtitle').map(s => text(s.Language, 8)).filter(Boolean))], audio: [...new Set(streams.filter(s => s.Type === 'Audio').map(s => text(s.Language, 8)).filter(Boolean))] }];
    });
    if (found.length) files.set(key, [...(files.get(key) ?? []), ...found]);
    return found.length > 0;
  };
  return {
    subtitleLanguages: key => [...new Set(files.get(key)?.flatMap(f => f.subtitles))],
    async signOut(forget, signal) {
      invalidate();
      await forget(o.credentialRef);
      const r = await o.http(o.origin + '/Sessions/Logout', { ...init(signal), method: 'POST' });
      if (r.status !== 401 && (r.status < 200 || r.status >= 300)) throw new LibraryFailure('HTTP_STATUS');
    },
    async load(signal) {
      revision++;
      files.clear(); series.clear();
      const { items, total, check } = await all('/Items', { includeItemTypes: 'Movie,Series', recursive: 'true', fields: 'ProviderIds,MediaSources,Overview,Genres', sortBy: 'SortName' }, L.movies, signal);
      check();
      const entries = [], seen = new Set<string>(); let unplayable = 0;
      for (const raw of items) {
        const r = rec(raw), id = text(r.Id, 40), title = text(r.Name, 200), kind = r.Type === 'Movie' ? 'movie' as const : r.Type === 'Series' ? 'series' as const : null;
        if (!kind || !ID.test(id) || !title) continue;
        const tmdb = tmdbId(rec(r.ProviderIds).Tmdb), key = workKeyOf(kind, o.sourceId, id, tmdb);
        const playable = kind === 'series' || register(key, id, r.MediaSources); if (!playable) unplayable++;
        if (kind === 'series') series.set(key, { id, tmdb });
        if (seen.has(key)) continue; seen.add(key);
        entries.push(entryOf(kind, key, { title, year: int(r.ProductionYear, 1880, 2100), description: text(r.Overview, 2000), genres: list(r.Genres).map(g => text(g, 40)).filter(Boolean).slice(0, 6), playable }));
      }
      const report = [...(unplayable ? [`${unplayable} movies use a file type this TV does not play directly`] : []), ...(total > L.movies ? [`only the first ${L.movies} of ${total} titles were read`] : [])];
      return { part: { id: o.sourceId, entries, candidates: new Map(), report }, channels: [] };
    },
    async episodes(key, signal) {
      const s = series.get(key); if (!s) return [];
      const { items, check } = await all(`/Shows/${s.id}/Episodes`, { fields: 'MediaSources', isMissing: 'false' }, L.episodes, signal), out: NonNullable<CatalogPart['episodes']> = [];
      check();
      for (const raw of items) {
        const r = rec(raw), id = text(r.Id, 40), season = int(r.ParentIndexNumber, 0, 9999), number = int(r.IndexNumber, 1, 9999);
        if (!ID.test(id) || season === null || number === null) continue;
        const workKey = episodeKeyOf(o.sourceId, s.id, s.tmdb, season, number);
        if (out.some(e => e.workKey === workKey)) continue;
        files.delete(workKey);
        out.push({ workKey, seriesKey: key, season, number, eligible: register(workKey, id, r.MediaSources), title: text(r.Name, 200) || `${season}x${number}` });
      }
      return out;
    },
    candidates: key => (files.get(key) ?? []).map(f => userCandidate(o.sourceId, o.name, key, f.sourceId,
      `${o.origin}/Videos/${f.itemId}/stream.${f.container}?${new URLSearchParams({ static: 'true', mediaSourceId: f.sourceId, deviceId: o.client.deviceId, ApiKey: o.session.token })}`, 'mp4', { credentialRef: o.credentialRef, quality: f.quality, audio: f.audio })),
    channelUrl: () => null,
  };
}
