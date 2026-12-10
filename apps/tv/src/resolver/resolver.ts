// Source Resolver (Final-Spec-03 §7, DEC-01): eligible candidates only, one at a time, announced,
// within a budget, with the controller confirming release between attempts. Midstream failures
// that the controller's recovery ladder could not fix fall back to the next source.
import type { Candidate, HandoffOffer } from '../providers/contracts';
import type { FailureClass, PlaybackRequest, SessionEvent, StartResult } from '../player/session-controller';
import type { GateResult } from './gate';

export const RESOLVER_BUDGET = Object.freeze({ maxAttempts: 3, totalMs: 45000, midstreamMax: 2, verified: false as const });

export type ResolveStatus =
  | { type: 'starting'; workKey: string }
  | { type: 'trying'; attempt: number; of: number; name: string }
  | { type: 'playing'; stableSourceId: string; name: string; attempt: number }
  | { type: 'unavailable'; message: UnavailableMessage; reasons: AttemptReason[]; offers: HandoffOffer[] };
export type UnavailableMessage = 'NO_ELIGIBLE_SOURCE' | 'ALL_SOURCES_FAILED' | 'OFFLINE' | 'PLAYER_STUCK' | 'CANCELLED';
export interface AttemptReason { stableSourceId: string | null; name: string; code: string }
export type ResolveOutcome =
  | { kind: 'playing'; stableSourceId: string; attempt: number; elapsedMs: number }
  | { kind: 'unavailable'; message: UnavailableMessage; reasons: AttemptReason[]; offers: HandoffOffer[] };

export interface ResolverDeps {
  collect(workKey: string): Promise<Candidate[]>;
  gate(candidate: Candidate): GateResult;
  rank(candidates: Candidate[]): Candidate[];
  refresh?(candidate: Candidate): Promise<Candidate | null>;
  controller: { start(r: PlaybackRequest): Promise<StartResult>; onEvent(l: (e: SessionEvent) => void): () => void };
  health: { success(id: string, at: string): Promise<void>; failure(id: string, failure: string, at: string): Promise<void> };
  offers?(workKey: string): Promise<HandoffOffer[]>;
  now(): number;
  isOnline?(): boolean;
  onStatus?(status: ResolveStatus): void;
  /** Every start outcome with its candidate (source learning). Faults here never affect playback. */
  observe?(candidate: Candidate, result: StartResult): void;
  budget?: { maxAttempts: number; totalMs: number; midstreamMax: number };
}

export function createResolver(deps: ResolverDeps) {
  const budget = deps.budget ?? RESOLVER_BUDGET;
  const offline = (c: Candidate) => /^https?:/i.test(c.url) && !!deps.isOnline && !deps.isOnline();
  const status = (s: ResolveStatus) => { try { deps.onStatus?.(s); } catch { /* UI faults never break playback. */ } };
  let session: { workKey: string; kind: 'vod' | 'live'; ranked: Candidate[]; tried: Set<string>; midstream: number; current: Candidate | null } | null = null;
  let busy = false;

  async function offers(workKey: string): Promise<HandoffOffer[]> { try { return (await deps.offers?.(workKey)) ?? []; } catch { return []; } }
  async function unavailable(workKey: string, message: UnavailableMessage, reasons: AttemptReason[]): Promise<ResolveOutcome> {
    const list = message === 'CANCELLED' ? [] : await offers(workKey);
    status({ type: 'unavailable', message, reasons, offers: list });
    return { kind: 'unavailable', message, reasons, offers: list };
  }

  async function attempt(workKey: string, kind: 'vod' | 'live', ranked: Candidate[], startPositionMs: number | null, reasons: AttemptReason[]): Promise<ResolveOutcome> {
    const started = deps.now();
    let attempts = 0;
    let waiting = false;
    const skippedProviders = new Set<string>();
    const pending = ranked.filter(c => !session?.tried.has(c.stableSourceId));
    for (const original of pending) {
      if (attempts >= budget.maxAttempts || deps.now() - started >= budget.totalMs) break;
      if (skippedProviders.has(original.providerId)) { reasons.push({ stableSourceId: original.stableSourceId, name: original.name, code: 'SKIPPED_AUTH' }); continue; }
      // Offline: remote sources wait for the network (they stay untried); packaged sources still play.
      if (offline(original)) { waiting = true; continue; }
      let candidate: Candidate | null = original;
      let gated = deps.gate(candidate);
      if (gated.ok && candidate.refresh === 'resolve-again' && deps.refresh) {
        try { candidate = await deps.refresh(candidate); } catch { candidate = null; }
        if (!candidate) { reasons.push({ stableSourceId: original.stableSourceId, name: original.name, code: 'RESOLVE_FAILED' }); session?.tried.add(original.stableSourceId); continue; }
        gated = deps.gate(candidate);
      }
      if (!gated.ok) { reasons.push({ stableSourceId: original.stableSourceId, name: original.name, code: `INELIGIBLE:${gated.reason}` }); session?.tried.add(original.stableSourceId); continue; }
      attempts++;
      if (attempts > 1 || startPositionMs !== null && session?.midstream) status({ type: 'trying', attempt: attempts, of: Math.min(budget.maxAttempts, pending.length), name: candidate.name });
      session?.tried.add(candidate.stableSourceId);
      if (session) session.current = candidate;
      const sub = candidate.subtitles.find(s => s.format === 'srt') ?? null;
      const result = await deps.controller.start({ stableSourceId: candidate.stableSourceId, url: candidate.url, kind, startPositionMs, externalSubtitle: sub ? { url: sub.url, language: sub.language } : null });
      try { deps.observe?.(candidate, result); } catch { /* Learning never breaks playback. */ }
      const at = new Date(deps.now()).toISOString();
      if (result.ok) {
        await deps.health.success(candidate.stableSourceId, at).catch(() => undefined);
        status({ type: 'playing', stableSourceId: candidate.stableSourceId, name: candidate.name, attempt: attempts });
        return { kind: 'playing', stableSourceId: candidate.stableSourceId, attempt: attempts, elapsedMs: deps.now() - started };
      }
      const failure: FailureClass = result.failure;
      reasons.push({ stableSourceId: candidate.stableSourceId, name: candidate.name, code: `${failure}${result.code && result.code !== 'unknown' ? ':' + result.code : ''}` });
      if (failure === 'CANCELLED') return unavailable(workKey, 'CANCELLED', reasons);
      // Network loss is not the source's fault: no health penalty, no walk through the remaining sources.
      if (failure !== 'RELEASE_FAILED' && failure !== 'PLAYER_STUCK' && failure !== 'BUSY' && offline(candidate)) { waiting = true; continue; }
      await deps.health.failure(candidate.stableSourceId, failure, at).catch(() => undefined);
      if (failure === 'RELEASE_FAILED' || failure === 'PLAYER_STUCK' || failure === 'BUSY') return unavailable(workKey, 'PLAYER_STUCK', reasons);
      if (candidate.lane === 'user' && /AUTH|401|403|UNAUTHORIZED/i.test(result.code)) skippedProviders.add(candidate.providerId);
    }
    if (waiting) return unavailable(workKey, 'OFFLINE', reasons);
    return unavailable(workKey, attempts === 0 && reasons.every(r => r.code.startsWith('INELIGIBLE')) ? 'NO_ELIGIBLE_SOURCE' : 'ALL_SOURCES_FAILED', reasons);
  }

  // Midstream: the controller emits `failed` only after its own ladder is exhausted.
  deps.controller.onEvent(event => {
    if (event.type !== 'failed' || !session || busy) return;
    if (event.failure === 'RELEASE_FAILED' || event.failure === 'PLAYER_STUCK') { void unavailable(session.workKey, 'PLAYER_STUCK', [{ stableSourceId: session.current?.stableSourceId ?? null, name: session.current?.name ?? '', code: event.failure }]); return; }
    if (session.midstream >= budget.midstreamMax) { void unavailable(session.workKey, 'ALL_SOURCES_FAILED', [{ stableSourceId: session.current?.stableSourceId ?? null, name: session.current?.name ?? '', code: `MIDSTREAM:${event.failure}` }]); return; }
    session.midstream++;
    const s = session;
    busy = true;
    const position = s.kind === 'vod' ? Math.max(0, event.positionMs - 10000) : null;
    void attempt(s.workKey, s.kind, s.ranked, position, [{ stableSourceId: s.current?.stableSourceId ?? null, name: s.current?.name ?? '', code: `MIDSTREAM:${event.failure}` }])
      .finally(() => { busy = false; });
  });

  return {
    async resolve(request: { workKey: string; kind: 'vod' | 'live'; startPositionMs: number | null }): Promise<ResolveOutcome> {
      if (busy) return { kind: 'unavailable', message: 'CANCELLED', reasons: [{ stableSourceId: null, name: '', code: 'RESOLVER_BUSY' }], offers: [] };
      busy = true;
      try {
        status({ type: 'starting', workKey: request.workKey });
        let collected: Candidate[] = [];
        try { collected = await deps.collect(request.workKey); } catch { collected = []; }
        const eligible: Candidate[] = [];
        const reasons: AttemptReason[] = [];
        for (const c of collected) { const g = deps.gate(c); if (g.ok) eligible.push(c); else reasons.push({ stableSourceId: c.stableSourceId, name: c.name, code: `INELIGIBLE:${g.reason}` }); }
        if (!eligible.length) return unavailable(request.workKey, 'NO_ELIGIBLE_SOURCE', reasons);
        const ranked = deps.rank(eligible);
        session = { workKey: request.workKey, kind: request.kind, ranked, tried: new Set(), midstream: 0, current: null };
        return await attempt(request.workKey, request.kind, ranked, request.startPositionMs, reasons);
      } finally { busy = false; }
    },
    end(): void { session = null; },
    session: () => (session ? { workKey: session.workKey, tried: [...session.tried], midstream: session.midstream, current: session.current?.stableSourceId ?? null } : null),
    budget,
  };
}
export type Resolver = ReturnType<typeof createResolver>;
