export type LiveChannel = 'A' | 'B';
export const liveOrigin = 'https://hls-test.onlinemenu.al';
export const liveSources = Object.freeze({
  A: `${liveOrigin}/phase10b/a/index.m3u8`,
  B: `${liveOrigin}/phase10b/b/index.m3u8`,
});

export interface LiveAvPlay {
  getState(): string;
  open(url: string): void;
  setDisplayRect(x: number, y: number, width: number, height: number): void;
  setListener(listener: {
    oncurrentplaytime(ms: number): void;
    onbufferingstart(): void;
    onbufferingcomplete(): void;
    onstreamcompleted(): void;
    onerror(error: unknown): void;
  }): void;
  prepareAsync(ready: () => void, failed: (error: unknown) => void): void;
  play(): void;
  pause?(): void;
  stop(): void;
  close(): void;
}

type State = 'Ready' | 'Preparing' | 'Buffering' | 'Playing' | 'Paused' | 'Stopping' | 'Recovering' | 'Error';
const owners = new WeakSet<LiveAvPlay>();
const startupMs = 15000;
const stallMs = 20000;
const pauseLimitMs = 20000;
const releaseMs = 15000;

export function createLivePilot(av: LiveAvPlay, rect: () => [number, number, number, number],
  render: (state: State, message: string, events: readonly string[]) => void,
  now = () => performance.now()) {
  let state: State = 'Ready';
  let channel: LiveChannel | undefined;
  let visible = true;
  let generation = 0;
  let release: Promise<boolean> | undefined;
  let pending: Promise<void> | undefined;
  let watchdog: ReturnType<typeof setTimeout> | undefined;
  let retry: ReturnType<typeof setTimeout> | undefined;
  let pausedAt = 0;
  let owns = false;
  let recovered = false;
  const events: string[] = [];

  function show(next: State, message: string): void {
    state = next;
    if (events.length === 32) events.shift();
    events.push(`${Math.round(now())}ms ${channel ?? '-'} ${next}: ${message}`);
    render(next, message, [...events]);
  }

  function releasePlayer(): Promise<boolean> {
    if (release) return release;
    if (!owns) return Promise.resolve(true);
    show('Stopping', 'Releasing player');
    release = (async () => {
      // Yield before cleanup so even a synchronous native failure clears this release slot.
      await Promise.resolve();
      if (pending) {
        let timer: ReturnType<typeof setTimeout> | undefined;
        const settled = await Promise.race([
          pending.then(() => true),
          new Promise<boolean>(resolve => { timer = setTimeout(() => resolve(false), releaseMs); }),
        ]).finally(() => clearTimeout(timer));
        if (!settled) return false;
      }
      const nativeState = av.getState();
      if (['READY', 'PLAYING', 'PAUSED'].includes(nativeState)) {
        try { av.stop(); } catch { /* Close still gets a chance to release ownership. */ }
      }
      if (av.getState() !== 'NONE') av.close();
      if (av.getState() !== 'NONE') return false;
      owners.delete(av);
      owns = false;
      return true;
    })().catch(() => false).finally(() => { release = undefined; });
    return release;
  }

  function cancel(): number {
    clearTimeout(watchdog);
    clearTimeout(retry);
    retry = undefined;
    return ++generation;
  }

  async function stop(): Promise<boolean> {
    const token = cancel();
    const closed = await releasePlayer();
    if (token === generation) show(closed ? 'Ready' : 'Error', closed ? 'Choose a channel' : 'Release failed. Retry Stop or exit the app.');
    return closed && token === generation;
  }

  async function fail(token: number, reason: string): Promise<void> {
    if (token !== generation) return;
    const recovery = cancel();
    show('Error', reason);
    const closed = await releasePlayer();
    if (recovery !== generation) return;
    if (!closed) {
      show('Error', 'Release failed. Retry Stop or exit the app.');
      return;
    }
    if (recovered || !visible || !channel) {
      show('Error', reason + '. Select a channel to retry.');
      return;
    }
    recovered = true;
    const selected = channel;
    show('Recovering', reason + '. Reopening once.');
    retry = setTimeout(() => {
      retry = undefined;
      if (visible && recovery === generation) open(selected, recovery);
    }, 500);
  }

  let resumeSession: (() => void) | undefined;
  function open(selected: LiveChannel, token: number): void {
    let playing = false;
    let highWater = -1;
    let progressed = false;
    let stableSince: number | undefined;
    let stableMediaTime = 0;
    const active = () => token === generation && visible;
    const arm = (duration: number, reason: string) => {
      clearTimeout(watchdog);
      watchdog = setTimeout(() => { void fail(token, reason); }, duration);
    };
    resumeSession = () => {
      if (!active()) return;
      try {
        highWater = -1;
        progressed = false;
        stableSince = undefined;
        show('Buffering', 'Resuming live playback');
        arm(startupMs, 'Resume timed out');
        av.play();
      } catch { void fail(token, 'Native resume failed'); }
    };
    try {
      if (owners.has(av) || av.getState() !== 'NONE') throw new Error('Player busy');
      owners.add(av);
      owns = true;
      show('Preparing', 'Opening live channel');
      arm(startupMs, 'Startup timed out');
      av.open(liveSources[selected]);
      av.setDisplayRect(...rect());
      av.setListener({
        oncurrentplaytime(ms) {
          if (!active() || !playing || state === 'Paused' || !Number.isFinite(ms) || ms < 0 || ms <= highWater) return;
          const previous = highWater;
          highWater = ms;
          if (previous < 0) return;
          progressed = true;
          const time = now();
          if (stableSince === undefined) {
            stableSince = time;
            stableMediaTime = ms;
          } else if (time - stableSince >= stallMs && ms - stableMediaTime >= stallMs) {
            recovered = false;
          }
          arm(stallMs, 'Playback stalled');
          if (state !== 'Playing') show('Playing', 'Live clock advancing');
        },
        onbufferingstart() {
          if (active() && state !== 'Paused' && state !== 'Buffering') {
            stableSince = undefined;
            show('Buffering', 'Waiting for media');
          }
        },
        onbufferingcomplete() {
          if (active() && state === 'Buffering') show('Buffering', progressed ? 'Awaiting advancing clock' : 'Awaiting first playback progress');
        },
        onstreamcompleted() { void fail(token, 'Live stream ended unexpectedly'); },
        onerror(error) {
          const code = typeof error === 'string' && /^PLAYER_ERROR_[A-Z0-9_]{1,48}$/.test(error) ? error : 'unclassified';
          void fail(token, `Native error ${code}`);
        },
      });
      const preparation = new Promise<void>((ready, failed) => av.prepareAsync(ready, failed));
      pending = preparation.then(() => {}, () => {});
      void preparation.then(() => {
        pending = undefined;
        if (!active()) return;
        try {
          playing = true;
          av.play();
        } catch { void fail(token, 'Native play failed'); }
      }, () => {
        pending = undefined;
        void fail(token, 'Native preparation failed');
      });
    } catch { void fail(token, 'Native setup failed'); }
  }

  let switching = false;
  async function select(selected: LiveChannel): Promise<boolean> {
    if (!visible || switching || release || (selected !== 'A' && selected !== 'B')) return false;
    if (channel === selected && ['Preparing', 'Buffering', 'Playing', 'Paused'].includes(state)) return false;
    switching = true;
    const token = cancel();
    try {
      const closed = await releasePlayer();
      if (token !== generation || !visible) return false;
      if (!closed) {
        show('Error', 'Release failed. Retry Stop or exit the app.');
        return false;
      }
      channel = selected;
      recovered = false;
      open(selected, token);
      return true;
    } finally { switching = false; }
  }

  show('Ready', 'Choose a channel');
  return {
    select,
    stop,
    pause() {
      if (state !== 'Playing' || !av.pause) return;
      const token = generation;
      try {
        if (av.getState() !== 'PLAYING') return;
        av.pause();
        if (token !== generation) return;
        clearTimeout(watchdog);
        pausedAt = now();
        show('Paused', 'Live window may expire');
      } catch { void fail(generation, 'Native pause failed'); }
    },
    resume() {
      if (state !== 'Paused' || !channel) return;
      if (now() - pausedAt >= pauseLimitMs) {
        show('Paused', 'Pause window expired. Select Go Live.');
        return;
      }
      resumeSession?.();
    },
    async goLive() {
      if (!channel || !visible || switching || release) return;
      const selected = channel;
      if (await stop()) await select(selected);
    },
    visibility(next: boolean) {
      visible = next;
      if (!visible) return stop();
    },
  };
}
