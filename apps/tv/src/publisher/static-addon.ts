// Publisher prototype (Final-Spec-03 S5, FR-A3): builds LORI's own static Stremio-compatible
// add-on files from a reviewed seed list. Streams are emitted ONLY for items whose rights review is
// 'approved'; metadata never implies playability. Signatures: 'test-only' (dev builds) or
// 'ecdsa-p256-sha256' (DEC-10 candidate; the private key never enters the repository).
/** The Creative Commons deed for a licence named in the seed ("CC-BY 3.0 (film)…"); no link when it is not a CC licence. */
export function licenceLinks(name: string): Array<{ name: string; category: 'licence'; url: string }> {
  const m = /\bCC[- ]?BY(?:[- ](NC[- ]SA|NC[- ]ND|NC|ND|SA))?[ ]+([1-4]\.0|2\.5)\b/i.exec(name);
  if (!m) return [];
  const kind = ['by', ...(m[1] ? m[1].toLowerCase().split(/[- ]/) : [])].join('-');
  return [{ name, category: 'licence', url: `https://creativecommons.org/licenses/${kind}/${m[2]}/` }];
}

export interface SeedSource { url: string; quality: string | null; /** Sidecar subtitles on an approved media origin (https, .srt/.vtt). */ subtitles?: Array<{ url: string; lang: string }> }
export interface SeedEpisode { season: number; episode: number; title: string; sources: SeedSource[] }
export interface SeedItem {
  providerRecordId: string; tmdb: number | null; imdb: string | null; type: 'movie' | 'series';
  /** IMDb id used ONLY to ask the owner's add-ons for this title (meta `imdb_id`); the published id and WorkKey do not change. */
  imdbRef?: string;
  /** TMDB id of the same work (meta `tmdb_ref`): sources and metadata that name it by TMDB id join this title. Published id and WorkKey unchanged. */
  tmdbRef?: number;
  /** Series only: episodes keep their identity even without a source (metadata only). */
  episodes?: SeedEpisode[];
  title: string; year: number | null; description: string; genres: string[]; poster: string | null;
  sources: SeedSource[]; rights: { status: 'approved' | 'pending-review' | 'denied'; evidenceRef: string | null; license: string };
}
export interface Seed { addonId: string; name: string; version: string; description: string; mediaOrigins: string[]; items: SeedItem[] }
export interface PublishOptions {
  policySequence: number; generatedAt: string; userAddonsAllowed: boolean;
  /** Expiry of this publication (required by the TV for production signatures). */
  validUntil?: string;
  /** Stable source ids withdrawn by LORI; the TV keeps them revoked forever. */
  revokedSourceIds?: string[];
  /** Data-provider notices the TV must show (e.g. TMDB attribution when TMDB metadata is included). */
  attribution?: string[];
  /** Test builds only: also emit streams for pending items, and mark the add-on as test-only. */
  includePending: boolean;
  sha256(text: string): string;
  sign(bytes: string): { scheme: 'test-only' | 'ecdsa-p256-sha256'; keyId: string; value: string };
}
export interface PublishResult {
  files: Map<string, string>;
  report: { published: string[]; metadataOnly: Array<{ id: string; reason: string }>; rejected: Array<{ id: string; reason: string }> };
}

const ADDON_ID = /^[a-z0-9][a-z0-9.-]{2,63}$/;
const RECORD_ID = /^[A-Za-z0-9][A-Za-z0-9._~-]{0,80}$/;
const httpsOrigin = (o: string) => { try { const u = new URL(o); return u.protocol === 'https:' && u.origin === o; } catch { return false; } };
const json = (v: unknown) => JSON.stringify(v, null, 0) + '\n';

export function buildStaticAddon(seed: Seed, o: PublishOptions): PublishResult {
  if (!ADDON_ID.test(seed.addonId) || !seed.name || !/^\d+\.\d+\.\d+$/.test(seed.version)) throw new Error('SEED_IDENTITY');
  if (!seed.mediaOrigins.length || !seed.mediaOrigins.every(httpsOrigin)) throw new Error('SEED_ORIGINS');
  if (!Number.isSafeInteger(o.policySequence) || o.policySequence < 1) throw new Error('POLICY_SEQUENCE');
  const origins = new Set(seed.mediaOrigins);
  const files = new Map<string, string>();
  const report: PublishResult['report'] = { published: [], metadataOnly: [], rejected: [] };
  const metas: unknown[] = [], seriesMetas: unknown[] = [];
  const ids = new Set<string>();
  // Streams for one playable item (movie or episode): https, an approved origin, a profiled format.
  const streamsFor = (list: readonly SeedSource[]) => {
    const streams: unknown[] = [], reasons: string[] = [];
    for (const s of list) {
      let u: URL;
      try { u = new URL(s.url); } catch { reasons.push('URL_INVALID'); continue; }
      if (u.protocol !== 'https:' || u.username || u.password || !origins.has(u.origin)) { reasons.push('ORIGIN'); continue; }
      const path = u.pathname.toLowerCase();
      if (!(path.endsWith('.mp4') || path.endsWith('.mov') || path.endsWith('.m3u8'))) { reasons.push('FORMAT_NOT_PROFILED'); continue; }
      const subs = (s.subtitles ?? []).slice(0, 16).flatMap(x => { try { const su = new URL(x.url); return su.protocol === 'https:' && origins.has(su.origin) && /\.(srt|vtt)$/i.test(su.pathname) && /^[a-z]{2,3}$/.test(x.lang) ? [{ id: `${x.lang}`, url: su.href, lang: x.lang }] : []; } catch { return []; } });
      streams.push({ url: u.href, name: `${seed.name}${s.quality ? ' ' + s.quality : ''}`, ...(subs.length ? { subtitles: subs } : {}), behaviorHints: { bingeGroup: `${seed.addonId}-${s.quality ?? 'default'}` } });
    }
    return { streams, reasons };
  };
  for (const item of seed.items) {
    if (item.type === 'series') {
      if (!RECORD_ID.test(item.providerRecordId) || !item.title || !Array.isArray(item.episodes) || item.episodes.length > 2000) { report.rejected.push({ id: String(item.providerRecordId), reason: 'ITEM_SHAPE' }); continue; }
      if (item.imdb !== null && !/^tt\d{5,10}$/.test(item.imdb)) { report.rejected.push({ id: item.providerRecordId, reason: 'IMDB_ID' }); continue; }
      const id = item.imdb ?? `lori:${item.providerRecordId}`;
      if (ids.has(id)) { report.rejected.push({ id, reason: 'DUPLICATE' }); continue; }
      ids.add(id);
      const eps = item.episodes.filter(e => Number.isInteger(e.season) && e.season >= 0 && Number.isInteger(e.episode) && e.episode >= 1);
      if (new Set(eps.map(e => `${e.season}:${e.episode}`)).size !== eps.length) { report.rejected.push({ id, reason: 'EPISODE_DUPLICATE' }); continue; }
      const poster = item.poster && item.poster.startsWith('https://') ? item.poster : undefined;
      const head = { id, type: 'series', name: item.title, ...(item.year ? { releaseInfo: String(item.year) } : {}), ...(poster ? { poster } : {}) };
      seriesMetas.push(head);
      files.set(`meta/series/${encodeURIComponent(id)}.json`, json({ meta: { ...head, description: item.description, genres: item.genres.slice(0, 10), ...(item.tmdb ? { moviedb_id: item.tmdb } : {}), ...(item.imdbRef && /^tt\d{5,10}$/.test(item.imdbRef) ? { imdb_id: item.imdbRef } : {}), ...(item.tmdbRef && Number.isSafeInteger(item.tmdbRef) && item.tmdbRef > 0 && !item.tmdb ? { tmdb_ref: item.tmdbRef } : {}),
        videos: eps.map(e => ({ id: `${id}:${e.season}:${e.episode}`, title: e.title || `S${e.season}E${e.episode}`, season: e.season, episode: e.episode })),
        links: licenceLinks(item.rights.license) } }));
      const allowedRights = item.rights.status === 'approved' && !!item.rights.evidenceRef || (o.includePending && item.rights.status === 'pending-review');
      if (!allowedRights) { report.metadataOnly.push({ id, reason: `RIGHTS_${item.rights.status.toUpperCase().replace('-', '_')}` }); continue; }
      for (const e of eps) {
        const vid = `${id}:${e.season}:${e.episode}`, { streams, reasons } = streamsFor(e.sources ?? []);
        if (!streams.length) { report.metadataOnly.push({ id: vid, reason: reasons[0] ?? 'NO_SOURCES' }); continue; }
        files.set(`stream/series/${encodeURIComponent(vid)}.json`, json({ streams }));
        report.published.push(vid);
      }
      continue;
    }
    if (!RECORD_ID.test(item.providerRecordId) || item.type !== 'movie' || !item.title) { report.rejected.push({ id: String(item.providerRecordId), reason: 'ITEM_SHAPE' }); continue; }
    if (item.imdb !== null && !/^tt\d{5,10}$/.test(item.imdb)) { report.rejected.push({ id: item.providerRecordId, reason: 'IMDB_ID' }); continue; }
    const id = item.imdb ?? `lori:${item.providerRecordId}`;
    if (ids.has(id)) { report.rejected.push({ id, reason: 'DUPLICATE' }); continue; }
    ids.add(id);
    const poster = item.poster && item.poster.startsWith('https://') ? item.poster : undefined;
    const meta = { id, type: 'movie', name: item.title, ...(item.year ? { releaseInfo: String(item.year) } : {}), ...(poster ? { poster } : {}),
      description: item.description, genres: item.genres.slice(0, 10), ...(item.tmdb ? { moviedb_id: item.tmdb } : {}), ...(item.imdbRef && /^tt\d{5,10}$/.test(item.imdbRef) ? { imdb_id: item.imdbRef } : {}), ...(item.tmdbRef && Number.isSafeInteger(item.tmdbRef) && item.tmdbRef > 0 && !item.tmdb ? { tmdb_ref: item.tmdbRef } : {}),
      links: licenceLinks(item.rights.license) };
    metas.push({ id, type: 'movie', name: item.title, ...(item.year ? { releaseInfo: String(item.year) } : {}), ...(poster ? { poster } : {}) });
    files.set(`meta/movie/${encodeURIComponent(id)}.json`, json({ meta }));
    const allowedRights = item.rights.status === 'approved' && !!item.rights.evidenceRef || (o.includePending && item.rights.status === 'pending-review');
    if (!allowedRights) { report.metadataOnly.push({ id, reason: `RIGHTS_${item.rights.status.toUpperCase().replace('-', '_')}` }); continue; }
    const { streams, reasons } = streamsFor(item.sources);
    if (!streams.length) { report.metadataOnly.push({ id, reason: reasons[0] ?? 'NO_SOURCES' }); continue; }
    files.set(`stream/movie/${encodeURIComponent(id)}.json`, json({ streams }));
    report.published.push(id);
  }
  const testOnly = o.includePending;
  files.set('manifest.json', json({
    id: seed.addonId, version: seed.version, name: testOnly ? `${seed.name} (TEST – rights pending)` : seed.name, description: seed.description,
    types: seriesMetas.length ? ['movie', 'series'] : ['movie'], resources: ['catalog', 'meta', 'stream'], idPrefixes: ['tt', 'lori:'],
    catalogs: [{ type: 'movie', id: seed.addonId, name: seed.name, extra: [] },
      ...(seriesMetas.length ? [{ type: 'series', id: seed.addonId, name: seed.name, extra: [] }] : [])],
    behaviorHints: { configurable: false, ...(testOnly ? { testOnly: true } : {}) },
  }));
  files.set(`catalog/movie/${seed.addonId}.json`, json({ metas }));
  if (seriesMetas.length) files.set(`catalog/series/${seed.addonId}.json`, json({ metas: seriesMetas }));
  const digests: Record<string, string> = {};
  for (const [path, body] of [...files].sort((x, y) => x[0].localeCompare(y[0], 'en'))) digests[path] = o.sha256(body);
  const payload = json({ schemaVersion: 2, addonId: seed.addonId, policySequence: o.policySequence, generatedAt: o.generatedAt, userAddonsAllowed: o.userAddonsAllowed, testOnly,
    ...(o.validUntil ? { validUntil: o.validUntil } : {}), ...(o.revokedSourceIds?.length ? { revokedSourceIds: [...new Set(o.revokedSourceIds)].sort() } : {}),
    ...(o.attribution?.length ? { attribution: o.attribution } : {}), files: digests });
  files.set('control.json', json({ payload, signature: o.sign(payload) }));
  return { files, report };
}

/** TV-side check of a fetched static add-on file against the signed control (AC-ADD-5). */
export function verifyAddonFile(control: { payload: string }, path: string, body: string, sha256: (t: string) => string): boolean {
  let parsed: { files?: Record<string, string> };
  try { parsed = JSON.parse(control.payload); } catch { return false; }
  const expected = parsed.files?.[path];
  return typeof expected === 'string' && expected === sha256(body);
}
