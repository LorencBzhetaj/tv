// Modular provider engine (Final-Spec-03 §5.1): capability-split contracts. Adapter output is
// untrusted; an adapter never approves rights or widens origins. Lane A = signed catalog,
// Lane B = device-local user sources, Lane C = official-app handoff.
import type { WorkKey } from '../identity/work-key';
import { parseWorkKey } from '../identity/work-key';
import type { SubtitleRef } from '../content/v2';

export type Capability = 'catalog' | 'search' | 'metadata' | 'resolve' | 'subtitles' | 'epg' | 'health' | 'handoff';
export type ContentType = 'movie' | 'series' | 'episode' | 'channel';
export type Lane = 'catalog' | 'user' | 'handoff';
export type MediaFormat = 'hls' | 'mp4' | 'ts';

export interface ProviderDescriptor {
  id: string; lane: Lane; kind: 'native' | 'addon';
  contentTypes: ContentType[]; capabilities: Capability[]; formats: MediaFormat[];
  auth: 'none' | 'user-credential' | 'user-token'; idTriggers: Array<'tmdb' | 'imdb' | 'provider'>;
  origins: { api: string[]; media: string[]; artwork: string[]; subtitles: string[] };
}

/** A playable candidate before gating. `credentialRef` is a handle, never a secret. */
export interface Candidate {
  stableSourceId: string; workKey: WorkKey; providerId: string; lane: 'catalog' | 'user';
  name: string; url: string; format: MediaFormat; kind: 'vod' | 'live';
  qualityLabel: string | null; groupLabel: string | null; audioLanguages: string[]; subtitles: SubtitleRef[];
  refresh: 'static' | 'resolve-again'; credentialRef: string | null; countryWhitelist: string[] | null;
  /** The address has no media extension: it plays only if the media check confirms a valid HLS playlist (W6). */
  formatProbe?: boolean;
  /** What tells two files apart when their addresses share one path; default: the address without its query. */
  upstream?: string;
  /** The server repackages or converts this file: tried after an equal file that plays as it is. */
  converted?: boolean;
  /** A converted stream carries one audio track, the first here. Another one needs a new stream from the server. */
  audioChoices?: Array<{ index: number; label: string }>;
  /** Frees what the server started for this stream. Never throws. */
  release?: () => void;
  /** Lane A only: the catalog PlaybackSource id that `sourceDecision` evaluates. */
  catalogSourceId: string | null;
}
export interface HandoffOffer { workKey: WorkKey; appName: string; appId: string | null; url: string | null; offerType: 'free' | 'subscription' | 'rent' | 'buy' | 'unknown'; sourceRef: string }

export interface AdapterContext { signal: AbortSignal; now: string }
export interface ProviderAdapter {
  catalog?(type: ContentType, id: string, extra: Record<string, string>, ctx: AdapterContext): Promise<unknown>;
  search?(query: string, ctx: AdapterContext): Promise<unknown>;
  metadata?(workKey: WorkKey, ctx: AdapterContext): Promise<unknown>;
  resolve?(workKey: WorkKey, ctx: AdapterContext): Promise<Candidate[]>;
  subtitles?(candidate: Candidate, ctx: AdapterContext): Promise<SubtitleRef[]>;
  epg?(ctx: AdapterContext): Promise<unknown>;
  health?(ctx: AdapterContext): Promise<{ ok: boolean; reason: string }>;
  offers?(workKey: WorkKey, ctx: AdapterContext): Promise<HandoffOffer[]>;
}
const METHOD: Record<Capability, keyof ProviderAdapter> = { catalog: 'catalog', search: 'search', metadata: 'metadata', resolve: 'resolve', subtitles: 'subtitles', epg: 'epg', health: 'health', handoff: 'offers' };

/** Provider ids; user add-ons are `addon:<id>` so the gate's kill switch recognises every candidate they return. */
const ID = /^(addon:)?[A-Za-z0-9][A-Za-z0-9._-]{0,63}$/;
const PRIVATE_HOST = /^(10\.\d{1,3}\.\d{1,3}\.\d{1,3}|192\.168\.\d{1,3}\.\d{1,3}|172\.(1[6-9]|2\d|3[01])\.\d{1,3}\.\d{1,3}|[a-z0-9-]{1,63}\.local)$/i;

/** Canonical origin: https for any public host; http only for private hosts in Lane B. */
export function canonicalOrigin(value: string, allowPrivateHttp: boolean): boolean {
  let u: URL;
  try { u = new URL(value); } catch { return false; }
  if (u.username || u.password || u.pathname !== '/' || u.search || u.hash || u.origin !== value) return false;
  if (u.protocol === 'https:') return true;
  return allowPrivateHttp && u.protocol === 'http:' && PRIVATE_HOST.test(u.hostname);
}

export function validateDescriptor(input: unknown): { ok: true; value: ProviderDescriptor } | { ok: false; reasons: string[] } {
  const r: string[] = [];
  const d = input as ProviderDescriptor;
  const set = <T>(xs: unknown, allowed: readonly T[]) => Array.isArray(xs) && xs.length > 0 && xs.every(x => allowed.includes(x as T)) && new Set(xs).size === xs.length;
  if (!d || typeof d !== 'object') return { ok: false, reasons: ['DESCRIPTOR'] };
  if (!ID.test(String(d.id))) r.push('ID');
  if (!['catalog', 'user', 'handoff'].includes(d.lane)) r.push('LANE');
  if (!['native', 'addon'].includes(d.kind)) r.push('KIND');
  if (!set(d.contentTypes, ['movie', 'series', 'episode', 'channel'] as const)) r.push('CONTENT_TYPES');
  if (!set(d.capabilities, Object.keys(METHOD) as Capability[])) r.push('CAPABILITIES');
  if (!(Array.isArray(d.formats) && d.formats.every(f => ['hls', 'mp4', 'ts'].includes(f)))) r.push('FORMATS');
  if (!['none', 'user-credential', 'user-token'].includes(d.auth)) r.push('AUTH');
  if (d.lane === 'catalog' && d.auth !== 'none') r.push('CATALOG_SECRETS_FORBIDDEN');
  if (!(Array.isArray(d.idTriggers) && d.idTriggers.every(t => ['tmdb', 'imdb', 'provider'].includes(t)))) r.push('ID_TRIGGERS');
  const o = d.origins;
  if (!o || !['api', 'media', 'artwork', 'subtitles'].every(k => Array.isArray((o as unknown as Record<string, unknown>)[k]) && ((o as unknown as Record<string, string[]>)[k] ?? []).every(x => canonicalOrigin(x, d.lane === 'user')))) r.push('ORIGINS');
  return r.length ? { ok: false, reasons: r } : { ok: true, value: d };
}

export class ProviderEngine {
  #entries = new Map<string, { descriptor: ProviderDescriptor; adapter: ProviderAdapter }>();
  /** Rejects an adapter whose declaration or methods differ from the configured record (AC-PRV-1, AC-LANE-3). */
  register(descriptor: ProviderDescriptor, adapter: ProviderAdapter, configured: ProviderDescriptor): void {
    const v = validateDescriptor(descriptor);
    if (!v.ok) throw new Error(`DESCRIPTOR_INVALID:${v.reasons.join(',')}`);
    if (JSON.stringify(normal(descriptor)) !== JSON.stringify(normal(configured))) throw new Error('DESCRIPTOR_MISMATCH');
    for (const cap of descriptor.capabilities) if (typeof adapter[METHOD[cap]] !== 'function') throw new Error(`CAPABILITY_NOT_IMPLEMENTED:${cap}`);
    if (this.#entries.has(descriptor.id)) throw new Error('DUPLICATE_PROVIDER');
    // Keep an independent policy snapshot. Callers retain their own mutable configuration.
    const policy = normal(descriptor);
    for (const list of [policy.contentTypes, policy.capabilities, policy.formats, policy.idTriggers, ...Object.values(policy.origins)]) Object.freeze(list);
    Object.freeze(policy.origins);
    Object.freeze(policy);
    this.#entries.set(policy.id, Object.freeze({ descriptor: policy, adapter }));
  }
  unregister(id: string): void { this.#entries.delete(id); }
  get(id: string) { return this.#entries.get(id); }
  /** Providers able to resolve this WorkKey's scheme for its content type. */
  resolvers(workKey: WorkKey): Array<{ descriptor: ProviderDescriptor; adapter: ProviderAdapter }> {
    const parsed = parseWorkKey(workKey);
    if (!parsed) return [];
    const scheme = parsed.scheme === 'tmdb' ? 'tmdb' : 'provider';
    return [...this.#entries.values()].filter(e => e.descriptor.capabilities.includes('resolve') && e.descriptor.contentTypes.includes(parsed.kind) &&
      (e.descriptor.idTriggers.includes(scheme) || (scheme === 'tmdb' && e.descriptor.idTriggers.includes('imdb'))))
      .sort((a, b) => a.descriptor.id.localeCompare(b.descriptor.id, 'en'));
  }
  withCapability(cap: Capability) { return [...this.#entries.values()].filter(e => e.descriptor.capabilities.includes(cap)); }
}
function normal(d: ProviderDescriptor) {
  const s = <T extends string>(xs: T[]) => [...xs].sort();
  return { ...d, contentTypes: s(d.contentTypes), capabilities: s(d.capabilities), formats: s(d.formats), idTriggers: s(d.idTriggers),
    origins: { api: s(d.origins.api), media: s(d.origins.media), artwork: s(d.origins.artwork), subtitles: s(d.origins.subtitles) } };
}
