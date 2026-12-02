// Browser stand-in for the AVPlay port over an HTML5 <video>, used only by the development build when
// webapis.avplay is absent (PC verification). It mirrors the AVPlay state names the session controller
// expects; it is not evidence of Samsung behaviour. The TV build uses platformAvPlay().
import type { AvPlayListener, AvPlayPort, NativeState } from '../player/avplay-port';

export function html5AvPlay(video: HTMLVideoElement): AvPlayPort {
  let state: NativeState = 'NONE', url = '', listener: AvPlayListener = {};
  let detach: Array<() => void> = [];
  const on = (type: string, fn: () => void) => { video.addEventListener(type, fn); detach.push(() => video.removeEventListener(type, fn)); };
  const unhook = () => { for (const d of detach) d(); detach = []; };
  return {
    getState: () => state,
    open(next) { if (state !== 'NONE') throw new Error('InvalidStateError'); url = next; state = 'IDLE'; },
    setListener(l) { listener = l; },
    setDisplayRect() { /* The <video> element is laid out by CSS. */ },
    prepareAsync(ready, failed) {
      if (state !== 'IDLE') { failed(new Error('InvalidStateError')); return; }
      unhook();
      on('loadedmetadata', () => { if (state === 'IDLE') { state = 'READY'; ready(); } });
      on('error', () => { if (state === 'IDLE') failed(new Error('PLAYER_ERROR_CONNECTION_FAILED')); else listener.onerror?.('PLAYER_ERROR_CONNECTION_FAILED'); });
      on('timeupdate', () => { if (state === 'PLAYING') listener.oncurrentplaytime?.(Math.round(video.currentTime * 1000)); });
      on('waiting', () => listener.onbufferingstart?.());
      on('playing', () => listener.onbufferingcomplete?.());
      on('ended', () => listener.onstreamcompleted?.());
      video.src = url; video.load();
    },
    play() { if (state === 'READY' || state === 'PAUSED') { state = 'PLAYING'; void video.play().catch(() => listener.onerror?.('PLAYER_ERROR_NOT_SUPPORTED_FILE')); } },
    pause() { if (state === 'PLAYING') { state = 'PAUSED'; video.pause(); } },
    seekTo(ms, done, failed) {
      if (state !== 'PLAYING' && state !== 'PAUSED' && state !== 'READY') { failed(new Error('InvalidStateError')); return; }
      const settle = () => { video.removeEventListener('seeked', settle); done(); };
      video.addEventListener('seeked', settle); video.currentTime = Math.max(0, ms / 1000);
    },
    stop() { if (state !== 'NONE') { video.pause(); state = 'IDLE'; } },
    close() { unhook(); video.pause(); video.removeAttribute('src'); video.load(); state = 'NONE'; },
    getCurrentTime: () => Math.round(video.currentTime * 1000),
    getDuration: () => (Number.isFinite(video.duration) ? Math.round(video.duration * 1000) : 0),
  };
}
