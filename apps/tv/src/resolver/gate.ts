// Play-time eligibility gate (Final-Spec-03 §7 step 2). Lane A defers to the Content Engine's
// sourceDecision; Lane B applies the DEC-04/DEC-26 user-lane rules, including the DEC-32 kill
// switch and the no-cross-lane-revival rule. A denied source is never attempted.
import type { Candidate, MediaFormat } from '../providers/contracts';
import { mediaUrlAllowed } from '../addons/stream-filter';

export interface UserSourceState { enabled: boolean; approvedOrigins: ReadonlySet<string>; allowPrivateHttp: boolean }
export interface GateContext {
  laneA(catalogSourceId: string): { eligible: boolean; reasons: string[] };
  userSource(providerId: string): UserSourceState | null;
  credentialAvailable(ref: string): boolean;
  /** Last verified control (persisted; enforced offline). */
  userAddonsAllowed: boolean;
  /** Canonical URLs and stable ids of revoked or denied Lane A sources. */
  revoked: { urls: ReadonlySet<string>; stableIds: ReadonlySet<string> };
  /** ISO 3166-1 alpha-3, lowercase, or null when unknown (fails closed for whitelisted streams). */
  countryAlpha3: string | null;
  /** Formats with Samsung profile evidence. MOV/MKV/TS are absent until hardware tests pass. */
  formats: ReadonlySet<MediaFormat>;
}
export type GateResult = { ok: true } | { ok: false; reason: string };

function canonical(url: string): string { try { return new URL(url).href; } catch { return url; } }

export function gateCandidate(c: Candidate, ctx: GateContext): GateResult {
  if (!ctx.formats.has(c.format)) return { ok: false, reason: 'FORMAT_UNSUPPORTED' };
  if (c.countryWhitelist && (!ctx.countryAlpha3 || !c.countryWhitelist.includes(ctx.countryAlpha3))) return { ok: false, reason: 'TERRITORY' };
  if (c.lane === 'catalog') {
    if (!c.catalogSourceId) return { ok: false, reason: 'NO_CATALOG_SOURCE' };
    const d = ctx.laneA(c.catalogSourceId);
    return d.eligible ? { ok: true } : { ok: false, reason: d.reasons[0] ?? 'INELIGIBLE' };
  }
  if (c.providerId.startsWith('addon:') && !ctx.userAddonsAllowed) return { ok: false, reason: 'USER_ADDONS_DISABLED' };
  const source = ctx.userSource(c.providerId);
  if (!source) return { ok: false, reason: 'SOURCE_UNKNOWN' };
  if (!source.enabled) return { ok: false, reason: 'SOURCE_DISABLED' };
  const denied = mediaUrlAllowed(c.url, { approvedMediaOrigins: source.approvedOrigins, allowPrivateHttp: source.allowPrivateHttp });
  if (denied) return { ok: false, reason: denied };
  if (c.credentialRef && !ctx.credentialAvailable(c.credentialRef)) return { ok: false, reason: 'CREDENTIAL_MISSING' };
  if (ctx.revoked.urls.has(canonical(c.url)) || ctx.revoked.stableIds.has(c.stableSourceId)) return { ok: false, reason: 'CROSS_LANE_REVOKED' };
  return { ok: true };
}
