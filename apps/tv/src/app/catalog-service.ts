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
import { movieKey, providerWorkKey, type WorkKey } from '../identity/work-key';
import { createSearchIndex } from '../search/index';
import { verifyPublication } from '../content/catalog-trust';
import type { DiscoveryRow, WorkExtras } from '../content/tmdb-part';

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
export interface CatalogPart { id: string; entries: CatalogEntry[]; candidates: Map<WorkKey, Candidate[]>; report: string[]; attribution?: string[];
  /** Metadata-only discovery rows and extra details (TMDB). Never affect availability. */
  rows?: DiscoveryRow[]; extras?: Map<WorkKey, WorkExtras> }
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
  try {
    const manifest = await client.manifest();
    for (const cat of manifest.catalogs.filter(c => c.type === 'movie')) {
      for (const preview of await client.catalog('movie', cat.id)) {
        const detail = await client.meta('movie', preview.id).catch(() => null);
        const raw = (() => { try { const j = JSON.parse(bundle.files[`meta/movie/${encodeURIComponent(preview.id)}.json`] ?? 'null'); return plain(j) && plain(j.meta) ? j.meta : {}; } catch { return {}; } })();
        const tmdb = Number(raw.moviedb_id);
        const workKey = Number.isSafeInteger(tmdb) && tmdb > 0 ? movieKey(tmdb) : providerWorkKey('movie', verified.addonId, preview.id.replace(/:/g, '~'));
        const list: Candidate[] = [];
        if (await client.supports('stream', 'movie', preview.id)) {
          for (const s of await client.streams('movie', preview.id).catch(() => [])) {
            const r = filterStream(s, { addonId: verified.addonId, lane: 'catalog', workKey, kind: 'vod', approvedMediaOrigins: trust.approvedMediaOrigins, approvedSubtitleOrigins: new Set(), allowPrivateHttp: false });
            if ('accept' in r && r.accept && revoked.has(r.candidate.stableSourceId)) report.push(`${preview.id}: REVOKED`);
            else if ('accept' in r && r.accept) list.push({ ...r.candidate, catalogSourceId: r.candidate.stableSourceId });
            else if ('accept' in r) report.push(`${preview.id}: ${r.reason}`);
          }
        }
        if (list.length) candidates.set(workKey, list);
        const year = Number((preview.releaseInfo ?? '').slice(0, 4));
        entries.push({ workKey, kind: 'movie', title: preview.name, titles: { en: preview.name }, aliases: [], description: detail?.description ?? '',
          year: Number.isInteger(year) && year > 1800 ? year : null, genres: detail?.genres ?? preview.genres, people: detail?.cast ?? [],
          posterUrl: null, rating: null, availability: list.length ? 'playable' : 'unavailable', sourceCount: list.length,
          lanes: list.length ? ['catalog'] : [], offers: [], series: null });
      }
    }
  } catch (error) { return { ok: false, reason: `PARSE:${String((error as Error).message ?? error)}` }; }
  return { ok: true, part: { id: verified.addonId, entries, candidates, report, attribution: verified.attribution } };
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

export function createCatalogService(parts: readonly CatalogPart[], offers: readonly HandoffOffer[] = []) {
  const byKey = new Map<WorkKey, CatalogEntry>();
  const candidates = new Map<WorkKey, Candidate[]>();
  /** Metadata fills gaps only; it never changes availability, sources or the title a source part set. */
  const fill = (prev: CatalogEntry, e: CatalogEntry): boolean => {
    let changed = false;
    if (prev.posterUrl === null && e.posterUrl !== null) { prev.posterUrl = e.posterUrl; changed = true; }
    if (prev.year === null && e.year !== null) { prev.year = e.year; changed = true; }
    if (prev.rating === null && e.rating !== null) { prev.rating = e.rating; changed = true; }
    if (!prev.description && e.description) { prev.description = e.description; changed = true; }
    if (!prev.genres.length && e.genres.length) { prev.genres = e.genres; changed = true; }
    if (!prev.people.length && e.people.length) { prev.people = e.people; changed = true; }
    return changed;
  };
  for (const p of parts) {
    for (const e of p.entries) {
      const prev = byKey.get(e.workKey);
      if (!prev) byKey.set(e.workKey, { ...e });
      else {
        if (e.availability === 'playable') { prev.availability = 'playable'; prev.sourceCount += e.sourceCount; prev.lanes = ['catalog']; }
        fill(prev, e);
      }
    }
    for (const [k, list] of p.candidates) candidates.set(k, [...(candidates.get(k) ?? []), ...list]);
  }
  for (const o of offers) { const e = byKey.get(o.workKey); if (e) { e.offers.push(o); if (e.availability !== 'playable') e.availability = 'handoff'; } }
  const extras = new Map<WorkKey, WorkExtras>();
  let rows: DiscoveryRow[] = [];
  for (const p of parts) { for (const [k, x] of p.extras ?? []) if (!extras.has(k)) extras.set(k, x); rows.push(...(p.rows ?? [])); }
  const sorted = () => [...byKey.values()].sort((a, b) => a.title.localeCompare(b.title, 'en') || a.workKey.localeCompare(b.workKey, 'en'));
  let entries = sorted(), index = createSearchIndex(entries), version = 0;
  const laneA = new Set([...candidates.values()].flat().map(c => c.catalogSourceId).filter((x): x is string => !!x));
  return {
    get entries() { return entries; },
    episodes: [] as EpisodeRef[],
    get index() { return index; },
    get: (k: WorkKey) => byKey.get(k),
    candidates: (k: WorkKey) => [...(candidates.get(k) ?? [])],
    /** Lane A play-time decision: only sources that arrived through a verified catalog part. */
    laneA: (catalogSourceId: string) => (laneA.has(catalogSourceId) ? { eligible: true, reasons: [] } : { eligible: false, reasons: ['NOT_IN_VERIFIED_CATALOG'] }),
    reports: parts.flatMap(p => p.report),
    /** Discovery rails (trending, popular, top rated): metadata only. */
    get discovery() { return rows; },
    extras: (k: WorkKey) => extras.get(k) ?? null,
    /** Certification for the kids filter (fail closed when unknown). */
    certification: (k: WorkKey) => extras.get(k)?.certification?.rating ?? null,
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
      let changed = false;
      for (const e of part.entries) {
        const prev = byKey.get(e.workKey);
        if (prev) { if (fill(prev, e)) changed = true; continue; }
        byKey.set(e.workKey, { ...e, availability: 'unavailable', sourceCount: 0, lanes: [], offers: [] }); changed = true;
      }
      for (const [k, x] of part.extras ?? []) if (byKey.has(k) && extras.get(k) !== x) { extras.set(k, x); changed = true; }
      for (const r of part.rows ?? []) { rows = [...rows.filter(x => x.id !== r.id), { id: r.id, keys: r.keys.filter(k => byKey.has(k)) }]; changed = true; }
      if (changed) { entries = sorted(); index = createSearchIndex(entries); version++; }
      return changed;
    },
  };
}
export type CatalogService = ReturnType<typeof createCatalogService>;
