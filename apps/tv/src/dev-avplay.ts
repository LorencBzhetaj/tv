import type { PlaybackPort, PlaybackState } from './dev-playback';

interface AvPlay {
  getState(): string;
  open(uri: string): void;
  setListener(listener: { onerror(): void; onstreamcompleted(): void }): void;
  setDisplayRect(x: number, y: number, width: number, height: number): void;
  setDisplayMethod(method: 'PLAYER_DISPLAY_MODE_LETTER_BOX'): void;
  prepareAsync(ready: () => void, failed: () => void): void;
  play(): void;
  pause(): void;
  stop(): void;
  close(): void;
}

export interface AvPlayEnvironment {
  webapis?: { avplay?: AvPlay };
  tizen?: { filesystem?: {
    pathExists(path: string): boolean;
    isFile(path: string): boolean;
    toURI(path: string): string;
  } };
}

const owners = new WeakSet<AvPlay>();
const fixturePath = 'wgt-package/test-movie.mp4';

async function bounded<T>(pending: Promise<T>, timeoutMs: number): Promise<T> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    return await Promise.race([pending, new Promise<never>((_, reject) => {
      timer = setTimeout(() => reject(new Error('AVPlay preparation did not settle')), timeoutMs);
    })]);
  } finally { clearTimeout(timer); }
}

export function openDiagnosticAvPlay(
  environment: AvPlayEnvironment,
  rect: () => [number, number, number, number],
  report: (state: PlaybackState) => void,
  timeoutMs = 20000,
): PlaybackPort {
  const av = environment.webapis?.avplay;
  const fs = environment.tizen?.filesystem;
  if (!av || !fs || owners.has(av) || av.getState() !== 'NONE') {
    throw new Error('AVPlay is unavailable or already owned');
  }
  owners.add(av);
  let pending: Promise<void> | undefined;
  let closing = false;
  let released = false;
  let failed = false;
  const fault = () => {
    if (closing || released) return;
    failed = true;
    report('error');
  };
  return {
    async play() {
      if (closing || released || failed) throw new Error('AVPlay session unavailable');
      if (av.getState() === 'NONE') {
        if (!fs.pathExists(fixturePath) || !fs.isFile(fixturePath)) throw new Error('Missing local fixture');
        const uri = fs.toURI(fixturePath);
        if (!uri || typeof uri !== 'string') throw new Error('Invalid local fixture URI');
        av.open(uri);
        av.setListener({ onerror: fault, onstreamcompleted() {
          if (!closing && !released && !failed) report('ended');
        } });
        av.setDisplayRect(...rect());
        av.setDisplayMethod('PLAYER_DISPLAY_MODE_LETTER_BOX');
        const preparation = new Promise<void>((resolve, reject) =>
          av.prepareAsync(resolve, () => reject(new Error('AVPlay prepare failed'))));
        pending = preparation.then(() => {}, () => {});
        void pending.then(() => { pending = undefined; });
        try { await bounded(preparation, timeoutMs); } catch (error) {
          fault();
          throw error;
        }
      }
      if (!closing && !released && !failed) av.play();
    },
    pause() {
      if (pending || closing || released || av.getState() !== 'PLAYING') return false;
      av.pause();
    },
    async release() {
      if (released) return;
      closing = true;
      // R6 queues cleanup until prepareAsync settles. A timeout keeps ownership
      // and prevents a second session until a later close can actually succeed.
      if (pending) await bounded(pending, timeoutMs);
      try {
        if (['READY', 'PLAYING', 'PAUSED'].includes(av.getState())) av.stop();
      } finally {
        av.close();
        if (av.getState() !== 'NONE') throw new Error('AVPlay did not close');
        released = true;
        owners.delete(av);
      }
    },
  };
}
