// Xtream account as a Lane B library. `player_api.php` is a de facto interface without an official
// specification, so every field is optional and checked. Its requests carry the credentials in the query:
// the transport must never log a URL.
import { xtreamStreamUrl, type XtreamCredential, type XtreamServer } from '../providers/xtream';
import { userStreamUrl } from '../live/user-m3u';
import type { CatalogPart } from '../app/catalog-service';
import type { WorkKey } from '../identity/work-key';
import { parseXmltv } from '../live/xmltv';
import { USER_LIBRARY_LIMITS as L, LibraryFailure, entryOf, episodeKeyOf, formatOf, int, json, list, rec, text, tmdbId, userCandidate, workKeyOf, type LibraryChannel, type LibraryHttp, type UserLibrary } from './user-library';

const EXT = ['mp4', 'm3u8', 'ts'] as const;
const yearOf = (v: unknown) => { const m = /\b(19|20)\d{2}\b/.exec(text(v, 40)); return m ? Number(m[0]) : null; };

export function createXtreamLibrary(o: { sourceId: string; name: string; credentialRef: string; server: XtreamServer; credential: XtreamCredential; http: LibraryHttp }): UserLibrary {
  const media = new Map<WorkKey, Array<{ kind: 'movie' | 'series'; id: string; ext: 'mp4' | 'm3u8' | 'ts' }>>();
  const series = new Map<WorkKey, { id: string; tmdb: number | null }>(), channels = new Set<string>();
  let generation = 0;
  const api = (action: string | null, extra: Record<string, string> = {}) => {
    const q = new URLSearchParams({ username: o.credential.username, password: o.credential.password, ...(action ? { action } : {}), ...extra });
    return `${o.server.origin}/player_api.php?${q}`;
  };
  const extOf = (v: unknown) => EXT.find(e => e === text(v, 8).toLowerCase()) ?? null;
  const add = (key: WorkKey, m: { kind: 'movie' | 'series'; id: string; ext: 'mp4' | 'm3u8' | 'ts' }) => { const a = media.get(key) ?? []; if (!a.some(x => x.id === m.id)) media.set(key, [...a, m]); };
  return {
    /** xmltv.php carries the credentials in its query like every other call; the URL is never logged. */
    async guide(nowMs, signal) {
      const q = new URLSearchParams({ username: o.credential.username, password: o.credential.password });
      let r: { status: number; text: string };
      try { r = await o.http(`${o.server.origin}/xmltv.php?${q}`, signal ? { signal } : {}); } catch { return null; }
      if (r.status < 200 || r.status > 299 || r.text.length > L.responseBytes) return null;
      const g = parseXmltv(r.text, nowMs);
      return g.ok ? g : null;
    },
    async load(signal) {
      const epoch = ++generation;
      media.clear(); series.clear(); channels.clear();
      const current = () => {
        if (signal?.aborted || generation !== epoch) throw new LibraryFailure('NETWORK');
      };
      const init = signal ? { signal } : {};
      const account = rec(rec(await json(o.http, api(null), init)).user_info);
      // The documented failure answer is HTTP 200 with auth 0.
      current();
      if (int(account.auth, 0, 1) !== 1 || (typeof account.status === 'string' && account.status.toLowerCase() !== 'active')) throw new LibraryFailure('UNAUTHORIZED');
      const get = async (action: string) => {
        current();
        const items = list(await json(o.http, api(action), init));
        current();
        return items;
      };
      const [liveCats, live, vod, shows] = [await get('get_live_categories'), await get('get_live_streams'), await get('get_vod_streams'), await get('get_series')];
      const groups = new Map(liveCats.map(c => [text(rec(c).category_id, 20), text(rec(c).category_name, 64)]));
      const entries = [], report: string[] = [], outChannels: LibraryChannel[] = [], seen = new Set<string>();
      let skipped = 0;
      for (const raw of live.slice(0, L.channels)) {
        const r = rec(raw), id = int(r.stream_id, 1, 1e12), name = text(r.name, 128); if (id === null || !name || channels.has(String(id))) { skipped++; continue; }
        channels.add(String(id));
        const tvg = text(r.epg_channel_id, 80), icon = text(r.stream_icon, 512);
        outChannels.push({ id: String(id), name, group: groups.get(text(r.category_id, 20)) || null, tvgId: /^[\w.~-]+$/.test(tvg) ? tvg : null, logo: icon ? userStreamUrl(icon, false) : null });
      }
      for (const raw of vod.slice(0, L.movies)) {
        const r = rec(raw), id = int(r.stream_id, 1, 1e12), title = text(r.name, 200), ext = extOf(r.container_extension); if (id === null || !title) { skipped++; continue; }
        const key = workKeyOf('movie', o.sourceId, String(id), tmdbId(r.tmdb ?? r.tmdb_id));
        if (ext) add(key, { kind: 'movie', id: String(id), ext });
        if (seen.has(key)) continue; seen.add(key);
        entries.push(entryOf('movie', key, { title, year: yearOf(r.year) ?? yearOf(/\((\d{4})\)\s*$/.exec(title)?.[1]), description: text(r.plot, 2000), genres: [], playable: !!ext }));
      }
      for (const raw of shows.slice(0, L.series)) {
        const r = rec(raw), id = int(r.series_id, 1, 1e12), title = text(r.name, 200); if (id === null || !title) { skipped++; continue; }
        const tmdb = tmdbId(r.tmdb ?? r.tmdb_id), key = workKeyOf('series', o.sourceId, String(id), tmdb); if (series.has(key)) continue;
        series.set(key, { id: String(id), tmdb });
        entries.push(entryOf('series', key, { title, year: yearOf(r.releaseDate ?? r.release_date), description: text(r.plot, 2000), genres: text(r.genre, 120).split(/[,/]/).map(g => g.trim()).filter(Boolean).slice(0, 6), playable: true }));
      }
      if (skipped) report.push(`${skipped} entries without an id or name were skipped`);
      for (const [n, max, what] of [[live.length, L.channels, 'channels'], [vod.length, L.movies, 'movies'], [shows.length, L.series, 'series']] as const) if (n > max) report.push(`only the first ${max} of ${n} ${what} were read`);
      return { part: { id: o.sourceId, entries, candidates: new Map(), report }, channels: outChannels };
    },
    async episodes(key, signal) {
      const s = series.get(key); if (!s) return [];
      const doc = rec(await json(o.http, api('get_series_info', { series_id: s.id }), signal ? { signal } : {})), out: NonNullable<CatalogPart['episodes']> = [];
      if (signal?.aborted || series.get(key) !== s) throw new LibraryFailure('NETWORK');
      const raw = Array.isArray(doc.episodes) ? doc.episodes.flat() : Object.values(rec(doc.episodes)).flatMap(list);
      for (const x of raw.slice(0, L.episodes)) {
        const r = rec(x), id = int(r.id, 1, 1e12), number = int(r.episode_num, 1, 9999), season = int(r.season, 0, 9999), ext = extOf(r.container_extension);
        if (id === null || number === null || season === null) continue;
        const workKey = episodeKeyOf(o.sourceId, s.id, s.tmdb, season, number);
        if (ext) add(workKey, { kind: 'series', id: String(id), ext });
        if (!out.some(e => e.workKey === workKey)) out.push({ workKey, seriesKey: key, season, number, eligible: !!ext, title: text(r.title, 200) || `${season}x${number}` });
      }
      return out;
    },
    candidates(key) {
      return (media.get(key) ?? []).flatMap(m => {
        const url = xtreamStreamUrl(o.server, o.credential, m.kind, m.id, m.ext), format = formatOf(m.ext);
        return typeof url === 'string' && format ? [userCandidate(o.sourceId, o.name, key, m.id, url, format, { credentialRef: o.credentialRef })] : [];
      });
    },
    channelUrl(id) { if (!channels.has(id)) return null; const u = xtreamStreamUrl(o.server, o.credential, 'live', id, 'm3u8'); return typeof u === 'string' ? u : null; },
  };
}
