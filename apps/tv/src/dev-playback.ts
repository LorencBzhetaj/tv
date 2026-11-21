export type PlaybackState = 'idle' | 'loading' | 'playing' | 'paused' | 'ended' | 'error';

export interface PlaybackPort {
  play(): Promise<void | false>;
  pause(): void | false;
  release(): void | Promise<void>;
}

export function createPlayback(open: (report: (state: PlaybackState) => void) => PlaybackPort,
  report: (state: PlaybackState) => void) {
  let session: PlaybackPort | undefined;
  let generation = 0;
  let operation = 0;
  let state: PlaybackState = 'idle';
  let closing: Promise<void> | undefined;
  const update = (next: PlaybackState) => { state = next; report(next); };

  function stop(): void | Promise<void> {
    if (closing) return closing;
    generation++;
    operation++;
    const released = () => { session = undefined; update('idle'); };
    try {
      const result = session?.release();
      if (result) {
        closing = result.then(released, error => { update('error'); throw error; })
          .finally(() => { closing = undefined; });
        return closing;
      }
      released();
    } catch (error) {
      update('error');
      throw error;
    }
  }

  async function play(): Promise<void> {
    if (closing || state === 'loading' || state === 'playing') return;
    if (state === 'error' || state === 'ended') {
      try { await stop(); } catch { return; }
      if (closing || (state as PlaybackState) !== 'idle') return;
    }
    const current = generation;
    const attempt = ++operation;
    const previous = state;
    update('loading');
    try {
      session ??= open(next => {
        if (current === generation && (next === 'error' || next === 'ended')) {
          operation++;
          update(next);
        }
      });
      const started = await session.play();
      if (attempt === operation) update(started === false ? previous : 'playing');
    } catch {
      if (attempt === operation) update('error');
    }
  }

  function pause(): void {
    if (!session || (state !== 'playing' && state !== 'loading')) return;
    try {
      if (session.pause() === false) return;
      operation++;
      update('paused');
    } catch {
      operation++;
      update('error');
    }
  }
  return { play, pause, stop };
}

/** Fixed development fixture. The caller never supplies a media URL. */
export function openDiagnosticVideo(video: HTMLVideoElement, report: (state: PlaybackState) => void): PlaybackPort {
  const ended = () => report('ended');
  const error = () => report('error');
  video.addEventListener('ended', ended);
  video.addEventListener('error', error);
  video.src = './test-movie.mp4';
  return {
    play: () => video.play(),
    pause: () => video.pause(),
    release() {
      video.removeEventListener('ended', ended);
      video.removeEventListener('error', error);
      video.pause();
      video.removeAttribute('src');
      video.load();
    },
  };
}
