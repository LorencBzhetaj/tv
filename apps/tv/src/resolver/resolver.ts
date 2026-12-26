// Source Resolver (Final-Spec-03 §7, DEC-01): eligible candidates only, one at a time, announced,
// within a budget, with the controller confirming release between attempts. Midstream failures
// that the controller's recovery ladder could not fix fall back to the next source.
import { compareDeliveryPaths, type DeliveryDomains } from '../providers/discovery';
import type { Candidate, HandoffOffer } from '../providers/contracts';
import { DEADLINE_CODE, type FailureClass, type PlaybackRequest, type SessionEvent, type StartResult } from '../player/session-controller';
import type { GateResult } from './gate';

export const RESOLVER_BUDGET = Object.freeze({ maxAttempts: 3, totalMs: 45000, midstreamMax: 2, verified: false as const });

export type ResolveStatus =
  | { type: 'starting'; workKey: string }
  | { type: 'trying'; attempt: number; of: number; name: string }
  | { type: 'playing'; stableSourceId: string; name: string; attempt: number }
  | { type: 'unavailable'; message: UnavailableMessage; reasons: AttemptReason[]; offers: HandoffOffer[] };
export type UnavailableMessage = 'NO_ELIGIBLE_SOURCE' | 'ALL_SOURCES_FAILED' | 'OFFLINE' | 'PLAYER_STUCK' | 'CANCELLED' | 'TIMED_OUT';
export interface AttemptReason { stableSourceId: string | null; name: string; code: string }
export type ResolveOutcome =
  | { kind: 'playing'; stableSourceId: string; attempt: number; elapsedMs: number }
  | { kind: 'unavailable'; message: UnavailableMessage; reasons: AttemptReason[]; offers: HandoffOffer[] };

export interface ResolverDeps {
  /** Operator-reviewed per stable source, never supplied by an add-on. */
  reviewedPaths?: ReadonlyMap<string, DeliveryDomains>;
  collect(workKey: string): Promise<Candidate[]>;
  remaining?(workKey: string): Promise<Candidate[]>;
  gate(candidate: Candidate): GateResult;
  rank(candidates: Candidate[]): Candidate[];
  /** Asks the source how to play this now. It may throw a failure with a short `reason`; the resolver ends it on time. */
  refresh?(candidate: Candidate, o: { signal: AbortSignal }): Promise<Candidate | null>;
  controller: { start(r: PlaybackRequest): Promise<StartResult>; onEvent(l: (e: SessionEvent) => void): () => void; release?(): Promise<'released' | 'stuck'> };
  /**
   * Checked right after a verified start (W8): a reason code refuses this source although it plays, for example a
   * placeholder clip far shorter than the title. The player is released and the next source is tried.
   */
  verifyStarted?(candidate: Candidate): string | null;
  health: { success(id: string, at: string): Promise<void>; failure(id: string, failure: string, at: string): Promise<void> };
  offers?(workKey: string): Promise<HandoffOffer[]>;
  /** Wall clock, for stored dates. */
  now(): number;
  /** Monotonic clock for the deadline (default: `now`). */
  clock?(): number;
  isOnline?(): boolean;
  onStatus?(status: ResolveStatus): void;
  /** Every start outcome with its candidate (source learning). Faults here never affect playback. */
  observe?(candidate: Candidate, result: StartResult): void;
  budget?: { maxAttempts: number; totalMs: number; midstreamMax: number };
}

/** One attempt may use at most this share of the time left while another one could still follow. */
export const ATTEMPT_SHARE = 0.5;
/** Longest wait for a source to say how its file can be played. */
export const REFRESH_LIMIT_MS = 10000;
/** The server could not be reached at all. Right after Wi-Fi drops, `isOnline` can still say true (TV soak 2026-12-10). */
const UNREACHABLE = /^preflight:(NETWORK|TIMEOUT)$/;
const hostOf = (url: string): string | null => { try { const u = new URL(url); return /^https?:$/.test(u.protocol) ? u.host : null; } catch { return null; } };

export function createResolver(deps: ResolverDeps) {
  const budget = deps.budget ?? RESOLVER_BUDGET;
  const offline = (c: Candidate) => /^https?:/i.test(c.url) && !!deps.isOnline && !deps.isOnline();
  const status = (s: ResolveStatus) => { try { deps.onStatus?.(s); } catch { /* UI faults never break playback. */ } };
  let session: { workKey: string; kind: 'vod' | 'live'; ranked: Candidate[]; tried: Set<string>; midstream: number; current: Candidate | null } | null = null;
  const clock = deps.clock ?? deps.now;
  /** The one run allowed to act. Back and a newer Play move it on; an older run then ends without status, penalty or player call. */
  let run = 0, active = 0;
  let stopRun: AbortController | null = null;
  const begin = () => { stopRun?.abort(); stopRun = new AbortController(); active = ++run; return { id: run, signal: stopRun.signal }; };
  const finish = (id: number) => { if (active === id) active = 0; };
  const pathFailures = new Map<string, number>();
  function noteFailure(id: string) {
    if (!deps.reviewedPaths?.has(id)) return;
    pathFailures.delete(id);
    pathFailures.set(id, deps.now() + 30000);
    if (pathFailures.size > 64) pathFailures.delete(pathFailures.keys().next().value!);
  }
  // Only reorder equivalent choices. Unknown paths keep their slots.
  function preferAlternatives(queue: Candidate[]) {
    const paths = deps.reviewedPaths;
    if (!paths || !pathFailures.size) return;
    const now = deps.now();
    for (const [id, until] of pathFailures) if (until <= now) pathFailures.delete(id);
    if (!pathFailures.size) return;
    const risk = queue.map(c => {
      const relations = [...pathFailures.keys()].map(id => compareDeliveryPaths(id, c.stableSourceId, paths));
      return relations.includes('shared') ? 1 : relations.includes('unknown') ? 0 : -1;
    });
    const groups = new Map<string, number[]>();
    queue.forEach((c, i) => {
      if (!risk[i]) return;
      const key = JSON.stringify([c.lane, c.kind, c.format, c.qualityLabel, c.audioLanguages, c.subtitles.map(t => t.language)]);
      if (!groups.has(key)) groups.set(key, []);
      groups.get(key)!.push(i);
    });
    for (const slots of groups.values()) {
      const ordered = [...slots].sort((a, b) => risk[a]! - risk[b]!).map(i => queue[i]!);
      slots.forEach((i, j) => { queue[i] = ordered[j]!; });
    }
  }

  /** `refresh` within its time, with the reason when it fails. Its request is aborted when the time is up. */
  async function refreshed(c: Candidate, signal: AbortSignal, ms: number): Promise<{ candidate: Candidate } | { code: string }> {
    const ctl = new AbortController(), stop = () => ctl.abort();
    if (signal.aborted) stop(); else signal.addEventListener('abort', stop, { once: true });
    let timer: ReturnType<typeof setTimeout> | undefined;
    const late = new Promise<'late'>(r => { timer = setTimeout(() => { r('late'); stop(); }, ms); });
    try {
      const got = await Promise.race([deps.refresh!(c, { signal: ctl.signal }), late]);
      return got === 'late' ? { code: 'TIMEOUT' } : got ? { candidate: got } : { code: '' };
    } catch (e) { const r = (e as { reason?: unknown } | null)?.reason; return { code: typeof r === 'string' && /^[A-Z_]{1,40}$/.test(r) ? r : '' }; }
    finally { clearTimeout(timer); signal.removeEventListener('abort', stop); }
  }

  async function offers(workKey: string): Promise<HandoffOffer[]> { try { return (await deps.offers?.(workKey)) ?? []; } catch { return []; } }
  const cancelled = (reasons: AttemptReason[]): ResolveOutcome => ({ kind: 'unavailable', message: 'CANCELLED', reasons, offers: [] });
  async function unavailable(workKey: string, message: UnavailableMessage, reasons: AttemptReason[], id = run): Promise<ResolveOutcome> {
    const list = message === 'CANCELLED' ? [] : await offers(workKey);
    if (id !== run) return cancelled(reasons);
    status({ type: 'unavailable', message, reasons, offers: list });
    return { kind: 'unavailable', message, reasons, offers: list };
  }

  async function attempt(workKey: string, kind: 'vod' | 'live', ranked: Candidate[], startPositionMs: number | null, reasons: AttemptReason[], id: number, signal: AbortSignal, until: number, started: number): Promise<ResolveOutcome> {
    const left = () => until - clock();
    let outOfTime = false;
    /** Servers that did not answer in this run: their other files wait until every other server was asked. */
    const silent = new Set<string>();
    let attempts = 0;
    let waiting = false;
    const skippedProviders = new Set<string>();
    let pending = ranked.filter(c => !session?.tried.has(c.stableSourceId));
    preferAlternatives(pending);
    let total = pending.length;
    const unreachable: Candidate[] = [];
    /** After a failure the remaining files on other servers come first; the rest keep their order and stay available. */
    const otherServersFirst = (url: string) => { const host = hostOf(url); if (host) pending = [...pending.filter(c => hostOf(c.url) !== host), ...pending.filter(c => hostOf(c.url) === host)]; };
    const penalize = async (at: string) => { for (const c of unreachable.splice(0)) await deps.health.failure(c.stableSourceId, 'OPEN_FAILED', at).catch(() => undefined); };
    if (session?.midstream && session.current) otherServersFirst(session.current.url);
    const owner = session;
    let more = deps.remaining;
    while (true) {
      if (id !== run) return cancelled(reasons);
      if (attempts >= budget.maxAttempts) break;
      if (left() <= 0) { outOfTime = true; break; }
      const nextHost = pending.length ? hostOf(pending[0]!.url) : null;
      if ((!pending.length || (nextHost !== null && silent.has(nextHost))) && more && owner) {
        const late = await more(workKey).catch(() => []);
        if (id !== run) return cancelled(reasons);
        more = undefined;
        if (session !== owner) return cancelled(reasons);
        const extra = late.filter(c => deps.gate(c).ok && !owner.tried.has(c.stableSourceId));
        if (extra.length) {
          owner.ranked = deps.rank([...owner.ranked, ...extra]);
          pending = owner.ranked.filter(c => !owner.tried.has(c.stableSourceId));
          preferAlternatives(pending);
          total = attempts + pending.length;
          if (owner.current) otherServersFirst(owner.current.url);
        }
        continue;
      }
      const original = pending.shift();
      if (!original) break;
      if (skippedProviders.has(original.providerId)) { reasons.push({ stableSourceId: original.stableSourceId, name: original.name, code: 'SKIPPED_AUTH' }); continue; }
      // Offline: remote sources wait for the network (they stay untried); packaged sources still play.
      if (offline(original)) { waiting = true; continue; }
      let candidate: Candidate | null = original;
      let gated = deps.gate(candidate);
      if (gated.ok && candidate.refresh === 'resolve-again' && deps.refresh) {
        const got = await refreshed(candidate, signal, Math.min(REFRESH_LIMIT_MS, pending.length || more ? left() * ATTEMPT_SHARE : left()));
        if (id !== run) { if ('candidate' in got) got.candidate.release?.(); return cancelled(reasons); }
        candidate = 'candidate' in got ? got.candidate : null;
        if (!('candidate' in got)) {
          reasons.push({ stableSourceId: original.stableSourceId, name: original.name, code: got.code ? `RESOLVE_FAILED:${got.code}` : 'RESOLVE_FAILED' });
          session?.tried.add(original.stableSourceId);
          if (got.code === 'UNAUTHORIZED') skippedProviders.add(original.providerId);
          // The server itself did not answer: handled like a media address that cannot be reached.
          if (got.code === 'NETWORK' || got.code === 'TIMEOUT') { attempts++; if (offline(original)) { waiting = true; continue; } otherServersFirst(original.url); const host = hostOf(original.url); if (host) silent.add(host); unreachable.push(original); }
          continue;
        }
        gated = deps.gate(candidate!);
      }
      if (!candidate) continue;
      if (!gated.ok) { reasons.push({ stableSourceId: original.stableSourceId, name: original.name, code: `INELIGIBLE:${gated.reason}` }); session?.tried.add(original.stableSourceId); continue; }
      attempts++;
      if (attempts > 1 || startPositionMs !== null && session?.midstream) status({ type: 'trying', attempt: attempts, of: Math.min(budget.maxAttempts, total), name: candidate.name });
      session?.tried.add(candidate.stableSourceId);
      if (session) session.current = candidate;
      const subs = candidate.subtitles.filter(s => s.format === 'srt' || s.format === 'webvtt'), sub = subs[0] ?? null;
      // Another attempt may follow: this one must leave time for it. The last one gets all that is left.
      const last = attempts >= budget.maxAttempts || (!pending.length && !more);
      let result = await deps.controller.start({ signal, limitMs: last ? left() : left() * ATTEMPT_SHARE, stableSourceId: candidate.stableSourceId, url: candidate.url, kind, startPositionMs, ...(candidate.formatProbe ? { expectHls: true } : {}), ...(candidate.converted ? { longPlaylist: true } : {}), externalSubtitle: sub ? { url: sub.url, language: sub.language } : null, ...(subs.length > 1 ? { moreSubtitles: subs.slice(1).map(s => ({ url: s.url, language: s.language })) } : {}) });
      if (id !== run) return cancelled(reasons); // Back or a newer Play owns the player now; nothing is learned or stored.
      if (result.ok && deps.verifyStarted && deps.controller.release) {
        let refused: string | null = null;
        try { refused = deps.verifyStarted(candidate); } catch { refused = null; }
        if (refused) {
          const released = await deps.controller.release();
          if (id !== run) return cancelled(reasons);
          result = released === 'stuck' ? { ok: false, failure: 'RELEASE_FAILED', code: 'release-not-none' } : { ok: false, failure: 'OPEN_FAILED', code: refused };
        }
      }
      try { deps.observe?.(candidate, result); } catch { /* Learning never breaks playback. */ }
      const at = new Date(deps.now()).toISOString();
      if (result.ok) {
        void penalize(at); // Another server answered, so the silent one was at fault.
        if (deps.reviewedPaths) for (const id of pathFailures.keys()) {
          if (compareDeliveryPaths(id, candidate.stableSourceId, deps.reviewedPaths) === 'shared') pathFailures.delete(id);
        }
        void deps.health.success(candidate.stableSourceId, at).catch(() => undefined);
        status({ type: 'playing', stableSourceId: candidate.stableSourceId, name: candidate.name, attempt: attempts });
        return { kind: 'playing', stableSourceId: candidate.stableSourceId, attempt: attempts, elapsedMs: clock() - started };
      }
      const failure: FailureClass = result.failure;
      reasons.push({ stableSourceId: candidate.stableSourceId, name: candidate.name, code: `${failure}${result.code && result.code !== 'unknown' ? ':' + result.code : ''}` });
      if (failure === 'CANCELLED') return unavailable(workKey, 'CANCELLED', reasons, id);
      // Network loss is not the source's fault: no health penalty, no walk through the remaining sources.
      if (failure !== 'RELEASE_FAILED' && failure !== 'PLAYER_STUCK' && failure !== 'BUSY' && offline(candidate)) { waiting = true; continue; }
      otherServersFirst(candidate.url);
      noteFailure(candidate.stableSourceId);
      preferAlternatives(pending);
      if (UNREACHABLE.test(result.code)) { const host = hostOf(candidate.url); if (host) silent.add(host); unreachable.push(candidate); continue; }
      if (result.code === DEADLINE_CODE) continue; // LORI ended it to keep the deadline: not held against the source.
      void deps.health.failure(candidate.stableSourceId, failure, at).catch(() => undefined);
      if (failure === 'RELEASE_FAILED' || failure === 'PLAYER_STUCK' || failure === 'BUSY') return unavailable(workKey, 'PLAYER_STUCK', reasons, id);
      if (candidate.lane === 'user' && /AUTH|401|403|UNAUTHORIZED/i.test(result.code)) skippedProviders.add(candidate.providerId);
    }
    // No server answered: that is an outage, not a list of broken sources. No penalty, and they may be tried again.
    if (unreachable.length && unreachable.length === attempts) { for (const c of unreachable) session?.tried.delete(c.stableSourceId); waiting = true; }
    if (waiting) return unavailable(workKey, 'OFFLINE', reasons, id);
    void penalize(new Date(deps.now()).toISOString());
    if (outOfTime || (attempts > 0 && left() <= 0)) return unavailable(workKey, 'TIMED_OUT', reasons, id);
    return unavailable(workKey, attempts === 0 && reasons.every(r => r.code.startsWith('INELIGIBLE')) ? 'NO_ELIGIBLE_SOURCE' : 'ALL_SOURCES_FAILED', reasons, id);
  }

  // Midstream: the controller emits `failed` only after its own ladder is exhausted.
  deps.controller.onEvent(event => {
    if (event.type !== 'failed' || !session || active) return;
    if (event.failure === 'RELEASE_FAILED' || event.failure === 'PLAYER_STUCK') { void unavailable(session.workKey, 'PLAYER_STUCK', [{ stableSourceId: session.current?.stableSourceId ?? null, name: session.current?.name ?? '', code: event.failure }]); return; }
    if (session.midstream >= budget.midstreamMax) { void unavailable(session.workKey, 'ALL_SOURCES_FAILED', [{ stableSourceId: session.current?.stableSourceId ?? null, name: session.current?.name ?? '', code: `MIDSTREAM:${event.failure}` }]); return; }
    session.midstream++;
    const s = session;
    const { id, signal } = begin(), started = clock();
    const position = s.kind === 'vod' ? Math.max(0, event.positionMs - 10000) : null;
    void attempt(s.workKey, s.kind, s.ranked, position, [{ stableSourceId: s.current?.stableSourceId ?? null, name: s.current?.name ?? '', code: `MIDSTREAM:${event.failure}` }], id, signal, started + budget.totalMs, started)
      .finally(() => finish(id));
  });

  return {
    async resolve(request: { workKey: string; kind: 'vod' | 'live'; startPositionMs: number | null; /** Absolute, on `clock`: a repeated round of the same Play shares the first one's deadline. */ until?: number }): Promise<ResolveOutcome> {
      const { id, signal } = begin(), started = clock(), until = Math.min(request.until ?? Infinity, started + budget.totalMs);
      session = null;
      try {
        status({ type: 'starting', workKey: request.workKey });
        let collected: Candidate[] = [];
        try { collected = await deps.collect(request.workKey); } catch { collected = []; }
        if (id !== run) return cancelled([]);
        const eligible: Candidate[] = [];
        const reasons: AttemptReason[] = [];
        for (const c of collected) { const g = deps.gate(c); if (g.ok) eligible.push(c); else reasons.push({ stableSourceId: c.stableSourceId, name: c.name, code: `INELIGIBLE:${g.reason}` }); }
        if (!eligible.length && !deps.remaining) return unavailable(request.workKey, 'NO_ELIGIBLE_SOURCE', reasons, id);
        const ranked = deps.rank(eligible);
        session = { workKey: request.workKey, kind: request.kind, ranked, tried: new Set(), midstream: 0, current: null };
        return await attempt(request.workKey, request.kind, ranked, request.startPositionMs, reasons, id, signal, until, started);
      } finally { finish(id); }
    },
    /** Ends whatever runs: its requests are aborted and its late answers are ignored. */
    end(): void { stopRun?.abort(); stopRun = null; run++; active = 0; session = null; },
    clock,
    session: () => (session ? { workKey: session.workKey, tried: [...session.tried], midstream: session.midstream, current: session.current?.stableSourceId ?? null } : null),
    budget,
  };
}
export type Resolver = ReturnType<typeof createResolver>;
