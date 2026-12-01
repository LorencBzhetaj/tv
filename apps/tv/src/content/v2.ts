// Canonical schema v2 extension (Final-Spec-03 §4.1). Additive: a v2 catalog is a validated v1
// CatalogData plus these collections, so every v1 rule, signature and test stays unchanged.
import type { CatalogData } from './model.js';
import { publicHttps, timestamp } from './validation.js';
import { isWorkKey, parseWorkKey, type WorkKey } from '../identity/work-key';

export interface ExternalIds { tmdb: number | null; imdb: string | null }
export interface WorkIdentity { recordId: string; recordKind: 'ContentItem' | 'Series' | 'Episode' | 'Channel'; workKey: WorkKey; externalIds: ExternalIds }
export interface MediaMeta {
  recordId: string; releaseDate: string | null; runtimeMs: number | null;
  rating: { source: 'tmdb'; value: number; votes: number } | null; originalLanguage: string | null; castIds: string[];
}
export interface Person { id: string; externalIds: { tmdb: number | null }; names: Record<string, string>; profileArtworkId: string | null }
export interface Credit { workKey: WorkKey; personId: string; role: 'cast' | 'director'; character: string | null; order: number }
export interface SubtitleRef { language: string; format: 'webvtt' | 'srt' | 'ttml'; url: string; default: boolean }
export interface SourceProfile {
  sourceId: string; stableSourceId: string; audioLanguages: string[]; subtitles: SubtitleRef[];
  qualityLabel: string | null; refresh: 'static' | 'resolve-again'; origin: string;
}
export interface HandoffTarget {
  workKey: WorkKey; appId: string; appName: string; payloadKind: 'launch' | 'app-control';
  regions: string[]; offerType: 'free' | 'subscription' | 'rent' | 'buy'; sourceRef: string;
}
export interface CatalogExtensionV2 {
  schemaVersion: 2; WorkIdentity: WorkIdentity[]; MediaMeta: MediaMeta[]; Person: Person[];
  Credit: Credit[]; SourceProfile: SourceProfile[]; HandoffTarget: HandoffTarget[];
}
/** DEC-32: carried by CatalogControl v2. Missing means allowed (feature-level default). */
export interface ControlExtensionV2 { schemaVersion: 2; userAddonsAllowed: boolean }

export const V2_LIMITS = Object.freeze({ people: 5000, credits: 20000, castPerWork: 20, subtitlesPerSource: 16, handoffs: 5000 });
const ID = /^[A-Za-z0-9][A-Za-z0-9:._~-]{0,191}$/;
const LANG = /^[a-z]{2,3}(-[A-Za-z0-9]{2,8})*$/;
const IMDB = /^tt\d{5,10}$/;
const APP_ID = /^[A-Za-z0-9]{10}\.[A-Za-z0-9_-]{1,64}$/;
const isText = (v: unknown, max = 512): v is string => typeof v === 'string' && v.length > 0 && v.length <= max && !/[\x00-\x1f]/.test(v);
const plain = (v: unknown): v is Record<string, unknown> => !!v && typeof v === 'object' && Object.getPrototypeOf(v) === Object.prototype;

export type V2Result = { ok: true; value: CatalogExtensionV2 } | { ok: false; reasons: string[] };

export function emptyExtension(): CatalogExtensionV2 {
  return { schemaVersion: 2, WorkIdentity: [], MediaMeta: [], Person: [], Credit: [], SourceProfile: [], HandoffTarget: [] };
}

/** Validates a v2 extension against an already-validated v1 catalog. Untrusted input. */
export function validateExtension(input: unknown, base: CatalogData): V2Result {
  const reasons: string[] = [];
  if (!plain(input) || input.schemaVersion !== 2) return { ok: false, reasons: ['UNSUPPORTED_SCHEMA'] };
  const arrays = ['WorkIdentity', 'MediaMeta', 'Person', 'Credit', 'SourceProfile', 'HandoffTarget'] as const;
  for (const name of arrays) if (!Array.isArray(input[name])) reasons.push(`MISSING_${name}`);
  if (reasons.length) return { ok: false, reasons };
  const ext = input as unknown as CatalogExtensionV2;
  const records = new Map<string, string>();
  for (const kind of ['ContentItem', 'Series', 'Episode', 'Channel'] as const) for (const r of base[kind]) records.set(r.id, kind);
  const sources = new Set(base.PlaybackSource.map(s => s.id));
  const keys = new Set<WorkKey>();

  const seenRecords = new Set<string>();
  for (const w of ext.WorkIdentity) {
    if (!plain(w) || !isText(w.recordId, 192) || records.get(w.recordId) !== w.recordKind) { reasons.push('IDENTITY_RECORD'); continue; }
    if (seenRecords.has(w.recordId)) reasons.push('IDENTITY_DUPLICATE'); seenRecords.add(w.recordId);
    const parsed = parseWorkKey(w.workKey);
    const expectedKind = { ContentItem: ['movie', 'episode'], Series: ['series'], Episode: ['episode'], Channel: ['channel'] }[w.recordKind];
    if (!parsed || !expectedKind.includes(parsed.kind)) { reasons.push('IDENTITY_WORKKEY'); continue; }
    const ids = w.externalIds;
    if (!plain(ids) || !(ids.tmdb === null || (Number.isSafeInteger(ids.tmdb) && ids.tmdb > 0)) || !(ids.imdb === null || (typeof ids.imdb === 'string' && IMDB.test(ids.imdb)))) reasons.push('IDENTITY_EXTERNAL_IDS');
    else if (parsed.scheme === 'tmdb' && parsed.kind !== 'episode' && String(ids.tmdb) !== parsed.parts[0]) reasons.push('IDENTITY_TMDB_MISMATCH');
    keys.add(w.workKey);
  }
  for (const m of ext.MediaMeta) {
    if (!plain(m) || !records.has(m.recordId)) { reasons.push('META_RECORD'); continue; }
    if (m.releaseDate !== null && !/^\d{4}-\d{2}-\d{2}$/.test(String(m.releaseDate))) reasons.push('META_DATE');
    if (m.runtimeMs !== null && !(Number.isSafeInteger(m.runtimeMs) && m.runtimeMs > 0 && m.runtimeMs < 86400000)) reasons.push('META_RUNTIME');
    if (m.rating !== null && !(plain(m.rating) && m.rating.source === 'tmdb' && typeof m.rating.value === 'number' && m.rating.value >= 0 && m.rating.value <= 10 && Number.isSafeInteger(m.rating.votes) && m.rating.votes >= 0)) reasons.push('META_RATING');
    if (m.originalLanguage !== null && !LANG.test(String(m.originalLanguage))) reasons.push('META_LANGUAGE');
    if (!Array.isArray(m.castIds) || m.castIds.length > V2_LIMITS.castPerWork || !m.castIds.every(id => typeof id === 'string' && ID.test(id))) reasons.push('META_CAST');
  }
  if (ext.Person.length > V2_LIMITS.people) reasons.push('PEOPLE_LIMIT');
  const people = new Set<string>();
  for (const p of ext.Person) {
    if (!plain(p) || typeof p.id !== 'string' || !ID.test(p.id) || people.has(p.id)) { reasons.push('PERSON_ID'); continue; }
    people.add(p.id);
    if (!plain(p.names) || !Object.keys(p.names).length || !Object.entries(p.names).every(([l, n]) => LANG.test(l) && isText(n, 200))) reasons.push('PERSON_NAMES');
  }
  if (ext.Credit.length > V2_LIMITS.credits) reasons.push('CREDIT_LIMIT');
  for (const c of ext.Credit) {
    if (!plain(c) || !isWorkKey(c.workKey) || !keys.has(c.workKey) || !people.has(c.personId) || !['cast', 'director'].includes(c.role) || !Number.isSafeInteger(c.order) || c.order < 0) reasons.push('CREDIT');
  }
  const stable = new Set<string>();
  for (const s of ext.SourceProfile) {
    if (!plain(s) || !sources.has(s.sourceId)) { reasons.push('PROFILE_SOURCE'); continue; }
    if (typeof s.stableSourceId !== 'string' || !ID.test(s.stableSourceId) || stable.has(s.stableSourceId)) reasons.push('PROFILE_STABLE_ID');
    stable.add(s.stableSourceId);
    if (!Array.isArray(s.audioLanguages) || !s.audioLanguages.every(l => LANG.test(l))) reasons.push('PROFILE_AUDIO');
    if (!Array.isArray(s.subtitles) || s.subtitles.length > V2_LIMITS.subtitlesPerSource ||
      !s.subtitles.every(x => plain(x) && LANG.test(String(x.language)) && ['webvtt', 'srt', 'ttml'].includes(x.format) && publicHttps(x.url) && typeof x.default === 'boolean')) reasons.push('PROFILE_SUBTITLES');
    if (!['static', 'resolve-again'].includes(s.refresh)) reasons.push('PROFILE_REFRESH');
    if (!(s.origin === 'native' || /^addon:[A-Za-z0-9._-]{1,64}$/.test(String(s.origin)))) reasons.push('PROFILE_ORIGIN');
  }
  if (ext.HandoffTarget.length > V2_LIMITS.handoffs) reasons.push('HANDOFF_LIMIT');
  for (const h of ext.HandoffTarget) {
    if (!plain(h) || !isWorkKey(h.workKey) || !APP_ID.test(String(h.appId)) || !isText(h.appName, 80) || !['launch', 'app-control'].includes(h.payloadKind) ||
      !Array.isArray(h.regions) || !h.regions.every(r => /^[A-Z]{2}$/.test(r)) || !['free', 'subscription', 'rent', 'buy'].includes(h.offerType) || !isText(h.sourceRef, 192)) reasons.push('HANDOFF');
  }
  return reasons.length ? { ok: false, reasons: [...new Set(reasons)] } : { ok: true, value: ext };
}

export function validateControlExtension(input: unknown): { ok: true; value: ControlExtensionV2 } | { ok: false; reasons: string[] } {
  if (!plain(input) || input.schemaVersion !== 2 || typeof input.userAddonsAllowed !== 'boolean' || Object.keys(input).length !== 2) return { ok: false, reasons: ['CONTROL_V2'] };
  return { ok: true, value: { schemaVersion: 2, userAddonsAllowed: input.userAddonsAllowed } };
}

export function workKeyIndex(ext: CatalogExtensionV2): Map<string, WorkKey> {
  return new Map(ext.WorkIdentity.map(w => [w.recordId, w.workKey]));
}
export const isIsoDate = (v: unknown): boolean => timestamp(v);
