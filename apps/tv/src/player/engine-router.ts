// Dual-engine integration point (experiments/shaka/DUAL-ENGINE-ARCHITECTURE.md). The router IS a
// SessionController: playback, resolver, progress and the player UI keep one contract. Each start() asks
// selectEngine() which engine opens the request; engine fallback happens only for engine faults
// (engineFallbackAllowed), never for policy refusals; outcomes are learned per device.
// Today Shaka is absent (null) and the flag is off in every build, so every start goes to AVPlay and the
// behaviour is unchanged. Enabling Shaka needs DEC-24, the HTTPS experiment and owner approval.
import { DEADLINE_CODE, type SessionController, type PlaybackRequest, type StartResult, type SessionEvent } from './session-controller';
import { selectEngine, recordEngineOutcome, engineFallbackAllowed, type Engine, type EngineCapabilities, type EngineDecision, type EngineStats } from './engine-select';
import type { MediaFormat } from '../providers/contracts';

export interface EngineRouterOptions {
  avplay: SessionController;
  /** The Shaka/MSE controller (same contract). Null: not bundled in this build. */
  shaka: SessionController | null;
  capabilities: () => EngineCapabilities;
  stats: { get(): Promise<EngineStats>; put(s: EngineStats): Promise<void> };
  /** The URL's origin is on the Shaka guard's exact allow-list. */
  guardApproved?: (url: string) => boolean;
}

/** Format from the URL path (the request carries no format); unknown → mp4 (AVPlay). */
export function formatOf(url: string): MediaFormat {
  let path = url;
  try { path = new URL(url, 'https://local.invalid/').pathname; } catch { /* relative packaged path */ }
  path = path.toLowerCase();
  return path.endsWith('.m3u8') ? 'hls' : path.endsWith('.ts') ? 'ts' : 'mp4';
}

export function createEngineRouter(o: EngineRouterOptions): SessionController & { activeEngine(): Engine; lastDecision(): EngineDecision | null } {
  const controllers: Record<Engine, SessionController | null> = { avplay: o.avplay, shaka: o.shaka };
  let active: Engine = 'avplay', decision: EngineDecision | null = null, releases = 0;
  const ctl = () => controllers[active]!;
  const listeners = new Set<(e: SessionEvent) => void>();
  // Forward events only from the engine that currently owns playback.
  for (const engine of ['avplay', 'shaka'] as const) controllers[engine]?.onEvent(e => { if (engine === active) for (const l of listeners) l(e); });

  async function learn(engine: Engine, format: MediaFormat, ok: boolean): Promise<void> {
    try { await o.stats.put(recordEngineOutcome(await o.stats.get(), engine, format, ok)); } catch { /* best effort */ }
  }

  const router = {
    async start(request: PlaybackRequest): Promise<StartResult> {
      const format = formatOf(request.url);
      const cap = o.capabilities();
      const at = releases, stats = await o.stats.get().catch(() => ({} as EngineStats));
      // Back during that read: the player has been released and must stay so.
      if (at !== releases || request.signal?.aborted) return { ok: false, failure: 'CANCELLED', code: 'released-before-open' };
      decision = selectEngine({ url: request.url, format, kind: request.kind, codecs: [], drm: false, guardApproved: o.guardApproved?.(request.url) ?? false },
        { ...cap, shakaEnabled: cap.shakaEnabled && !!controllers.shaka }, stats);
      active = decision.engine;
      const first = await ctl().start(request);
      if (first.ok || first.failure === 'CANCELLED' || first.failure === 'BUSY' || first.failure === 'PLAYER_STUCK') { if (first.ok) void learn(active, format, true); return first; }
      if (first.code === DEADLINE_CODE) return first; // Out of time says nothing about the engine.
      void learn(active, format, false);
      const other = decision.fallback;
      if (!other || !controllers[other] || !engineFallbackAllowed(first.failure, first.code)) return first;
      // Release the failed engine before the other one opens: never two decoders at once (one decoder per app on this model).
      if ((await ctl().release()) !== 'released') return first;
      if (at !== releases) return { ok: false, failure: 'CANCELLED', code: 'released-before-open' };
      active = other;
      const second = await ctl().start(request);
      void learn(active, format, second.ok);
      return second;
    },
    release: () => { releases++; return ctl().release(); },
    pause: () => ctl().pause(),
    resume: () => ctl().resume(),
    seekBy: (deltaMs: number) => ctl().seekBy(deltaMs),
    resize: (r: [number, number, number, number] | null) => ctl().resize(r),
    videoTrack: () => ctl().videoTrack(),
    tracks: () => ctl().tracks(),
    selectAudio: (index: number) => ctl().selectAudio(index),
    selectSubtitle: (index: number | 'off') => ctl().selectSubtitle(index),
    notifyNetwork: (online: boolean) => ctl().notifyNetwork(online),
    onEvent(listener: (e: SessionEvent) => void): () => void { listeners.add(listener); return () => listeners.delete(listener); },
    state: () => ctl().state(),
    durationMs: () => ctl().durationMs(),
    generationLog: () => ctl().generationLog(),
    get policy() { return ctl().policy; },
    activeEngine: () => active,
    lastDecision: () => decision,
  };
  return router;
}
