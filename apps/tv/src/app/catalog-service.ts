// Catalog service for the integrated app (plan M1/M3). Sources:
//  - a bundled LORI static add-on (publisher output) that is verified file by file against its signed
//    control before anything is read. A 'test-only' signature is accepted ONLY when the build allows
//    it (the development identity). Production accepts no signature until the DEC-10 verifier exists,
//    so a test key can never become a production trust anchor.
//  - packaged local clips (development identity; media inside the package, no network).
// Parsing reuses the add-on client and stream filter; metadata never makes a title playable.
import type { CatalogEntry } from '../catalog/unified';
import type { Candidate, HandoffOffer } from '../providers/contracts';
import type { EpisodeRef } from '../progress/policy';
import { createAddonClient, type AddonTransport } from '../addons/stremio-client';
import { filterStream } from '../addons/stream-filter';
import { movieKey, seriesKey, episodeKey, providerWorkKey, type WorkKey } from '../identity/work-key';
import { createSearchIndex, type SearchDocs } from '../search/index';
import { verifyPublication } from '../content/catalog-trust';
import type { DiscoveryRow, WorkExtras } from '../content/tmdb-part';
import { createTitleIndex, NO_LINKS, type MatchInfo, type TitleLinks } from '../catalog/title-match';

export interface BundledCatalog { files: Readonly<Record<string, string>> }
export interface CatalogTrust {
  /** True only in the development identity build. */
  allowTestSignature: boolean;
  /** Media origins the build's CSP/<access> allow; streams elsewhere are dropped. */
  approvedMediaOrigins: ReadonlySet<string>;
  sha256(text: string): string;
  /** DEC-10 production keys (ECDSA P-256), by keyId. Empty until a key is approved: production signatures are refused. */
  anchors?: ReadonlyMap<string, CryptoKey>;
  /** Sticky revocations (stable source ids) from the catalog cache; merged with the control's own list. */
  revoked?: ReadonlySet<string>;
}
/** A series episode from a publication or packaged test series: identity, order and whether a verified source exists. */
export interface EpisodeInfo extends EpisodeRef { title: string }
export interface CatalogPart { id: string; entries: CatalogEntry[]; candidates: Map<WorkKey, Candidate[]>; report: string[]; attribution?: string[];
  /** Series episodes (keys of playable ones have candidates). */
  episodes?: EpisodeInfo[];
  /** Metadata-only discovery rows and extra details (TMDB). Never affect availability. */
  rows?: DiscoveryRow[]; extras?: Map<WorkKey, WorkExtras>;
  /** IMDb id → WorkKey from a verified publication (W2: add-on items with only an IMDb id join the same title). */
  imdb?: Map<string, WorkKey>;
  /** The signed control's add-on switch (only verified publications set it). */
  userAddonsAllowed?: boolean;
  /** TMDB WorkKey → this publication's own key for the same work (exact id join, W2 rule 1). */
  tmdbAlias?: Map<WorkKey, WorkKey> }
export type LoadResult = { ok: true; part: CatalogPart } | { ok: false; reason: string };

const BASE = 'https://bundled.lori.invalid';
const plain = (v: unknown): v is Record<string, unknown> => !!v && typeof v === 'object' && !Array.isArray(v);

/** Verifies the bundle completely before parsing (AC-ADD-5). Any mismatch rejects the whole catalog. */
export function verifyBundle(bundle: BundledCatalog, trust: CatalogTrust): { ok: true; addonId: string } | { ok: false; reason: string } {
  const controlText = bundle.files['control.json'];
  if (typeof controlText !== 'string') return { ok: false, reason: 'CONTROL_MISSING' };
  let control: unknown, payload: unknown;
  try { control = JSON.parse(controlText); payload = plain(control) && typeof control.payload === 'string' ? JSON.parse(control.payload) : null; } catch { return { ok: false, reason: 'CONTROL_INVALID' }; }
  if (!plain(control) || !plain(payload) || !plain(payload.files) || typeof payload.addonId !== 'string') return { ok: false, reason: 'CONTROL_INVALID' };
  const signature = control.signature;
  if (!plain(signature)) return { ok: false, reason: 'SIGNATURE_MISSING' };
  if (signature.scheme === 'test-only') {
    if (!trust.allowTestSignature) return { ok: false, reason: 'TEST_SIGNATURE_REJECTED' };
    if (signature.value !== 'TEST-NOT-A-SIGNATURE:' + trust.sha256(control.payload as string)) return { ok: false, reason: 'SIGNATURE_MISMATCH' };
  } else return { ok: false, reason: 'SIGNATURE_UNVERIFIED' }; // DEC-10: no production verifier yet.
  const listed = payload.files as Record<string, unknown>;
  const present = Object.keys(bundle.files).filter(p => p !== 'control.json').sort();
  if (JSON.stringify(present) !== JSON.stringify(Object.keys(listed).sort())) return { ok: false, reason: 'FILE_SET_MISMATCH' };
  for (const p of present) if (listed[p] !== trust.sha256(bundle.files[p]!)) return { ok: false, reason: `DIGEST_MISMATCH:${p}` };
  return { ok: true, addonId: payload.addonId };
}

export async function loadBundledCatalog(bundle: BundledCatalog, trust: CatalogTrust): Promise<LoadResult> {
  const checked = await verifyPublication(bundle.files, { allowTestSignature: trust.allowTestSignature, anchors: trust.anchors ?? new Map(), sha256: trust.sha256 });
  if (!checked.ok) return checked;
  const verified = checked.control;
  const revoked = new Set([...(trust.revoked ?? []), ...verified.revokedSourceIds]);
  const enc = new TextEncoder();
  const transport: AddonTransport = { async get(url) {
    if (!url.startsWith(BASE + '/')) throw new Error('OUTSIDE_BUNDLE');
    const body = bundle.files[decodeURI(url.slice(BASE.length + 1))];
    if (typeof body !== 'string') throw new Error('NOT_IN_BUNDLE');
    return enc.encode(body);
  } };
  const client = createAddonClient({ manifestUrl: `${BASE}/manifest.json`, transport });
  const report: string[] = [];
  const entries: CatalogEntry[] = [];
  const candidates = new Map<WorkKey, Candidate[]>();
  const episodes: EpisodeInfo[] = [];
  const imdb = new Map<string, WorkKey>(), tmdbAlias = new Map<WorkKey, WorkKey>();
  /** Verified, approved-origin, unrevoked streams for one movie or episode. */
  const streamsOf = async (type: 'movie' | 'series', id: string, workKey: WorkKey): Promise<Candidate[]> => {
    const list: Candidate[] = [];
    if (!(await client.supports('stream', type, id))) return list;
    for (const s of await client.streams(type, id).catch(() => [])) {
      const r = filterStream(s, { addonId: verified.addonId, lane: 'catalog', workKey, kind: 'vod', approvedMediaOrigins: trust.approvedMediaOrigins, approvedSubtitleOrigins: trust.approvedMediaOrigins, allowPrivateHttp: false });
      if ('accept' in r && r.accept && revoked.has(r.candidate.stableSourceId)) report.push(`${id}: REVOKED`);
      else if ('accept' in r && r.accept) list.push({ ...r.candidate, catalogSourceId: r.candidate.stableSourceId });
      else if ('accept' in r) report.push(`${id}: ${r.reason}`);
    }
    return list;
  };
  const rawMeta = (type: string, id: string): Record<string, unknown> => { try { const j = JSON.parse(bundle.files[`meta/${type}/${encodeURIComponent(id)}.json`] ?? 'null'); return plain(j) && plain(j.meta) ? j.meta : {}; } catch { return {}; } };
  try {
    const manifest = await client.manifest();
    for (const cat of manifest.catalogs.filter(c => c.type === 'movie')) {
      for (const preview of await client.catalog('movie', cat.id)) {
        const detail = await client.meta('movie', preview.id).catch(() => null);
        const tmdb = Number(rawMeta('movie', preview.id).moviedb_id);
        const workKey = Number.isSafeInteger(tmdb) && tmdb > 0 ? movieKey(tmdb) : providerWorkKey('movie', verified.addonId, preview.id.replace(/:/g, '~'));
        const list = await streamsOf('movie', preview.id, workKey);
        if (list.length) candidates.set(workKey, list);
        if (/^tt\d{5,10}$/.test(preview.id) && workKey.startsWith('m:tmdb:')) imdb.set(preview.id, workKey);
        const tref = Number(rawMeta('movie', preview.id).tmdb_ref);
        if (!workKey.startsWith('m:tmdb:') && Number.isSafeInteger(tref) && tref > 0) tmdbAlias.set(movieKey(tref), workKey);
        const ref = String(rawMeta('movie', preview.id).imdb_id ?? '');
        if (/^tt\d{5,10}$/.test(ref) && !imdb.has(ref)) imdb.set(ref, workKey);
        const year = Number((preview.releaseInfo ?? '').slice(0, 4));
        entries.push({ workKey, kind: 'movie', title: preview.name, titles: { en: preview.name }, aliases: [], description: detail?.description ?? '',
          year: Number.isInteger(year) && year > 1800 ? year : null, genres: detail?.genres ?? preview.genres, people: detail?.cast ?? [],
          posterUrl: null, rating: null, availability: list.length ? 'playable' : 'unavailable', sourceCount: list.length,
          lanes: list.length ? ['catalog'] : [], offers: [], series: null });
      }
    }
    // Series (roadmap 12b): episodes from the publication's meta videos; an episode is playable only with a verified stream.
    for (const cat of manifest.catalogs.filter(c => c.type === 'series')) {
      for (const preview of await client.catalog('series', cat.id)) {
        const detail = await client.meta('series', preview.id).catch(() => null);
        const tmdb = Number(rawMeta('series', preview.id).moviedb_id), byTmdb = Number.isSafeInteger(tmdb) && tmdb > 0, rec = preview.id.replace(/:/g, '~');
        let sKey: WorkKey;
        try { sKey = byTmdb ? seriesKey(tmdb) : providerWorkKey('series', verified.addonId, rec); } catch { report.push(`${preview.id}: SERIES_ID`); continue; }
        let playable = 0;
        for (const v of detail?.videos ?? []) {
          if (v.season === null || v.episode === null) continue;
          let eKey: WorkKey;
          try { eKey = byTmdb ? episodeKey(tmdb, v.season, v.episode) : providerWorkKey('episode', verified.addonId, `${rec}~${v.season}~${v.episode}`); } catch { report.push(`${v.id}: EPISODE_ID`); continue; }
          if (episodes.some(e => e.workKey === eKey)) continue;
          const list = await streamsOf('series', v.id, eKey);
          if (list.length) { candidates.set(eKey, list); playable++; }
          episodes.push({ workKey: eKey, seriesKey: sKey, season: v.season, number: v.episode, eligible: list.length > 0, title: v.title });
        }
        const year = Number((preview.releaseInfo ?? '').slice(0, 4));
        entries.push({ workKey: sKey, kind: 'series', title: preview.name, titles: { en: preview.name }, aliases: [], description: detail?.description ?? '',
          year: Number.isInteger(year) && year > 1800 ? year : null, genres: detail?.genres ?? preview.genres, people: detail?.cast ?? [],
          posterUrl: null, rating: null, availability: playable ? 'playable' : 'unavailable', sourceCount: playable,
          lanes: playable ? ['catalog'] : [], offers: [], series: null });
      }
    }
  } catch (error) { return { ok: false, reason: `PARSE:${String((error as Error).message ?? error)}` }; }
  return { ok: true, part: { id: verified.addonId, entries, candidates, report, attribution: verified.attribution, episodes, imdb, tmdbAlias, userAddonsAllowed: verified.userAddonsAllowed } };
}

export interface LocalClip { id: string; title: string; description: string; year: number; genres: string[]; uri: string;
  /** Packaged sidecar subtitles (SRT), e.g. the P2 tracks clip. */
  subtitles?: Array<{ language: string; uri: string }> }
/** Packaged clips (development identity): played from inside the package, never from the network. */
export function localClips(clips: readonly LocalClip[]): CatalogPart {
  const entries: CatalogEntry[] = [], candidates = new Map<WorkKey, Candidate[]>();
  for (const c of clips) {
    const workKey = providerWorkKey('movie', 'lori-local', c.id);
    const stableSourceId = `local:${c.id}`;
    candidates.set(workKey, [{ stableSourceId, workKey, providerId: 'lori-local', lane: 'catalog', name: 'LORI test clip', url: c.uri, format: 'mp4', kind: 'vod',
      qualityLabel: null, groupLabel: null, audioLanguages: [], subtitles: (c.subtitles ?? []).slice(0, 4).map(s => ({ language: s.language, format: 'srt' as const, url: s.uri, default: false })), refresh: 'static', credentialRef: null, countryWhitelist: null, catalogSourceId: stableSourceId }]);
    entries.push({ workKey, kind: 'movie', title: c.title, titles: { en: c.title }, aliases: [], description: c.description, year: c.year, genres: c.genres, people: [],
      posterUrl: null, rating: null, availability: 'playable', sourceCount: 1, lanes: ['catalog'], offers: [], series: null });
  }
  return { id: 'lori-local', entries, candidates, report: [] };
}

export interface LocalSeries { id: string; title: string; description: string; year: number; genres: string[];
  episodes: Array<{ season: number; number: number; title: string; uri: string; subtitles?: Array<{ language: string; uri: string }> }> }
/** A packaged test series (development identity): every episode plays from inside the package, never from the network. */
export function localSeries(list: readonly LocalSeries[]): CatalogPart {
  const entries: CatalogEntry[] = [], candidates = new Map<WorkKey, Candidate[]>(), episodes: EpisodeInfo[] = [];
  for (const s of list) {
    const sKey = providerWorkKey('series', 'lori-local', s.id);
    for (const e of s.episodes) {
      const workKey = providerWorkKey('episode', 'lori-local', `${s.id}~${e.season}~${e.number}`), stableSourceId = `local:${s.id}:${e.season}:${e.number}`;
      candidates.set(workKey, [{ stableSourceId, workKey, providerId: 'lori-local', lane: 'catalog', name: 'LORI test clip', url: e.uri, format: 'mp4', kind: 'vod',
        qualityLabel: null, groupLabel: null, audioLanguages: [], subtitles: (e.subtitles ?? []).slice(0, 4).map(x => ({ language: x.language, format: 'srt' as const, url: x.uri, default: false })), refresh: 'static', credentialRef: null, countryWhitelist: null, catalogSourceId: stableSourceId }]);
      episodes.push({ workKey, seriesKey: sKey, season: e.season, number: e.number, eligible: true, title: e.title });
    }
    entries.push({ workKey: sKey, kind: 'series', title: s.title, titles: { en: s.title }, aliases: [], description: s.description, year: s.year, genres: s.genres, people: [],
      posterUrl: null, rating: null, availability: s.episodes.length ? 'playable' : 'unavailable', sourceCount: s.episodes.length, lanes: s.episodes.length ? ['catalog'] : [], offers: [], series: null });
  }
  return { id: 'lori-local-series', entries, candidates, report: [], episodes };
}

export function createCatalogService(parts: readonly CatalogPart[], offers: readonly HandoffOffer[] = [], options: { links?: TitleLinks } = {}) {
  let links: TitleLinks = options.links ?? NO_LINKS;
  // W2 rule 1 across key schemes: a TMDB key that a verified publication names as its own title is that title.
  const tmdbAlias = new Map<WorkKey, WorkKey>();
  for (const p of parts) for (const [t, k] of p.tmdbAlias ?? []) if (!tmdbAlias.has(t)) tmdbAlias.set(t, k);
  const canon = (k: WorkKey): WorkKey => tmdbAlias.get(k) ?? k;
  // B1: IMDb id ↔ title, both ways, first part wins (source publications come before TMDB metadata).
  const imdb = new Map<string, WorkKey>(), imdbByKey = new Map<WorkKey, string>();
  const addImdb = (id: string, raw: WorkKey) => { const k = canon(raw); if (imdb.has(id) || imdbByKey.has(k)) return; imdb.set(id, k); imdbByKey.set(k, id); };
  for (const p of parts) for (const [id, k] of p.imdb ?? []) addImdb(id, k);
  const at = <T extends { workKey: WorkKey }>(e: T): T => (canon(e.workKey) === e.workKey ? e : { ...e, workKey: canon(e.workKey) });
  const byKey = new Map<WorkKey, CatalogEntry>();
  const candidates = new Map<WorkKey, Candidate[]>();
  /** Metadata fills gaps only; it never changes availability, sources or the title a source part set. */
  /** Returns 'index' when search or sorting uses a field that changed, 'shown' for the rest, false for nothing. */
  const fill = (prev: CatalogEntry, e: CatalogEntry): false | 'shown' | 'index' => {
    let changed: false | 'shown' | 'index' = false;
    if (prev.posterUrl === null && e.posterUrl !== null) { prev.posterUrl = e.posterUrl; changed = 'shown'; }
    if (prev.year === null && e.year !== null) { prev.year = e.year; changed = 'index'; }
    if (prev.rating === null && e.rating !== null) { prev.rating = e.rating; changed = 'shown'; }
    if (!prev.description && e.description) { prev.description = e.description; changed = 'shown'; }
    if (!prev.genres.length && e.genres.length) { prev.genres = e.genres; changed = 'index'; }
    if (!prev.people.length && e.people.length) { prev.people = e.people; changed = 'index'; }
    return changed;
  };
  for (const p of parts) {
    for (const raw of p.entries) {
      const e = at(raw);
      const prev = byKey.get(e.workKey);
      if (!prev) byKey.set(e.workKey, { ...e });
      else {
        if (e.availability === 'playable') { prev.availability = 'playable'; prev.sourceCount += e.sourceCount; prev.lanes = [...new Set([...prev.lanes, ...e.lanes])]; }
        fill(prev, e);
      }
    }
    for (const [raw, list] of p.candidates) { const k = canon(raw); candidates.set(k, [...(candidates.get(k) ?? []), ...list.map(c => (c.workKey === k ? c : { ...c, workKey: k }))]); }
  }
  for (const o of offers) { const e = byKey.get(canon(o.workKey)); if (e) { e.offers.push(o); if (e.availability !== 'playable') e.availability = 'handoff'; } }
  const extras = new Map<WorkKey, WorkExtras>();
  let rows: DiscoveryRow[] = [];
  for (const p of parts) { for (const [raw, x] of p.extras ?? []) { const k = canon(raw); if (!extras.has(k)) extras.set(k, x); } for (const r of p.rows ?? []) if (!rows.some(x => x.id === r.id)) rows.push({ ...r, keys: [...new Set(r.keys.map(canon))] }); }
  const collator = new Intl.Collator('en'), searchDocs: SearchDocs = new WeakMap();
  /** Starts from the previous order, so a few new titles among thousands cost a few comparisons each. */
  let order: CatalogEntry[] = [];
  const compare = (a: CatalogEntry, b: CatalogEntry) => collator.compare(a.title, b.title) || collator.compare(a.workKey, b.workKey);
  const sorted = () => {
    const kept = order.filter(e => byKey.get(e.workKey) === e), have = new Set(kept);
    return (order = [...kept, ...[...byKey.values()].filter(e => !have.has(e))].sort(compare));
  };
  // Built on first use and after a change (B5): opening a title must not sort and index the whole catalog again.
  let entries: CatalogEntry[] | null = null, index: ReturnType<typeof createSearchIndex> | null = null, version = 0;
  const list = () => (entries ??= sorted());
  const firstEpisodes = new Map<WorkKey, EpisodeInfo>();
  for (const p of parts) for (const e of p.episodes ?? []) if (!firstEpisodes.has(e.workKey)) firstEpisodes.set(e.workKey, e);
  const allEpisodes = [...firstEpisodes.values()];
  const laneA = new Set([...candidates.values()].flat().map(c => c.catalogSourceId).filter((x): x is string => !!x));
  // Lane B: libraries the user connected. Their candidates are asked for at Play time (the URL may carry a credential).
  const userLibs = new Map<string, { keys: Map<WorkKey, number>; candidates: (k: WorkKey) => Candidate[]; episodes: EpisodeInfo[]; part: CatalogPart;
    /** W2: this library's own key → the existing title it was linked to (title + year, or the owner's join). */
    aliases: Map<WorkKey, WorkKey>; aliasTitles: Map<WorkKey, string> }>(), userOnly = new Set<WorkKey>();
  // The original title is for search only: matching between sources keeps its own rules (a Japanese title can normalise to a bare number).
  const matchInfo = (e: CatalogEntry): MatchInfo => ({ workKey: e.workKey, kind: e.kind, titles: [e.title, ...Object.values(e.titles), ...e.aliases.filter(a => a !== extras.get(e.workKey)?.originalTitle)], year: e.year,
    runtimeMin: e.runtimeMin ?? extras.get(e.workKey)?.runtimeMin ?? null });
  const retarget = (k: WorkKey) => (c: Candidate): Candidate => (c.workKey === k ? c : { ...c, workKey: k });
  const changed = () => { entries = null; index = null; version++; };
  /** Lane A first; an episode both lanes have stays one episode, playable if either lane can play it. */
  const mergedEpisodes = (): EpisodeInfo[] => {
    if (![...userLibs.values()].some(l => l.episodes.length)) return allEpisodes;
    const out = new Map(allEpisodes.map(e => [e.workKey, e]));
    for (const l of userLibs.values()) for (const e of l.episodes) { const p = out.get(e.workKey); out.set(e.workKey, p ? { ...p, eligible: p.eligible || e.eligible } : e); }
    return [...out.values()];
  };
  function detachUser(id: string): void {
    const lib = userLibs.get(id); if (!lib) return; userLibs.delete(id);
    for (const [k, count] of lib.keys) {
      const e = byKey.get(k); if (!e) continue;
      e.sourceCount -= count;
      if ([...userLibs.values()].some(l => l.keys.has(k))) continue;
      if (userOnly.delete(k)) { byKey.delete(k); continue; }
      e.lanes = e.lanes.filter(l => l !== 'user');
      if (!e.lanes.length) e.availability = e.offers.length ? 'handoff' : 'unavailable';
    }
    changed();
  }
  return {
    /** Connects a user library: a title LORI already knows gains a source, a new one is added. One tile per WorkKey. */
    attachUser(id: string, part: CatalogPart, userCandidates: (k: WorkKey) => Candidate[]): void {
      detachUser(id);
      const keys = new Map<WorkKey, number>(), aliases = new Map<WorkKey, WorkKey>(), aliasTitles = new Map<WorkKey, string>();
      const index = createTitleIndex([...byKey.values()].filter(e => e.kind === 'movie' || e.kind === 'series').map(matchInfo));
      for (const e of part.entries) {
        // W2: a title LORI already knows by this key joins it; a provider-scoped one may link to an existing title.
        const joined = links.joins.get(e.workKey), byId = canon(e.workKey);
        const target = joined && byKey.has(joined) ? joined : byKey.has(byId) ? byId : index.match(matchInfo(e), links) ?? e.workKey;
        if (target !== e.workKey) { aliases.set(e.workKey, target); aliasTitles.set(e.workKey, e.title); }
        if (keys.has(target)) { keys.set(target, keys.get(target)! + e.sourceCount); const p = byKey.get(target); if (p) p.sourceCount += e.sourceCount; continue; }
        keys.set(target, e.sourceCount);
        const prev = byKey.get(target);
        if (!prev) { byKey.set(target, { ...e }); userOnly.add(target); if (e.kind === 'movie' || e.kind === 'series') index.add(matchInfo(e)); continue; }
        fill(prev, e);
        prev.sourceCount += e.sourceCount;
        if (e.availability === 'playable') { prev.availability = 'playable'; prev.lanes = [...new Set([...prev.lanes, 'user' as const])]; }
      }
      userLibs.set(id, { keys, candidates: userCandidates, episodes: [], part, aliases, aliasTitles }); changed();
    },
    /** The owner's split/join decisions changed: every attached library is linked again with them. */
    setLinks(next: TitleLinks): void {
      links = next;
      const libs = [...userLibs.entries()];
      for (const [id] of libs) detachUser(id);
      for (const [id, l] of libs) { this.attachUser(id, l.part, l.candidates); const again = userLibs.get(id); if (again) again.episodes = l.episodes; }
    },
    /** W2: the provider titles shown as this title (for "Not the same title"). */
    linkedTo: (k: WorkKey): Array<{ sourceId: string; workKey: WorkKey; title: string }> =>
      [...userLibs.entries()].flatMap(([sourceId, l]) => [...l.aliases].filter(([, t]) => t === k).map(([a]) => ({ sourceId, workKey: a, title: l.aliasTitles.get(a) ?? '' }))),
    /** IMDb id → WorkKey from verified publications (add-on items join the same title). */
    byImdb: (id: string): WorkKey | null => imdb.get(id) ?? null,
    /** WorkKey → IMDb id (add-ons are asked by IMDb id). */
    imdbOf: (k: WorkKey): string | null => imdbByKey.get(canon(k)) ?? null,
    /** True only when a verified publication allows user add-ons and none forbids them (DEC-32 kill switch). */
    userAddonsAllowed: parts.some(p => p.userAddonsAllowed === true) && !parts.some(p => p.userAddonsAllowed === false),
    detachUser,
    /** Episodes a user library loaded when the series was opened. */
    addUserEpisodes(id: string, list: readonly EpisodeInfo[]): void {
      const lib = userLibs.get(id); if (!lib) return;
      const moved = list.map(e => (lib.aliases.has(e.seriesKey) ? { ...e, seriesKey: lib.aliases.get(e.seriesKey)! } : e));
      lib.episodes = [...lib.episodes.filter(e => !moved.some(x => x.workKey === e.workKey)), ...moved]; version++;
    },
    get entries() { return list(); },
    /** Every known episode (Continue Watching, next episode, series primary action). */
    get episodes(): EpisodeRef[] { return mergedEpisodes(); },
    /** Episodes of one series in season/episode order, with titles (Details list). */
    episodesOf: (k: WorkKey): EpisodeInfo[] => mergedEpisodes().filter(e => e.seriesKey === k).sort((a, b) => a.season - b.season || a.number - b.number),
    get index() { return (index ??= createSearchIndex(list(), searchDocs)); },
    get: (k: WorkKey) => byKey.get(canon(k)),
    /** The title a key stands for (a TMDB key of a LORI film resolves to LORI's key). */
    canonical: canon,
    candidates: (key: WorkKey) => { const k = canon(key); return [...(candidates.get(k) ?? []), ...[...userLibs.values()].flatMap(l => [k, ...[...l.aliases].filter(([, t]) => t === k).map(([a]) => a)]
      .flatMap(x => l.candidates(x)).filter(c => c.lane === 'user').map(retarget(k)))]; },
    /** Lane A play-time decision: only sources that arrived through a verified catalog part. */
    laneA: (catalogSourceId: string) => (laneA.has(catalogSourceId) ? { eligible: true, reasons: [] } : { eligible: false, reasons: ['NOT_IN_VERIFIED_CATALOG'] }),
    reports: parts.flatMap(p => p.report),
    /** Discovery rails (trending, popular, top rated): metadata only. */
    get discovery() { return rows; },
    extras: (k: WorkKey) => extras.get(canon(k)) ?? null,
    /** Certification for the kids filter (fail closed when unknown). */
    certification: (k: WorkKey) => extras.get(canon(k))?.certification?.rating ?? null,
    /** Required data-provider notices (e.g. TMDB), from the signed catalog controls. */
    attributions: [...new Set(parts.flatMap(p => p.attribution ?? []))],
    /** Increments on every merge that changed something (screens use it to apply updates later, never under focus). */
    get version() { return version; },
    /**
     * Dynamic catalog metadata (catalog-feed). METADATA ONLY: a new title enters as 'unavailable' with no
     * sources or offers whatever the part says; a known title only gains missing fields; candidates are
     * never read, so availability and Lane A eligibility cannot change. Extras are replaced (newer
     * metadata) for known titles; rows are replaced by id. Returns whether anything changed.
     */
    merge(part: { entries: readonly CatalogEntry[]; rows?: readonly DiscoveryRow[]; extras?: ReadonlyMap<WorkKey, WorkExtras> }): boolean {
      let dirty = false, reindex = false;
      for (const raw of part.entries) {
        const e = at(raw);
        const prev = byKey.get(e.workKey);
        if (prev) { const f = fill(prev, e); if (f) dirty = true; if (f === 'index') index?.update(prev, compare); continue; }
        const added: CatalogEntry = { ...e, availability: 'unavailable', sourceCount: 0, lanes: [], offers: [] };
        byKey.set(e.workKey, added);
        index?.update(added, compare);
        dirty = reindex = true;
      }
      for (const [raw, x] of part.extras ?? []) { const k = canon(raw); if (byKey.has(k) && extras.get(k) !== x) { extras.set(k, x); if (x.imdb) addImdb(x.imdb, k); dirty = true; } }
      for (const r of part.rows ?? []) { rows = [...rows.filter(x => x.id !== r.id), { id: r.id, keys: [...new Set(r.keys.map(canon))].filter(k => byKey.has(k)), ...(r.title ? { title: r.title } : {}) }]; dirty = true; }
      if (reindex) entries = null;
      if (dirty) version++;
      return dirty;
    },
    /** Forgets information-only titles (the feed's memory bound). A title with a source or an app offer always stays. */
    drop(keys: Iterable<WorkKey>): void {
      const gone = new Set<WorkKey>();
      for (const raw of keys) {
        const k = canon(raw), e = byKey.get(k);
        if (e && !e.sourceCount && !e.offers.length && e.availability === 'unavailable') {
          index?.update(e, compare, true);
          const id = imdbByKey.get(k);
          if (id) { imdbByKey.delete(k); imdb.delete(id); }
          byKey.delete(k); extras.delete(k); gone.add(k);
        }
      }
      if (!gone.size) return;
      rows = rows.map(r => (r.keys.some(k => gone.has(k)) ? { ...r, keys: r.keys.filter(k => !gone.has(k)) } : r));
      entries = null;
      version++;
    },
  };
}
export type CatalogService = ReturnType<typeof createCatalogService>;
