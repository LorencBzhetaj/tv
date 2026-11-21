import { createPlayback } from './dev-playback';

export interface PilotAvPlay {
  getState(): string;
  open(url: string): void;
  setListener(listener: {
    onbufferingstart(): void;
    onbufferingprogress(percent: number): void;
    onbufferingcomplete(): void;
    onstreamcompleted(): void;
    onerror(error: unknown): void;
  }): void;
  setDisplayRect(x: number, y: number, width: number, height: number): void;
  prepareAsync(ready: () => void, failed: (error: unknown) => void): void;
  play(): void;
  pause(): void;
  getCurrentTime?(): number;
  getDuration?(): number;
  seekTo?(time: number, ready: () => void, failed: (error: unknown) => void): void;
  stop(): void;
  close(): void;
}

const owners = new WeakSet<PilotAvPlay>();
const labels = {idle:'Ready', loading:'Preparing', playing:'Playing', paused:'Paused', ended:'Completed', error:'Error'} as const;
type State = typeof labels[keyof typeof labels] | 'Buffering' | 'Stopping';

function deadline(task: Promise<void>, ms: number): Promise<void> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  return Promise.race([task, new Promise<void>((_, reject) => {
    timer = setTimeout(() => reject(new Error('Timeout')), ms);
  })]).finally(() => clearTimeout(timer));
}

export function createHlsPilot(av: PilotAvPlay, source: string, rect: () => [number, number, number, number],
  render: (state: State, events: readonly string[]) => void, timeoutMs = 20000) {
  const events: string[] = [];
  const started = performance.now();
  let state: State = 'Ready';
  let phase: State = 'Ready';
  let buffering = false;
  let stopping: Promise<boolean> | undefined;
  let seekSession: ((offset: number) => void) | undefined;
  function record(event: string): void {
    if (events.length === 32) events.shift();
    events.push(`${Math.round(performance.now() - started)}ms ${event}`);
    render(state, [...events]);
  }
  function show(next: State): void {
    state = next;
    record(next);
  }
  function errorCode(value: unknown): string {
    const name = typeof value === 'object' && value !== null && 'name' in value ? value.name : value;
    return typeof name === 'string' && /^(?:PLAYER_ERROR_[A-Z0-9_]{1,48}|InvalidStateError|InvalidAccessError|NotSupportedError)$/.test(name)
      ? name : 'unclassified';
  }
  const playback = createPlayback(report => {
    if (owners.has(av) || av.getState() !== 'NONE') throw new Error('Player unavailable');
    owners.add(av);
    let pending: Promise<void> | undefined;
    let closing = false;
    let released = false;
    let terminal = false;
    const active = () => !closing && !terminal;
    seekSession = offset => {
      if (!active() || pending || buffering || !av.seekTo || !av.getCurrentTime || !av.getDuration ||
          !['PLAYING', 'PAUSED'].includes(av.getState())) return;
      const seek = new Promise<void>((ready, fail) => {
        const current = av.getCurrentTime!();
        const duration = av.getDuration!();
        if (!Number.isFinite(current) || current < 0 || !Number.isFinite(duration) || duration < 1) {
          throw new Error('Timing unavailable');
        }
        av.seekTo!(Math.round(Math.max(0, Math.min(duration - 1, current + offset))), ready, fail);
      });
      pending = seek.then(() => {}, () => {});
      void pending.then(() => { pending = undefined; });
      void deadline(seek, timeoutMs).then(
        () => { if (active()) record('seek complete'); },
        error => {
          if (active()) {
            terminal = true;
            record(`seek error ${errorCode(error)}`);
            report('error');
          }
        },
      );
    };
    return {
      async play() {
        if (!active() || pending) return false;
        if (av.getState() === 'NONE') {
          av.open(source);
          record('open');
          av.setListener({
            onbufferingstart() { if (active()) { buffering = true; show('Buffering'); } },
            onbufferingprogress(percent) {
              if (active() && buffering && Number.isFinite(percent) && percent >= 0 && percent <= 100) record(`buffer ${Math.floor(percent)}%`);
            },
            onbufferingcomplete() { if (active() && buffering) { buffering = false; show(phase); } },
            onstreamcompleted() { if (active()) { terminal = true; report('ended'); } },
            onerror(error) { if (active()) { terminal = true; record(`native error ${errorCode(error)}`); report('error'); } },
          });
          av.setDisplayRect(...rect());
          const preparation = new Promise<void>((ready, fail) => av.prepareAsync(ready, fail));
          pending = preparation.then(() => {}, () => {});
          void pending.then(() => { pending = undefined; });
          try { await deadline(preparation, timeoutMs); }
          catch (error) {
            if (active()) { terminal = true; record(error instanceof Error && error.message === 'Timeout' ? 'prepare deadline' : `prepare error ${errorCode(error)}`); }
            throw error;
          }
        }
        if (!active()) return false;
        av.play();
      },
      pause() {
        if (!active() || pending || av.getState() !== 'PLAYING') return false;
        av.pause();
      },
      async release() {
        if (released) return;
        closing = true;
        if (pending) await deadline(pending, timeoutMs);
        try {
          if (['READY', 'PLAYING', 'PAUSED'].includes(av.getState())) av.stop();
        } catch { record('stop failed; trying close'); }
        if (av.getState() !== 'NONE') av.close();
        if (av.getState() !== 'NONE') throw new Error('Player did not close');
        released = true;
        owners.delete(av);
      },
    };
  }, next => {
    phase = labels[next];
    if (next === 'idle' || next === 'error' || next === 'ended' || next === 'paused') buffering = false;
    show(buffering ? 'Buffering' : phase);
    if (next === 'ended') queueMicrotask(() => {
      if (phase === 'Completed' && !stopping) void stop('Completed');
    });
  });
  function stop(result: State = 'Ready'): Promise<boolean> {
    if (stopping) return stopping;
    show('Stopping');
    stopping = (async () => {
      try { await playback.stop(); show(result); return true; }
      catch { show('Error'); record('release failed; retry Stop or exit app'); return false; }
    })().finally(() => { stopping = undefined; });
    return stopping;
  }
  show('Ready');
  return {
    play() { if (!stopping && state !== 'Error') return playback.play(); },
    pause() { if (!stopping) playback.pause(); },
    seek(offset: number) { if (!stopping) seekSession?.(offset); },
    stop,
  };
}
