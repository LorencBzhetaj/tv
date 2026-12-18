// Package 3B requirement 3: the provider registry. LORI Manager keeps it (activation, deactivation,
// revocation, written basis, exact origins); it reaches the TV signed, like the catalog and the lineup.
// The TV applies it within Tizen's signed network boundary: a provider runs only when every origin it
// needs is already in this package's approved origins. A newer registry can switch a provider off or
// revoke it at once; it can never widen what the package may contact (that needs a new signed build,
// package 4's one-command update). Shared with the Manager (Node loads this file with type stripping):
// keep it dependency-free.

export const PROVIDER_KINDS = Object.freeze(['addon', 'm3u', 'xtream', 'jellyfin', 'catalog', 'live']);
export type ProviderKind = 'addon' | 'm3u' | 'xtream' | 'jellyfin' | 'catalog' | 'live';
/** Why LORI may use this provider (plan D1). Without one of these a provider cannot be active. */
export const PROVIDER_BASES = Object.freeze(['official-api', 'contract', 'written-permission', 'owner-entitled', 'open-licence']);
export type ProviderBasis = 'official-api' | 'contract' | 'written-permission' | 'owner-entitled' | 'open-licence';
export type ProviderStatus = 'active' | 'disabled' | 'revoked';
export interface RegistryProvider {
  id: string; kind: ProviderKind; name: string; status: ProviderStatus; basis: ProviderBasis; basisRef: string;
  apiOrigins: string[]; mediaOrigins: string[]; contentTypes: Array<'movie' | 'series' | 'live'>; updatedAt: string;
}
export interface ProviderRegistry { schemaVersion: 1; kind: 'lori-provider-registry'; sequence: number; generatedAt: string; providers: RegistryProvider[] }
export const REGISTRY_LIMITS = Object.freeze({ providers: 100, origins: 20, name: 80, basisRef: 200 });

const ID = /^[a-z0-9][a-z0-9._-]{2,63}$/;
const ISO = /^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d(\.\d{1,3})?Z$/;
const plain = (v: unknown): v is Record<string, unknown> => !!v && typeof v === 'object' && !Array.isArray(v);
/** An exact https origin (no path, credentials, query or fragment; no IP-literal private hosts). */
export function exactOrigin(v: unknown): string | null {
  if (typeof v !== 'string' || v.length > 200) return null;
  let u: URL; try { u = new URL(v); } catch { return null; }
  if (u.protocol !== 'https:' || u.username || u.password || u.search || u.hash || (u.pathname !== '/' && u.pathname !== '') || u.origin !== v.replace(/\/$/, '')) return null;
  if (/^(localhost|127\.|10\.|192\.168\.|169\.254\.|\[)/i.test(u.hostname) || /^172\.(1[6-9]|2\d|3[01])\./.test(u.hostname)) return null;
  return u.origin;
}
const text = (v: unknown, max: number) => (typeof v === 'string' ? v.replace(/[\u0000-\u001f\u007f<>]/g, '').trim().slice(0, max) : '');

/** One entry; returns the reasons it is refused (empty: valid). */
export function providerProblems(p: unknown): string[] {
  const r: string[] = [];
  if (!plain(p)) return ['ENTRY'];
  if (typeof p.id !== 'string' || !ID.test(p.id)) r.push('ID');
  if (!PROVIDER_KINDS.includes(p.kind as string)) r.push('KIND');
  if (!text(p.name, REGISTRY_LIMITS.name)) r.push('NAME');
  if (!['active', 'disabled', 'revoked'].includes(p.status as string)) r.push('STATUS');
  if (!PROVIDER_BASES.includes(p.basis as string)) r.push('BASIS');
  if (!text(p.basisRef, REGISTRY_LIMITS.basisRef)) r.push('BASIS_REF');
  for (const k of ['apiOrigins', 'mediaOrigins'] as const) {
    const list = p[k];
    if (!Array.isArray(list) || list.length > REGISTRY_LIMITS.origins || !list.every(o => exactOrigin(o) === o)) r.push(k === 'apiOrigins' ? 'API_ORIGINS' : 'MEDIA_ORIGINS');
  }
  if (!Array.isArray(p.contentTypes) || !p.contentTypes.length || !p.contentTypes.every(t => t === 'movie' || t === 'series' || t === 'live')) r.push('CONTENT_TYPES');
  if (typeof p.updatedAt !== 'string' || !ISO.test(p.updatedAt)) r.push('UPDATED_AT');
  return r;
}

/** The whole document (already signature-checked by the caller). Any invalid entry rejects the document. */
export function parseRegistry(doc: unknown): { ok: true; registry: ProviderRegistry } | { ok: false; reason: string } {
  if (!plain(doc) || doc.schemaVersion !== 1 || doc.kind !== 'lori-provider-registry' || !Number.isSafeInteger(doc.sequence) || (doc.sequence as number) < 1
    || typeof doc.generatedAt !== 'string' || !ISO.test(doc.generatedAt) || !Array.isArray(doc.providers)) return { ok: false, reason: 'REGISTRY_INVALID' };
  if (doc.providers.length > REGISTRY_LIMITS.providers) return { ok: false, reason: 'REGISTRY_TOO_LARGE' };
  const ids = new Set<string>();
  for (const p of doc.providers) {
    const bad = providerProblems(p); if (bad.length) return { ok: false, reason: `PROVIDER_${bad[0]}` };
    const id = (p as { id: string }).id; if (ids.has(id)) return { ok: false, reason: 'PROVIDER_DUPLICATE' }; ids.add(id);
  }
  return { ok: true, registry: doc as unknown as ProviderRegistry };
}

/** A newer registry replaces an older one; an older or equal sequence is ignored (no rollback by replay). */
export function newer(current: ProviderRegistry | null, next: ProviderRegistry): boolean { return !current || next.sequence > current.sequence; }

export type ProviderDecision = 'run' | 'disabled' | 'revoked' | 'not-in-build';
/**
 * What the TV does with each provider: run it only when it is active and every origin it needs is in this
 * package's approved origins (Tizen's signed boundary). Revoked ids must be removed everywhere they ran.
 */
export function applyRegistry(r: ProviderRegistry, build: { apiOrigins: ReadonlySet<string>; mediaOrigins: ReadonlySet<string> }): Array<{ id: string; kind: ProviderKind; decision: ProviderDecision; missing: string[] }> {
  return r.providers.map(p => {
    if (p.status === 'revoked') return { id: p.id, kind: p.kind, decision: 'revoked' as const, missing: [] };
    if (p.status === 'disabled') return { id: p.id, kind: p.kind, decision: 'disabled' as const, missing: [] };
    const missing = [...p.apiOrigins.filter(o => !build.apiOrigins.has(o)), ...p.mediaOrigins.filter(o => !build.mediaOrigins.has(o))];
    return { id: p.id, kind: p.kind, decision: missing.length ? 'not-in-build' as const : 'run' as const, missing };
  });
}

/** The origins a package must list before these providers can run (input for package 4's update). */
export function originsNeeded(r: ProviderRegistry): { api: string[]; media: string[] } {
  const live = r.providers.filter(p => p.status === 'active');
  return { api: [...new Set(live.flatMap(p => p.apiOrigins))].sort(), media: [...new Set(live.flatMap(p => p.mediaOrigins))].sort() };
}

export interface ProviderHealthInput { providerId: string; ok: number; failed: number; lastFailureClass: string | null; lastAt: string | null }
/** Health summary per provider for the Manager and Settings: healthy, degraded (≥ 1 in 3 failed) or failing (no success). */
export function healthSummary(list: readonly ProviderHealthInput[]): Array<ProviderHealthInput & { state: 'healthy' | 'degraded' | 'failing' | 'unknown' }> {
  return list.map(h => ({ ...h, state: h.ok + h.failed === 0 ? 'unknown' : h.ok === 0 ? 'failing' : h.failed * 3 >= h.ok + h.failed ? 'degraded' : 'healthy' }));
}
