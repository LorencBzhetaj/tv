// Shaka/MSE SessionController adapter (experiments/shaka/DUAL-ENGINE-ARCHITECTURE.md, work item 1).
// The same contract as the AVPlay controller, so the engine router, resolver, progress and player UI need
// no change. Built from the calls the Shaka lab proved on the UE50M70HAUXXH (attach, request filter, load,
// destroy, variant/audio/text tracks). PREPARATION ONLY: Shaka is not bundled in any LORI build and the
// router keeps `shaka: null` until DEC-24 is decided on the HTTPS experiment and the owner approves.
//  - Every request URI passes the preventive guard BEFORE it is made; a refusal is a policy result
//    (code `guard-<reason>`), which engineFallbackAllowed() never retries on AVPlay.
//  - Start is verified like AVPlay: the clock must advance policy.verifyAdvanceMs within verifyDeadlineMs.
//  - release() destroys the player within policy.releaseMs, or reports 'stuck' (one decoder per app on
//    this model: the router only opens the other engine after 'released').
import type { PlaybackRequest, StartResult, SessionEvent, ControllerState, FailureClass, TrackInfo, GenerationLogEntry, Scheduler } from './session-controller';
import { realScheduler } from './session-controller';
import type { AvPlayTrack } from './avplay-port';
import { PROPOSED_POLICY, type PlaybackPolicy } from './config';

export type GuardKind = 'manifest' | 'segment' | 'license' | 'key' | 'timing' | 'other';
export interface ShakaGuard { check(uri: string, kind: GuardKind): { ok: true } | { ok: false; reason: string } }
export interface ShakaTrack { id?: number; language?: string; label?: string | null; active?: boolean; height?: number | null; width?: number | null; videoCodec?: string | null; bandwidth?: number }
export interface ShakaPlayerLike {
  attach(video: unknown): Promise<void>;
  load(uri: string, startTimeS?: number | null): Promise<void>;
  destroy(): Promise<void>;
  configure(config: unknown): unknown;
  getNetworkingEngine(): { registerRequestFilter(filter: (type: number, request: { uris: string[] }) => void): void };
  getVariantTracks(): ShakaTrack[];
  getAudioTracks?(): ShakaTrack[];
  selectAudioTrack?(track: ShakaTrack): void;
  getTextTracks(): ShakaTrack[];
  selectTextTrack(track: ShakaTrack): void;
  setTextTrackVisibility(visible: boolean): void;
  addEventListener(type: string, listener: (event: { detail?: { code?: number; category?: number } }) => void): void;
}
export interface ShakaLike { Player: new () => ShakaPlayerLike }
export interface VideoLike {
  currentTime: number; duration: number; paused: boolean; ended?: boolean;
  play(): Promise<void> | void; pause(): void;
  addEventListener(type: string, listener: () => void): void; removeEventListener(type: string, listener: () => void): void;
}

const REQUEST_KIND: Record<number, GuardKind> = { 0: 'manifest', 1: 'segment', 2: 'license', 3: 'other', 4: 'timing', 6: 'key' };
/** Thrown inside Shaka's request filter; Shaka wraps it as REQUEST_FILTER_ERROR and fails the load. */
class GuardRefusal extends Error { constructor(readonly reason: string) { super(`guard-${reason}`); } }

export function createShakaSession(o: { shaka: ShakaLike; video: VideoLike; guard: ShakaGuard; policy?: PlaybackPolicy; scheduler?: Scheduler }) {
  const policy = o.policy ?? PROPOSED_POLICY, clock = o.scheduler ?? realScheduler, v = o.video;
  let state: ControllerState = 'idle', generation = 0, player: ShakaPlayerLike | null = null, current: PlaybackRequest | null = null;
  let refusal: string | null = null, poll: number | null = null, audioTracks: ShakaTrack[] = [], textTracks: ShakaTrack[] = [];
  const listeners = new Set<(e: SessionEvent) => void>(), log: GenerationLogEntry[] = [];
  const emit = (e: SessionEvent) => { for (const l of listeners) l(e); };
  const setState = (s: ControllerState) => { state = s; emit({ type: 'state', state, generation }); };
  const later = (fn: () => void, ms: number) => clock.set(fn, ms);
  const stopPoll = () => { if (poll !== null) { clock.clear(poll); poll = null; } };
  const onEnded = () => { if (state === 'playing' && current?.kind === 'vod') { stopPoll(); setState('ended'); emit({ type: 'ended', generation }); } };

  function within<T>(p: Promise<T>, ms: number): Promise<T | 'timeout'> {
    return new Promise(resolve => { const t = later(() => resolve('timeout'), ms); p.then(x => { clock.clear(t); resolve(x); }, () => { clock.clear(t); resolve('timeout'); }); });
  }
  async function destroy(): Promise<'released' | 'stuck'> {
    const p = player; player = null; v.removeEventListener('ended', onEnded);
    if (!p) return 'released';
    try { v.pause(); } catch { /* already stopped */ }
    const r = await within(p.destroy().then(() => 'released' as const), policy.releaseMs);
    log.push({ generation, event: r === 'released' ? 'native-none' : 'release-stuck' });
    return r === 'released' ? 'released' : 'stuck';
  }
  async function fail(gen: number, failure: FailureClass, code: string): Promise<StartResult> {
    if (gen !== generation) return { ok: false, failure: 'CANCELLED', code: 'released' };
    stopPoll(); const r = await destroy(); current = null;
    setState(r === 'released' ? 'idle' : 'stuck');
    return { ok: false, failure: r === 'released' ? failure : 'PLAYER_STUCK', code };
  }
  function errorCode(e: unknown): string {
    if (refusal) return `guard-${refusal}`;
    const c = (e as { code?: number } | null)?.code;
    return typeof c === 'number' ? `SHAKA_${c}` : 'shaka-load-error';
  }
  function watch(gen: number): void {
    const tick = () => {
      if (gen !== generation || (state !== 'playing' && state !== 'paused')) return;
      const d = Number.isFinite(v.duration) && v.duration > 0 ? Math.round(v.duration * 1000) : 0;
      emit({ type: 'position', ms: Math.round(v.currentTime * 1000), durationMs: current?.kind === 'live' ? 0 : d, generation: gen });
      poll = later(tick, 1000);
    };
    poll = later(tick, 1000);
  }

  return {
    async start(request: PlaybackRequest): Promise<StartResult> {
      if (state === 'stuck') return { ok: false, failure: 'PLAYER_STUCK', code: 'stuck' };
      if (state !== 'idle' && state !== 'ended') return { ok: false, failure: 'BUSY', code: state };
      const gen = ++generation; current = request; refusal = null; log.push({ generation: gen, event: 'open' });
      setState('opening');
      const p = new o.shaka.Player(); player = p;
      try {
        await p.attach(v);
        p.getNetworkingEngine().registerRequestFilter((type, req) => {
          for (const uri of req.uris) { const d = o.guard.check(uri, REQUEST_KIND[type] ?? 'other'); if (!d.ok) { refusal = d.reason; throw new GuardRefusal(d.reason); } }
        });
        p.configure({ streaming: { bufferingGoal: 20, rebufferingGoal: 2, retryParameters: { maxAttempts: 2, timeout: 10000 } }, manifest: { retryParameters: { maxAttempts: 2 } } });
      } catch (e) { return fail(gen, 'OPEN_FAILED', errorCode(e)); }
      if (gen !== generation) return { ok: false, failure: 'CANCELLED', code: 'released' };
      setState('preparing');
      const startS = request.kind === 'vod' && request.startPositionMs ? request.startPositionMs / 1000 : null;
      let loadError: unknown = null;
      const loaded = await within(p.load(request.url, startS).then(() => 'ok' as const, e => { loadError = e; return 'error' as const; }), policy.startupMs);
      if (gen !== generation) return { ok: false, failure: 'CANCELLED', code: 'released' };
      if (loaded === 'timeout') return fail(gen, 'PREPARE_TIMEOUT', 'startup-deadline');
      if (loaded === 'error') return fail(gen, refusal ? 'OPEN_FAILED' : 'NATIVE_ERROR', errorCode(loadError));
      audioTracks = p.getAudioTracks?.() ?? []; textTracks = p.getTextTracks();
      v.addEventListener('ended', onEnded);
      try { await v.play(); } catch (e) { return fail(gen, 'NATIVE_ERROR', `play-${String((e as { name?: string })?.name ?? 'error')}`); }
      setState('starting');
      const first = v.currentTime;
      const verdict = await new Promise<'ok' | 'none' | 'cancelled'>(resolve => {
        const deadline = clock.now() + policy.verifyDeadlineMs;
        const check = () => {
          if (gen !== generation) return resolve('cancelled');
          if ((v.currentTime - first) * 1000 >= policy.verifyAdvanceMs) return resolve('ok');
          if (clock.now() >= deadline) return resolve('none');
          later(check, 250);
        };
        later(check, 250);
      });
      if (verdict === 'cancelled' || gen !== generation) return { ok: false, failure: 'CANCELLED', code: 'released' };
      if (verdict === 'none') return fail(gen, 'NO_CLOCK_ADVANCE', 'clock-did-not-advance');
      setState('playing'); watch(gen);
      return { ok: true, generation: gen };
    },
    async release(): Promise<'released' | 'stuck'> {
      if (state === 'stuck') return 'stuck';
      generation++; stopPoll(); setState('releasing');
      const r = await destroy(); current = null; audioTracks = []; textTracks = [];
      setState(r === 'released' ? 'idle' : 'stuck');
      return r;
    },
    pause(): boolean { if (state !== 'playing') return false; try { v.pause(); } catch { return false; } setState('paused'); return true; },
    resume(): boolean { if (state !== 'paused') return false; try { void v.play(); } catch { return false; } setState('playing'); return true; },
    seekBy(deltaMs: number): boolean {
      if (!current || current.kind !== 'vod' || (state !== 'playing' && state !== 'paused')) return false;
      const d = v.duration; if (!(Number.isFinite(d) && d > 0)) return false;
      v.currentTime = Math.max(0, Math.min(d - 1, v.currentTime + deltaMs / 1000));
      return true;
    },
    /** The mini player is not proven on the MSE surface: report unsupported rather than guess. */
    resize(_r: [number, number, number, number] | null): boolean { return false; },
    /** The active variant in AVPlay's track shape (extra_info JSON with Width/Height/fourCC) for source learning. */
    videoTrack(): AvPlayTrack[] {
      if (!player || (state !== 'playing' && state !== 'paused')) return [];
      const t = player.getVariantTracks().find(x => x.active);
      return t && t.height ? [{ type: 'VIDEO', index: 0, extra_info: JSON.stringify({ Width: t.width ?? 0, Height: t.height, fourCC: (t.videoCodec ?? '').split('.')[0] }) }] : [];
    },
    tracks(): TrackInfo {
      const label = (t: ShakaTrack, n: number) => (t.language && t.language !== 'und' ? t.language.slice(0, 16) : `${n + 1}`);
      return { audio: audioTracks.map((t, n) => ({ index: n, label: label(t, n) })), text: textTracks.map((t, n) => ({ index: n, label: label(t, n) })) };
    },
    selectAudio(index: number): boolean {
      const t = audioTracks[index];
      if (!player?.selectAudioTrack || !t || (state !== 'playing' && state !== 'paused')) return false;
      try { player.selectAudioTrack(t); return true; } catch { return false; }
    },
    selectSubtitle(index: number | 'off'): boolean {
      if (!player || (state !== 'playing' && state !== 'paused')) return false;
      try {
        if (index === 'off') { player.setTextTrackVisibility(false); return true; }
        const t = textTracks[index]; if (!t) return false;
        player.selectTextTrack(t); player.setTextTrackVisibility(true); return true;
      } catch { return false; }
    },
    /** Shaka retries segments itself (bounded by retryParameters); a network change needs no reopen here. */
    notifyNetwork(_online: boolean): void { /* no-op on MSE */ },
    onEvent(listener: (e: SessionEvent) => void): () => void { listeners.add(listener); return () => listeners.delete(listener); },
    state: () => state,
    durationMs: () => { const d = Number((v as { duration?: unknown }).duration ?? 0); return (state === 'playing' || state === 'paused') && Number.isFinite(d) && d > 0 ? Math.round(d * 1000) : 0; },
    generationLog: () => log.slice(),
    policy,
  };
}
export type ShakaSession = ReturnType<typeof createShakaSession>;
/** Compile-time proof that the adapter satisfies the router's SessionController contract. */
export const asSessionController = (s: ShakaSession): import('./session-controller').SessionController => s;
