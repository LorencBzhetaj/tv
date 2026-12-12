// Automatic source discovery (package 3, W1). One Play press asks every source at once:
//  - the catalog service: Lane A (signed catalog) and the user libraries already attached to it (Xtream, Jellyfin);
//  - every provider registered in the ProviderEngine that can resolve this title (user add-ons).
// Each provider gets the same short limit; a late or failing provider is left out and reported, never awaited
// beyond the limit. Adapter output is untrusted: a candidate is kept only if it names this title, this provider and
// its lane, and its media URL is inside the provider's declared media origins. Nothing here approves rights or
// widens an origin: the resolver's gate and the media check before AVPlay still decide.
import type { Candidate, ProviderEngine } from './contracts';
import type { WorkKey } from '../identity/work-key';

/** Proposed in Competitive-03 §10 item 3: a slow add-on must not delay Play beyond this. */
export const DISCOVERY_LIMIT_MS = 3000;
export const DISCOVERY_MAX_PER_PROVIDER = 50;

export interface ProviderReport { providerId: string; outcome: 'ok' | 'timeout' | 'error'; kept: number; dropped: number; ms: number }
export interface DiscoveryResult { candidates: Candidate[]; reports: ProviderReport[] }
export interface DiscoveryTimer { now(): number; set(fn: () => void, ms: number): unknown; clear(id: unknown): void }
const realTimer: DiscoveryTimer = { now: () => Date.now(), set: (fn, ms) => setTimeout(fn, ms), clear: id => clearTimeout(id as number) };

function insideOrigins(url: string, origins: readonly string[]): boolean {
  try { const u = new URL(url); return !u.username && !u.password && origins.includes(u.origin); } catch { return false; }
}

export function createDiscovery(o: {
  engine: ProviderEngine;
  /** Lane A plus attached user libraries; synchronous and local. */
  local: (k: WorkKey) => Candidate[];
  limitMs?: number; timer?: DiscoveryTimer;
}) {
  const limit = o.limitMs ?? DISCOVERY_LIMIT_MS, timer = o.timer ?? realTimer;
  return {
    async discover(workKey: WorkKey): Promise<DiscoveryResult> {
      const local = (() => { try { return o.local(workKey); } catch { return []; } })();
      const providers = o.engine.resolvers(workKey).filter(p => p.descriptor.lane !== 'handoff');
      const reports: ProviderReport[] = [];
      const asked = providers.map(async ({ descriptor, adapter }) => {
        const started = timer.now(), ctl = new AbortController();
        let id: unknown = null;
        const late = new Promise<'timeout'>(resolve => { id = timer.set(() => { ctl.abort(); resolve('timeout'); }, limit); });
        let got: Candidate[] | 'timeout' | 'error';
        try { got = await Promise.race([adapter.resolve!(workKey, { signal: ctl.signal, now: new Date(timer.now()).toISOString() }), late]); }
        catch { got = 'error'; }
        finally { timer.clear(id); }
        const ms = timer.now() - started;
        if (got === 'timeout' || got === 'error' || !Array.isArray(got)) { reports.push({ providerId: descriptor.id, outcome: got === 'timeout' ? 'timeout' : 'error', kept: 0, dropped: 0, ms }); return []; }
        const kept = got.slice(0, DISCOVERY_MAX_PER_PROVIDER).filter(c => !!c && typeof c === 'object' && c.workKey === workKey && c.providerId === descriptor.id &&
          c.lane === descriptor.lane && descriptor.formats.includes(c.format) && insideOrigins(c.url, descriptor.origins.media));
        reports.push({ providerId: descriptor.id, outcome: 'ok', kept: kept.length, dropped: got.length - kept.length, ms });
        return kept;
      });
      const found = (await Promise.all(asked)).flat();
      // One candidate per stable id and per file: the first answer wins (Lane A before add-ons), so the same file
      // offered by two sources is tried once and never spends a fallback attempt.
      const seen = new Set<string>(), files = new Set<string>(), candidates: Candidate[] = [];
      const file = (u: string) => { try { return new URL(u).href; } catch { return u; } };
      for (const c of [...local, ...found]) { if (seen.has(c.stableSourceId) || files.has(file(c.url))) continue; seen.add(c.stableSourceId); files.add(file(c.url)); candidates.push(c); }
      return { candidates, reports: reports.sort((a, b) => a.providerId.localeCompare(b.providerId, 'en')) };
    },
  };
}
export type Discovery = ReturnType<typeof createDiscovery>;
