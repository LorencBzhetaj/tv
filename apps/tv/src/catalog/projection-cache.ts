// Cached eligible projection (fixes Audit 01 N4: reprojection on every read). The cache is valid
// for the same data, registry and context inputs until `now` crosses the next timestamp found in
// the catalog (expiry, review, start or programme boundary), at which point it is recomputed.
import type { CatalogData, EvaluationContext } from '../content/model.js';
import type { ProviderRegistry } from '../content/registry.js';
import { eligibleProjection } from '../content/eligibility.js';

function boundaries(data: CatalogData): number[] {
  const out: number[] = [];
  const visit = (value: unknown, key: string) => {
    if (typeof value === 'string' && /(At|Until|UTC)$/.test(key)) {
      const t = Date.parse(value);
      if (Number.isFinite(t)) {
        out.push(t);
        // Programmes enter the projection 48 h before they start (eligibility.ts window).
        if (key === 'startsAtUTC') out.push(t - 172800000);
      }
    }
    else if (Array.isArray(value)) for (const item of value) visit(item, key);
    else if (value && typeof value === 'object') for (const [k, v] of Object.entries(value)) visit(v, k);
  };
  visit(data, '');
  return out.sort((a, b) => a - b);
}

export function createProjectionCache(project: typeof eligibleProjection = eligibleProjection) {
  let cached: { data: CatalogData; registry: ProviderRegistry; key: string; from: number; validUntil: number; value: CatalogData } | null = null;
  let computations = 0;
  const contextKey = (c: EvaluationContext) => JSON.stringify([c.trustedTime, c.country, c.testOnly, [...c.revokedProviderIds].sort(), [...c.revokedSourceIds].sort()]);
  return {
    get(data: CatalogData, registry: ProviderRegistry, context: EvaluationContext): CatalogData {
      const now = Date.parse(context.now);
      const key = contextKey(context);
      // A clock that moved backwards, or across a boundary, recomputes; time never reuses a stale answer.
      if (cached && cached.data === data && cached.registry === registry && cached.key === key && now >= cached.from && now < cached.validUntil) return cached.value;
      const value = project(data, registry, context);
      computations++;
      const all = boundaries(data);
      const next = all.find(t => t > now) ?? Number.POSITIVE_INFINITY;
      const previous = [...all].reverse().find(t => t <= now) ?? Number.NEGATIVE_INFINITY;
      cached = { data, registry, key, from: Math.max(previous, now), validUntil: next, value };
      return value;
    },
    invalidate(): void { cached = null; },
    computations: () => computations,
  };
}
