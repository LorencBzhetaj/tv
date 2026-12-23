// Playback Session Controller: the single owner of the native player (Final-Spec-03 §8).
// Merges the lifecycle rules of the 09B/10A/10B pilots: one owner, generation tokens, bounded
// prepare, Stop+Close confirmed by NONE, playback verification and a same-source recovery
// ladder. Timing comes from PlaybackPolicy (PROPOSED until the S1 hardware session).
import type { AvPlayPort, AvPlayTrack } from './avplay-port';
import { avPlayErrorCode } from './errors';
import { PROPOSED_POLICY, type PlaybackPolicy } from './config';
import { backoffDelayMs, createWindowBudget } from '../net/backoff';
import { cueIndexAt, type Cue } from './sidecar-subtitles';

/** Network-change reopens (R3) keep their own cap so a flapping connection cannot reopen without limit (DEC-24 N8b). */
export const NETWORK_REOPENS = Object.freeze({ max: 4, windowMs: 600000 });
/** Reopen delay grows per recovery in a session: reopenDelayMs · 2^n (±20 %), capped here. */
export const REOPEN_BACKOFF_MAX_MS = 16000;

export interface Scheduler { now(): number; set(fn: () => void, ms: number): number; clear(id: number): void }
export const realScheduler: Scheduler = {
  // Monotonic: a clock correction (the TV sets its time after start-up) must not end or extend a wait.
  now: () => (typeof performance === 'undefined' ? Date.now() : performance.now()),
  set: (fn, ms) => setTimeout(fn, ms) as unknown as number,
  clear: id => clearTimeout(id),
};

export type ControllerState = 'idle' | 'opening' | 'preparing' | 'starting' | 'playing' | 'paused' |
  'recovering' | 'ended' | 'releasing' | 'stuck';
export type FailureClass = 'OPEN_FAILED' | 'PREPARE_TIMEOUT' | 'NATIVE_ERROR' | 'NO_CLOCK_ADVANCE' |
  'FROZEN_FRAME' | 'FORWARD_JUMP' | 'STALL' | 'RELEASE_FAILED' | 'CANCELLED' | 'BUSY' | 'PLAYER_STUCK';
export interface PlaybackRequest {
  stableSourceId: string; url: string; kind: 'vod' | 'live'; startPositionMs: number | null;
  /** Packaged sidecar subtitle (P2: in-stream mov_text produced no cue events on the UE50M70HAUXXH; an external SRT did). */
  externalSubtitle?: { url: string; language: string } | null;
  /** Further languages, remote sidecars only: each file is fetched when the viewer picks it. */
  moreSubtitles?: Array<{ url: string; language: string }>;
  /** Package 3, W6: an address without a media extension; the media check accepts it only as a checked HLS playlist. */
  expectHls?: boolean;
  /** Time this start may take, media check included; every wait inside is shortened to fit. Absent: the policy limits alone. */
  limitMs?: number;
  /** Aborted by Back or by a newer Play: a media check in progress ends at once. */
  signal?: AbortSignal;
}
/** Code of a start that ended because its share of the playback deadline was used up: not evidence against the source. */
export const DEADLINE_CODE = 'playback-deadline';

/** AVPlay wants a plain path for external subtitles: only packaged file URIs qualify. */
export function subtitlePath(url: string): string | null {
  const m = /^file:\/\/(\/[^?#]*)$/.exec(url);
  if (!m) return null;
  const p = decodeURIComponent(m[1]!);
  return p.includes('..') || !/\.srt$/i.test(p) ? null : p;
}
export type StartResult = { ok: true; generation: number } | { ok: false; failure: FailureClass; code: string };
export const GENERATION_LOG_MAX = 200;
export type SessionEvent =
  | { type: 'state'; state: ControllerState; generation: number }
  | { type: 'position'; ms: number; durationMs: number; generation: number }
  | { type: 'recovering'; reason: FailureClass; attempt: number; generation: number }
  | { type: 'recovered'; generation: number }
  | { type: 'failed'; failure: FailureClass; code: string; positionMs: number; generation: number }
  | { type: 'ended'; generation: number }
  /** The player waits for data although the session is up (`active` false: data is flowing again). */
  | { type: 'buffering'; active: boolean; generation: number }
  /** S1 H11: in-stream subtitles arrive as text events; the app renders them (plain text only). */
  | { type: 'subtitle'; text: string; durationMs: number; generation: number };
export interface GenerationLogEntry { generation: number; event: 'open' | 'native-none' | 'release-stuck' }
export interface TrackInfo { audio: Array<{ index: number; label: string }>; text: Array<{ index: number; label: string }> }

type Waiter<T> = (value: T) => void;
/** Track index used for the packaged external subtitle in TrackInfo.text. */
export const EXTERNAL_TEXT = -1;
const MAX_SIDECARS = 8;

export function createSessionController(port: AvPlayPort, options: {
  policy?: PlaybackPolicy; scheduler?: Scheduler; rect?: () => [number, number, number, number];
  /**
   * Final URL gate, checked immediately before every native open (first start and recovery reopens).
   * S1 H1/H3: AVPlay ignores CSP and <access>, so this is the last enforceable boundary. A refused URL
   * never reaches the native player.
   */
  allowUrl?: (url: string) => boolean;
  /** Jitter source for the reopen backoff; injected in tests. */
  random?: () => number;
  /** Remote https sidecar (SRT/VTT) loader; cues are rendered from the media clock (AVPlay needs a local path). */
  loadSidecar?: (url: string) => Promise<Cue[] | null>;
} = {}) {
  const policy = options.policy ?? PROPOSED_POLICY;
  const clock = options.scheduler ?? realScheduler;
  const fullRect = options.rect ?? (() => [0, 0, 1920, 1080] as [number, number, number, number]);
  // Mini player (TV_ENHANCEMENTS_SPEC D): a resized surface survives recovery reopens until release.
  let rectOverride: [number, number, number, number] | null = null;
  const rect = () => rectOverride ?? fullRect();

  let state: ControllerState = 'idle';
  let generation = 0;
  let current: PlaybackRequest | null = null;
  let timers: number[] = [];
  let waiters: Array<Waiter<'cancelled'>> = [];
  let prepPending: Promise<unknown> | null = null;
  let buffering = false;
  // Repeated short stalls (W8): start of the current buffering pause, and the ends of recent long-enough pauses.
  let bufferingSince: number | null = null, stallTimes: number[] = [];
  let bufferingTimer: number | null = null;
  let firstTime: number | null = null;
  let lastTime = 0;
  // Forward-jump guard: seeks LORI asked for open a short grace window; one unexplained jump is undone.
  let seekGraceUntil = 0, jumpsUndone = 0;
  let lastChangeAt = 0;
  let verifying: { done: Waiter<'ok' | FailureClass>; code: string } | null = null;
  let recovering = false;
  let networkLost = false, reopenOnResume = false, positionAtLoss = 0;
  let reopenTimes: number[] = [];
  let vodReopensUsed = 0;
  let recoveryAttempt = 0;
  const networkBudget = createWindowBudget(NETWORK_REOPENS.max, NETWORK_REOPENS.windowMs, () => clock.now());
  const listeners = new Set<(event: SessionEvent) => void>();
  // Bounded: the app runs for hours; only the newest entries are kept (diagnostics and tests).
  const generationLog: GenerationLogEntry[] = [];
  const logGeneration = (entry: GenerationLogEntry) => { generationLog.push(entry); if (generationLog.length > GENERATION_LOG_MAX) generationLog.splice(0, generationLog.length - GENERATION_LOG_MAX); };

  const emit = (event: SessionEvent) => { for (const listener of [...listeners]) { try { listener(event); } catch { /* Listener faults never reach the player. */ } } };
  const setState = (next: ControllerState) => { state = next; emit({ type: 'state', state, generation }); };
  const later = (fn: () => void, ms: number) => { const id = clock.set(fn, ms); timers.push(id); return id; };
  const clearTimers = () => { for (const id of timers) clock.clear(id); timers = []; bufferingTimer = null; };
  const sleep = (ms: number) => new Promise<void>(resolve => { clock.set(resolve, ms); });
  const cancelWaiters = () => { const pending = waiters; waiters = []; for (const w of pending) w('cancelled'); };
  function wait<T>(executor: (resolve: Waiter<T>) => void): Promise<T | 'cancelled'> {
    return new Promise<T | 'cancelled'>(resolve => {
      let settled = false;
      const once = (value: T | 'cancelled') => { if (!settled) { settled = true; waiters = waiters.filter(w => w !== cancel); resolve(value); } };
      const cancel: Waiter<'cancelled'> = () => once('cancelled');
      waiters.push(cancel);
      executor(once as Waiter<T>);
    });
  }

  function onTime(gen: number, ms: number): void {
    if (gen !== generation || !Number.isFinite(ms) || ms < 0) return;
    const jump = policy.forwardJumpMs ?? 120000;
    if (!verifying && state === 'playing' && current?.kind === 'vod' && ms - lastTime > jump && clock.now() > seekGraceUntil) {
      // A VOD clock leaping ahead without a seek (bad segment timestamps, a broken playlist) would skip the
      // film or reach a false end. Undo it once; a second leap is a source fault and goes to recovery.
      if (jumpsUndone++ === 0) { const back = lastTime; seekGraceUntil = clock.now() + 5000; try { port.seekTo(back, () => undefined, () => undefined); } catch { /* recovery below on repeat */ } return; }
      void midstream(gen, 'FORWARD_JUMP', 'position-jump'); return;
    }
    if (ms !== lastTime) { lastTime = ms; lastChangeAt = clock.now(); }
    const cues = external?.remote && externalOn ? sidecars.get(external.files[chosen]?.url ?? '')?.cues : null;
    if (cues) {
      const i = cueIndexAt(cues, ms);
      if (i !== lastCue) { lastCue = i; const c = i >= 0 ? cues[i]! : null; emit({ type: 'subtitle', text: c ? c.text : '', durationMs: c ? Math.max(500, c.endMs - ms) : 0, generation: gen }); }
    }
    if (verifying) {
      if (firstTime === null) firstTime = ms;
      else if (ms - firstTime >= policy.verifyAdvanceMs && !buffering) { const v = verifying; verifying = null; v.done('ok'); }
    }
    let duration = 0;
    try { duration = port.getDuration(); } catch { /* Duration is optional feedback. */ }
    emit({ type: 'position', ms, durationMs: Number.isFinite(duration) && duration > 0 ? duration : 0, generation: gen });
  }

  function listenerFor(gen: number) {
    return {
      oncurrentplaytime: (ms: number) => onTime(gen, ms),
      onbufferingstart: () => {
        if (gen !== generation) return;
        buffering = true;
        // Buffering after a seek LORI asked for is expected, not a stall (TV acceptance 2026-12-12: three ±10 s presses
        // with normal buffering handed the film to another version).
        if (state === 'playing' && current && bufferingSince === null && clock.now() > seekGraceUntil) bufferingSince = clock.now();
        if (state === 'playing') emit({ type: 'buffering', active: true, generation: gen });
        if (state === 'playing' && current) {
          const limit = current.kind === 'live' ? policy.bufferingLiveMs : policy.bufferingVodMs;
          if (bufferingTimer !== null) clock.clear(bufferingTimer);
          bufferingTimer = later(() => { void midstream(gen, 'STALL', 'buffering-timeout'); }, limit);
        }
      },
      onbufferingcomplete: () => {
        if (gen !== generation) return;
        if (buffering && state === 'playing') emit({ type: 'buffering', active: false, generation: gen });
        buffering = false;
        lastChangeAt = clock.now();
        if (bufferingTimer !== null) { clock.clear(bufferingTimer); bufferingTimer = null; }
        const since = bufferingSince; bufferingSince = null;
        const rule = policy.repeatedStall;
        if (rule && since !== null && state === 'playing' && clock.now() - since >= rule.minMs) {
          const now = clock.now();
          stallTimes = [...stallTimes.filter(t => now - t < rule.windowMs), now];
          if (stallTimes.length >= rule.count) { stallTimes = []; void midstream(gen, 'STALL', 'repeated-stalls', false, true); }
        }
      },
      onerror: (error: unknown) => {
        if (gen !== generation) return;
        const code = avPlayErrorCode(error);
        if (verifying) { const v = verifying; verifying = null; v.code = code; v.done('NATIVE_ERROR'); return; }
        if (state === 'playing' || state === 'paused') void midstream(gen, 'NATIVE_ERROR', code);
      },
      onsubtitlechange: (duration: number, text: string) => {
        if (gen !== generation) return;
        if (external && !externalOn) return; // Packaged subtitles stay hidden until the viewer turns them on.
        // Untrusted stream text: strip markup, collapse whitespace, bound the length.
        const clean = String(text ?? '').replace(/<[^>]*>/g, '').replace(/\s+/g, ' ').trim().slice(0, 300);
        const ms = Number(duration);
        emit({ type: 'subtitle', text: clean, durationMs: Number.isFinite(ms) && ms > 0 ? Math.min(ms, 10000) : 4000, generation: gen });
      },
      onstreamcompleted: () => {
        if (gen !== generation || !current) return;
        if (current.kind === 'live') { void midstream(gen, 'STALL', 'live-stream-completed'); return; }
        clearTimers();
        setState('ended');
        emit({ type: 'ended', generation: gen });
      },
    };
  }

  async function releaseNative(): Promise<'released' | 'stuck'> {
    if (prepPending && !policy.closeDuringPrepare) {
      await Promise.race([prepPending, sleep(policy.releaseMs)]);
    }
    let native = 'UNKNOWN';
    try { native = port.getState(); } catch { /* Treated as not NONE. */ }
    if (native === 'NONE') { logGeneration({ generation, event: 'native-none' }); return 'released'; }
    if (native === 'READY' || native === 'PLAYING' || native === 'PAUSED') { try { port.stop(); } catch { /* Close still runs. */ } }
    try { port.close(); } catch { /* Confirmed by state below. */ }
    const deadline = clock.now() + policy.releaseMs;
    for (;;) {
      let after = 'UNKNOWN';
      try { after = port.getState(); } catch { /* Not NONE. */ }
      if (after === 'NONE') { logGeneration({ generation, event: 'native-none' }); return 'released'; }
      if (clock.now() >= deadline) { logGeneration({ generation, event: 'release-stuck' }); return 'stuck'; }
      await sleep(50);
    }
  }

  const cancelledStart: StartResult = { ok: false, failure: 'CANCELLED', code: 'released' };
  async function failWith(failure: FailureClass, code: string): Promise<StartResult> {
    clearTimers();
    verifying = null;
    const gen = generation, released = await releaseNative();
    if (gen !== generation) return cancelledStart; // release() ran meanwhile and owns the state now.
    if (released === 'stuck') { setState('stuck'); return { ok: false, failure: 'RELEASE_FAILED', code: 'release-not-none' }; }
    setState('idle');
    return { ok: false, failure, code };
  }

  let external: { label: string; remote: boolean; files: Array<{ url: string; label: string }> } | null = null, externalOn = false, chosen = 0;
  // Remote sidecar cues, cached by URL across recovery reopens; lastCue avoids re-emitting the same cue.
  const sidecars = new Map<string, { cues: Cue[] | null }>(); let lastCue = -1;
  const loadCues = (url: string | undefined) => {
    if (!url || sidecars.has(url) || !options.loadSidecar) return;
    const entry: { cues: Cue[] | null } = { cues: null }; sidecars.set(url, entry);
    // A failed file is forgotten, so choosing that language again retries it.
    void options.loadSidecar(url).then(c => { if (c) entry.cues = c; else sidecars.delete(url); }, () => { sidecars.delete(url); });
  };
  async function openAndVerify(request: PlaybackRequest, positionMs: number | null, limitMs = Infinity): Promise<StartResult> {
    const until = clock.now() + limitMs, before = generation;
    /** A policy limit shortened to what is left of this start; `cut` tells which of the two ended the wait. */
    const within = (ms: number) => { const left = Math.max(0, until - clock.now()); return { ms: Math.min(ms, left), cut: left < ms }; };
    if (options.allowUrl && !options.allowUrl(request.url)) return { ok: false, failure: 'OPEN_FAILED', code: 'url-not-approved' };
    let native = 'UNKNOWN';
    try { native = port.getState(); } catch { /* Handled below. */ }
    if (native !== 'NONE' && await releaseNative() === 'stuck') { setState('stuck'); return { ok: false, failure: 'PLAYER_STUCK', code: 'not-none-before-open' }; }
    if (before !== generation) return cancelledStart;
    if (within(1).cut) return { ok: false, failure: 'PREPARE_TIMEOUT', code: DEADLINE_CODE };
    const gen = ++generation;
    logGeneration({ generation: gen, event: 'open' });
    buffering = false; bufferingSince = null; firstTime = null; lastTime = 0; lastChangeAt = clock.now();
    setState('opening');
    try { port.open(request.url); } catch (error) { return failWith('OPEN_FAILED', avPlayErrorCode(error)); }
    try {
      port.setListener(listenerFor(gen));
      port.setDisplayRect(...rect());
      port.setDisplayMethod?.('PLAYER_DISPLAY_MODE_LETTER_BOX');
    } catch (error) { return failWith('OPEN_FAILED', avPlayErrorCode(error)); }
    external = null;
    const sub = request.externalSubtitle, path = sub ? subtitlePath(sub.url) : null;
    if (sub && path && port.setExternalSubtitlePath && (!options.allowUrl || options.allowUrl(sub.url))) {
      try { port.setExternalSubtitlePath(path); external = { label: sub.language.slice(0, 16) || 'sub', remote: false, files: [] }; } catch { external = null; }
    } else if (sub && !path && sub.url.toLowerCase().startsWith("https://") && options.loadSidecar && (!options.allowUrl || options.allowUrl(sub.url))) {
      const files = [sub, ...(request.moreSubtitles ?? [])].filter(s => s.url.toLowerCase().startsWith('https://') && (!options.allowUrl || options.allowUrl(s.url))).slice(0, MAX_SIDECARS).map(s => ({ url: s.url, label: s.language.slice(0, 16) || 'sub' }));
      external = { label: files[0]!.label, remote: true, files }; lastCue = -1;
      for (const url of sidecars.keys()) if (!files.some(f => f.url === url)) sidecars.delete(url);
      loadCues(files[chosen]?.url);
    }
    setState('preparing');
    let prepareError = 'unknown';
    const prepareLimit = within(policy.startupMs);
    const preparation = wait<'ready' | 'error' | 'timeout'>(resolve => {
      const timer = later(() => resolve('timeout'), prepareLimit.ms);
      const native = new Promise<void>(settle => {
        try {
          port.prepareAsync(() => { clock.clear(timer); settle(); resolve('ready'); },
            error => { clock.clear(timer); prepareError = avPlayErrorCode(error); settle(); resolve('error'); });
        } catch (error) { clock.clear(timer); prepareError = avPlayErrorCode(error); settle(); resolve('error'); }
      });
      prepPending = native.then(() => { prepPending = null; });
    });
    const prepared = await preparation;
    if (prepared === 'cancelled' || gen !== generation) return { ok: false, failure: 'CANCELLED', code: 'released' };
    if (prepared === 'timeout') return failWith('PREPARE_TIMEOUT', prepareLimit.cut ? DEADLINE_CODE : 'startup-deadline');
    if (prepared === 'error') return failWith('NATIVE_ERROR', prepareError);
    if (request.kind === 'vod' && positionMs !== null && positionMs > 0) {
      const sought = await wait<boolean>(resolve => {
        const timer = later(() => resolve(false), within(policy.startupMs).ms);
        try { port.seekTo(positionMs, () => { clock.clear(timer); resolve(true); }, () => { clock.clear(timer); resolve(false); }); }
        catch { clock.clear(timer); resolve(false); }
      });
      if (sought === 'cancelled' || gen !== generation) return { ok: false, failure: 'CANCELLED', code: 'released' };
    }
    try { port.play(); } catch (error) { return failWith('NATIVE_ERROR', avPlayErrorCode(error)); }
    setState('starting');
    const verifyLimit = within(policy.verifyDeadlineMs);
    const verdict = await wait<'ok' | FailureClass>(resolve => {
      verifying = { done: resolve, code: 'unknown' };
      later(() => { if (verifying) { verifying = null; resolve('NO_CLOCK_ADVANCE'); } }, verifyLimit.ms);
      const poll = () => {
        if (gen !== generation || !verifying) return;
        try { onTime(gen, port.getCurrentTime()); } catch { /* Callback path still works. */ }
        later(poll, 250);
      };
      later(poll, 250);
    });
    if (verdict === 'cancelled' || gen !== generation) return { ok: false, failure: 'CANCELLED', code: 'released' };
    // Still waiting for data is a slow server, not a decoder that cannot play the file: the code keeps the two apart.
    if (verdict !== 'ok') return failWith(verdict, verdict === 'NATIVE_ERROR' ? 'native-error-during-start' : verifyLimit.cut ? DEADLINE_CODE : buffering ? 'still-buffering' : 'clock-did-not-advance');
    setState('playing');
    watchdog(gen);
    return { ok: true, generation: gen };
  }

  function watchdog(gen: number): void {
    const tick = () => {
      if (gen !== generation) return;
      if (state === 'playing' && !buffering && !recovering) {
        try { onTime(gen, port.getCurrentTime()); } catch { /* Measured by callbacks. */ }
        if (clock.now() - lastChangeAt >= policy.frozenMs) { void midstream(gen, 'FROZEN_FRAME', 'clock-frozen'); return; }
      }
      later(tick, policy.watchdogTickMs);
    };
    later(tick, policy.watchdogTickMs);
  }

  function budgetAllows(force: boolean): boolean {
    if (!current) return false;
    // A network change is free only while its own window budget lasts; then it counts like any reopen.
    if (force && networkBudget.take()) return true;
    if (current.kind === 'live') {
      const now = clock.now();
      reopenTimes = reopenTimes.filter(at => now - at < policy.liveReopens.windowMs);
      if (reopenTimes.length >= policy.liveReopens.max) return false;
      reopenTimes.push(now);
      return true;
    }
    if (vodReopensUsed >= policy.vodReopens) return false;
    vodReopensUsed++;
    return true;
  }

  /** `nextVersion`: the source itself keeps failing (repeated stalls), so no same-source reopen: hand over at once. */
  async function midstream(gen: number, reason: FailureClass, code: string, force = false, nextVersion = false): Promise<void> {
    if (gen !== generation || recovering || !current) return;
    recovering = true; reopenOnResume = false;
    const request = current, wasPaused = state === 'paused';
    const positionMs = request.kind === 'vod' ? lastTime : 0;
    clearTimers();
    verifying = null;
    if (nextVersion || !budgetAllows(force)) {
      const released = await releaseNative();
      if (gen !== generation) return; // Closed meanwhile: the old session reports nothing any more.
      recovering = false;
      setState(released === 'stuck' ? 'stuck' : 'idle');
      emit({ type: 'failed', failure: released === 'stuck' ? 'RELEASE_FAILED' : reason, code, positionMs, generation: gen });
      return;
    }
    recoveryAttempt++;
    setState('recovering');
    emit({ type: 'recovering', reason, attempt: recoveryAttempt, generation: gen });
    const released = await releaseNative();
    if (gen !== generation) return;
    if (released === 'stuck') {
      recovering = false; setState('stuck');
      emit({ type: 'failed', failure: 'RELEASE_FAILED', code: 'release-not-none', positionMs, generation: gen });
      return;
    }
    await sleep(backoffDelayMs(recoveryAttempt - 1, { baseMs: policy.reopenDelayMs, maxMs: REOPEN_BACKOFF_MAX_MS, ...(options.random ? { random: options.random } : {}) }));
    if (gen !== generation) return;
    const result = await openAndVerify(request, request.kind === 'vod' ? Math.max(0, positionMs - 10000) : null);
    if (!result.ok && result.failure === 'CANCELLED') return;
    recovering = false;
    if (result.ok) {
      if (wasPaused) { try { port.pause(); setState('paused'); } catch { /* It plays; the button says so. */ } } // A paused film stays paused.
      emit({ type: 'recovered', generation: result.generation });
    }
    else emit({ type: 'failed', failure: result.failure, code: result.code, positionMs, generation });
  }

  async function release(): Promise<'released' | 'stuck'> {
    // 'stuck' is asked again: Back repeats the bounded Stop+Close, and a player that let go in the meantime is usable.
    const mine = ++generation;
    clearTimers();
    verifying = null; rectOverride = null; recovering = false; reopenOnResume = false;
    cancelWaiters();
    setState('releasing');
    const result = await releaseNative();
    if (mine !== generation) return result; // A second release took over and reports the state.
    current = null;
    setState(result === 'released' ? 'idle' : 'stuck');
    return result;
  }

  return {
    async start(request: PlaybackRequest): Promise<StartResult> {
      if (state === 'stuck' && port.getState() !== 'NONE') return { ok: false, failure: 'PLAYER_STUCK', code: 'stuck' };
      if (state !== 'idle' && state !== 'ended') return { ok: false, failure: 'BUSY', code: state };
      current = request; networkLost = false; stallTimes = []; reopenTimes = []; vodReopensUsed = 0; jumpsUndone = 0; recoveryAttempt = 0; networkBudget.reset(); externalOn = false; chosen = 0;
      return openAndVerify(request, request.startPositionMs, request.limitMs);
    },
    release,
    pause(): boolean {
      if (state !== 'playing') return false;
      try { port.pause(); } catch { return false; }
      setState('paused');
      return true;
    },
    resume(): boolean {
      if (state !== 'paused') return false;
      // The connection changed while paused: it is opened again now that the viewer asks for it, not before.
      if (reopenOnResume) { reopenOnResume = false; lastTime = positionAtLoss; setState('playing'); void midstream(generation, 'STALL', 'network-change', true); return true; }
      try { port.play(); } catch { return false; }
      lastChangeAt = clock.now();
      setState('playing');
      return true;
    },
    seekBy(deltaMs: number): boolean {
      if (!current || current.kind !== 'vod' || (state !== 'playing' && state !== 'paused')) return false;
      let duration = 0, position = 0;
      try { duration = port.getDuration(); position = port.getCurrentTime(); } catch { return false; }
      if (!(duration > 0)) return false;
      const target = Math.max(0, Math.min(duration - 1000, position + deltaMs));
      seekGraceUntil = clock.now() + 5000;
      try { port.seekTo(target, () => { lastChangeAt = clock.now(); }, () => { /* Seek failure keeps playback. */ }); } catch { return false; }
      return true;
    },
    /** Resize the ONE active surface (mini player); null = full screen. False when nothing plays or the TV refused. */
    resize(r: [number, number, number, number] | null): boolean {
      if (state !== 'playing' && state !== 'paused') return false;
      const prev = rectOverride; rectOverride = r;
      try { port.setDisplayRect(...rect()); return true; } catch { rectOverride = prev; return false; }
    },
    /** The raw VIDEO track (measured height/codec for source learning); empty when not playing. */
    videoTrack(): AvPlayTrack[] {
      if (state !== 'playing' && state !== 'paused') return [];
      try { return (port.getTotalTrackInfo?.() ?? []).filter(t => String(t.type).toUpperCase() === 'VIDEO').slice(0, 1); } catch { return []; }
    },
    tracks(): TrackInfo {
      let info: AvPlayTrack[] = [];
      try { info = port.getTotalTrackInfo?.() ?? []; } catch { info = []; }
      // S1 H11 (UE50M70HAUXXH): extra_info is a JSON string carrying `language` (audio) or `track_lang` (text).
      const label = (t: AvPlayTrack, n: number) => {
        const raw = String(t.extra_info ?? '');
        try { const x = JSON.parse(raw) as Record<string, unknown>; const lang = String(x.language ?? x.track_lang ?? '').trim(); return lang && lang !== 'und' ? lang.slice(0, 16) : `${n + 1}`; } catch { return raw.slice(0, 16) || `${n + 1}`; }
      };
      const pick = (types: string[]) => info.filter(t => types.includes(t.type)).map((t, n) => ({ index: t.index, label: label(t, n) }));
      return { audio: pick(['AUDIO']), text: external ? (external.remote ? external.files.map((f, n) => ({ index: EXTERNAL_TEXT - n, label: f.label })) : [{ index: EXTERNAL_TEXT, label: external.label }]) : pick(['TEXT', 'SUBTITLE']) };
    },
    /** S1 H11: setSelectTrack throws InvalidStateError in READY; it works while PLAYING (and PAUSED per the API). */
    selectAudio(index: number): boolean {
      if (!port.setSelectTrack || (state !== 'playing' && state !== 'paused')) return false;
      try { port.setSelectTrack('AUDIO', index); return true; } catch { return false; }
    },
    selectSubtitle(index: number | 'off'): boolean {
      if (state !== 'playing' && state !== 'paused') return false;
      try {
        if (external?.remote && (index === 'off' || external.files[EXTERNAL_TEXT - index])) {
          externalOn = index !== 'off'; lastCue = -1;
          if (index !== 'off') { chosen = EXTERNAL_TEXT - index; loadCues(external.files[chosen]!.url); }
          emit({ type: 'subtitle', text: '', durationMs: 0, generation }); return true; // The previous language disappears at once.
        }
        if (index === 'off') { if (!port.setSilentSubtitle) return false; port.setSilentSubtitle(true); externalOn = false; return true; }
        if (index === EXTERNAL_TEXT) { if (!external || !port.setSilentSubtitle) return false; port.setSilentSubtitle(false); externalOn = true; return true; }
        if (!port.setSelectTrack) return false;
        port.setSelectTrack('TEXT', index); port.setSilentSubtitle?.(false); return true;
      } catch { return false; }
    },
    /** R3: a network change reopens without consuming the reopen budget. */
    notifyNetwork(online: boolean): void {
      if (!online) { networkLost = true; return; }
      if (networkLost && state === 'paused') { networkLost = false; reopenOnResume = true; positionAtLoss = lastTime; return; }
      if (networkLost && state === 'playing') { networkLost = false; void midstream(generation, 'STALL', 'network-change', true); }
      networkLost = false;
    },
    onEvent(listener: (event: SessionEvent) => void): () => void { listeners.add(listener); return () => listeners.delete(listener); },
    state: () => state,
    /** Length reported by the player for the current session; 0 when unknown. */
    durationMs(): number {
      if (state !== 'playing' && state !== 'paused') return 0;
      try { const d = port.getDuration(); return Number.isFinite(d) && d > 0 ? d : 0; } catch { return 0; }
    },
    generationLog: () => generationLog.slice(),
    policy,
  };
}
export type SessionController = ReturnType<typeof createSessionController>;
