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
  function begin(workKey: WorkKey) {
    const local = (() => { try { return o.local(workKey); } catch { return []; } })();
    const providers = o.engine.resolvers(workKey).filter(p => p.descriptor.lane !== 'handoff');
    const groups: Candidate[][] = [local];
    const reports: ProviderReport[] = [];
    const stop = new AbortController();
    let remaining = providers.length, sent = false;
    let early!: (list: Candidate[]) => void, finish!: (r: DiscoveryResult) => void;
    const ready = new Promise<Candidate[]>(resolve => { early = resolve; });
    const complete = new Promise<DiscoveryResult>(resolve => { finish = resolve; });

    const collect = (): Candidate[] => {
      const seen = new Set<string>(), files = new Set<string>(), candidates: Candidate[] = [];
      // A completed provider may already have queued publish when the owner cancels.
      for (const c of stop.signal.aborted ? [] : groups.flat()) {
        let file = c.url;
        try { file = new URL(c.url).href; } catch { /* packaged path */ }
        if (seen.has(c.stableSourceId) || files.has(file)) continue;
        seen.add(c.stableSourceId); files.add(file); candidates.push(c);
      }
      return candidates;
    };
    function publish() {
      const candidates = collect();
      if (!sent && (candidates.length || !remaining)) { sent = true; early(candidates); }
      if (!remaining) finish({ candidates, reports: reports.sort((a, b) => a.providerId.localeCompare(b.providerId, 'en')) });
    }

    providers.forEach(({ descriptor: d, adapter }, index) => {
      const started = timer.now(), ctl = new AbortController();
      let done = false;
      const settle = (outcome: ProviderReport['outcome'], kept: Candidate[] = [], dropped = 0) => {
        if (done) return;
        done = true;
        timer.clear(id);
        stop.signal.removeEventListener('abort', cancel);
        if (outcome !== 'ok') ctl.abort();
        groups[index + 1] = kept;
        reports.push({ providerId: d.id, outcome, kept: kept.length, dropped, ms: timer.now() - started });
        remaining--;
        // Coalesce same-turn replies. ProviderEngine orders resolvers by provider ID.
        if (!sent || !remaining) void Promise.resolve().then(publish);
      };
      const cancel = () => settle('error');
      const id = timer.set(() => settle('timeout'), limit);
      stop.signal.addEventListener('abort', cancel, { once: true });
      try {
        void Promise.resolve(adapter.resolve!(workKey, { signal: ctl.signal, now: new Date(started).toISOString() })).then(got => {
          if (done) return;
          if (!Array.isArray(got)) return settle('error');
          const kept = got.slice(0, DISCOVERY_MAX_PER_PROVIDER).map(c => ({ ...c })).filter(c =>
            typeof c.stableSourceId === 'string' && c.stableSourceId.length > 0 && typeof c.url === 'string' &&
            c.workKey === workKey && c.providerId === d.id && c.lane === d.lane &&
            d.formats.includes(c.format) && insideOrigins(c.url, d.origins.media));
          settle('ok', kept, got.length - kept.length);
        }).catch(cancel);
      } catch { cancel(); }
    });
    if (!remaining || local.length) void Promise.resolve().then(publish);
    /** What has been found so far, once every provider answered or `ms` passed: a short wait that lets a better version be ranked first. */
    const within = (ms: number) => new Promise<Candidate[]>(resolve => {
      const id = timer.set(() => resolve(collect()), ms);
      void complete.then(r => { timer.clear(id); resolve(r.candidates); });
    });
    return { ready, complete, within, cancel: () => stop.abort() };
  }
  return { begin, discover: (key: WorkKey) => begin(key).complete };
}
export type Discovery = ReturnType<typeof createDiscovery>;
export type DiscoveryRun = Omit<ReturnType<Discovery['begin']>, 'within'> & { within?: ReturnType<Discovery['begin']>['within'] };

// Only an independently reviewed, current operator mapping may supply these domains.
// This reports correlation risk. It never grants eligibility or drops a fallback.
export interface DeliveryDomains { resolver: string; origin: string; cdn: string }
export function compareDeliveryPaths(a: string, b: string, reviewed: ReadonlyMap<string, DeliveryDomains>) {
  const x = reviewed.get(a), y = reviewed.get(b);
  if (!x || !y) return 'unknown';
  const layers = ['resolver', 'origin', 'cdn'] as const;
  const valid = (v: string) => typeof v === 'string' && /^[a-z0-9][a-z0-9._-]{0,63}$/.test(v);
  if (layers.some(k => valid(x[k]) && x[k] === y[k])) return 'shared';
  return layers.every(k => valid(x[k]) && valid(y[k])) ? 'distinct-reviewed-domains' : 'unknown';
}
