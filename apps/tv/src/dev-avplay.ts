import type { PlaybackPort, PlaybackState } from './dev-playback';

interface AvPlay {
  getState(): string;
  open(uri: string): void;
  setListener(listener: { onerror(error?: unknown): void; onstreamcompleted(): void; oncurrentplaytime(time: number): void }): void;
  setDisplayRect(x: number, y: number, width: number, height: number): void;
  setDisplayMethod(method: 'PLAYER_DISPLAY_MODE_LETTER_BOX'): void;
  prepareAsync(ready: () => void, failed: (error?: unknown) => void): void;
  play(): void;
  pause(): void;
  stop(): void;
  close(): void;
  getCurrentTime?(): number;
  getDuration?(): number;
  seekTo?(time: number, ready: () => void, failed: (error?: unknown) => void): void;
}

export interface AvPlayEnvironment {
  webapis?: { avplay?: AvPlay };
  tizen?: { application?: { getCurrentApplication(): { exit(): void } }; filesystem?: {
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
  diagnose: (message: string) => void = () => {},
  position: (time: number, duration: number) => void = () => {},
  testMissingFixture = false,
): PlaybackPort & { seek(offset: number): void } {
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
  let duration = 0;
  const reportPosition = (time: number) => {
    if (!closing && !released && !failed && Number.isFinite(time) && time >= 0 && duration > 0) {
      position(Math.min(time, duration), duration);
    }
  };
  const fault = (stage: string, error?: unknown) => {
    if (closing || released) return;
    failed = true;
    const name = typeof error === 'object' && error !== null && 'name' in error ? error.name : error;
    const code = typeof name === 'string' && /^(?:PLAYER_ERROR_[A-Z0-9_]+|[A-Za-z]+Error)$/.test(name) ? name : 'unknown';
    diagnose(`AVPlay ${stage}: ${code} (${pending ? 'operation pending' : av.getState()})`);
    report('error');
  };
  return {
    async play() {
      if (closing || released || failed) throw new Error('AVPlay session unavailable');
      if (pending) return false;
      let stage = 'resolve fixture';
      try {
      if (av.getState() === 'NONE') {
        const path = testMissingFixture ? 'wgt-package/intentional-missing-test.mp4' : fixturePath;
        if (!fs.pathExists(path) || !fs.isFile(path) || testMissingFixture) throw new Error('Missing local fixture');
        const uri = fs.toURI(path);
        if (!uri || typeof uri !== 'string') throw new Error('Invalid local fixture URI');
        stage = 'open';
        av.open(uri);
        stage = 'configure';
        av.setListener({ onerror: error => fault('runtime', error), oncurrentplaytime: reportPosition, onstreamcompleted() {
          if (!closing && !released && !failed) report('ended');
        } });
        av.setDisplayRect(...rect());
        av.setDisplayMethod('PLAYER_DISPLAY_MODE_LETTER_BOX');
        stage = 'prepare';
        const preparation = new Promise<void>((resolve, reject) => av.prepareAsync(resolve, reject));
        pending = preparation.then(() => {}, () => {});
        void pending.then(() => { pending = undefined; });
        await bounded(preparation, timeoutMs);
        if (!closing && !failed && av.getDuration) {
          try {
            const value = av.getDuration();
            if (Number.isFinite(value) && value > 0) { duration = value; reportPosition(0); }
          } catch { /* Timing feedback is optional. */ }
        }
      }
      stage = 'play';
      if (!closing && !released && !failed) av.play();
      } catch (error) {
        fault(stage, error);
        throw error;
      }
    },
    pause() {
      if (pending || closing || released || av.getState() !== 'PLAYING') return false;
      av.pause();
    },
    seek(offset) {
      if (pending || closing || released || failed || !av.seekTo || !av.getCurrentTime || !duration ||
          !['PLAYING', 'PAUSED'].includes(av.getState())) return;
      const operation = new Promise<number>((resolve, reject) => {
        const current = av.getCurrentTime!();
        if (!Number.isFinite(current) || current < 0) throw new Error('Position unavailable');
        const target = Math.max(0, Math.min(duration - 1, current + offset));
        av.seekTo!(target, () => resolve(target), reject);
      });
      pending = operation.then(() => {}, () => {});
      void pending.then(() => { pending = undefined; });
      void bounded(operation, timeoutMs).then(reportPosition, error => fault('seek', error));
    },
    async release() {
      if (released) return;
      closing = true;
      // R6 queues cleanup until prepareAsync settles. A timeout keeps ownership
      // and prevents a second session until a later close can actually succeed.
      if (pending) await bounded(pending, timeoutMs);
      if (av.getState() === 'NONE') {
        released = true;
        owners.delete(av);
        return;
      }
      try {
        if (['READY', 'PLAYING', 'PAUSED'].includes(av.getState())) av.stop();
      } catch { diagnose('AVPlay stop failed; attempting close.'); }
      av.close();
      if (av.getState() !== 'NONE') throw new Error('AVPlay did not close');
      released = true;
      owners.delete(av);
    },
  };
}
