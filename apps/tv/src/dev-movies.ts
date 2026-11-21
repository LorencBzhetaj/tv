import { createPlayback, openDiagnosticVideo } from './dev-playback';
import { openDiagnosticAvPlay, type AvPlayEnvironment } from './dev-avplay';
import { createRemoteInput, installRemoteInput, type RemoteAction } from './input/remote-input';

const host = document.querySelector<HTMLElement>('#app')!;
const title = document.createElement('h1');
const description = document.createElement('p');
const controls = document.createElement('div');
const status = document.createElement('p');
status.setAttribute('role', 'status');
const video = document.createElement('video');
video.width = 640;
video.height = 360;
video.playsInline = true;
video.preload = 'none';
const environment = window as Window & AvPlayEnvironment;
const native = host.getAttribute?.('data-avplay') === 'required';
const filesystem = environment.tizen?.filesystem;
const nativeReady = typeof environment.webapis?.avplay?.getState === 'function' &&
  typeof filesystem?.pathExists === 'function' && typeof filesystem.isFile === 'function' &&
  typeof filesystem.toURI === 'function';
const surface = native ? document.createElement('object') : video;
if (native && surface instanceof HTMLObjectElement) {
  surface.type = 'application/avplayer';
  surface.width = '640';
  surface.height = '360';
}
host.append(title, description, surface, status, controls);
const timing = document.createElement('p');
if (native) host.append(timing);
const formatTime = (ms: number) => {
  const seconds = Math.floor(ms / 1000);
  return `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, '0')}`;
};
let nativePort: ReturnType<typeof openDiagnosticAvPlay> | undefined;
let testError = false;
let recoveredError = '';
const playback = createPlayback(report => native ? (nativePort = openDiagnosticAvPlay(environment, () => {
  const rect = surface.getBoundingClientRect();
  const x = 1920 / window.innerWidth;
  const y = 1080 / window.innerHeight;
  return [Math.round(rect.left * x), Math.round(rect.top * y),
    Math.round(rect.width * x), Math.round(rect.height * y)];
}, report, 20000, message => { diagnostic = message; }, (time, duration) => {
  timing.textContent = `${formatTime(time)} / ${formatTime(duration)}`;
}, testError)) : openDiagnosticVideo(video, report), state => {
  if (state === 'loading') diagnostic = '';
  status.textContent = state === 'error' ? 'The local test video is unavailable or unsupported.' : state;
  if (state === 'error' && diagnostic) status.textContent += ' ' + diagnostic;
  if (native && state === 'error' && testError) {
    testError = false;
    recoveredError = 'Offline error test: local fixture unavailable. Select Play to continue.';
    queueMicrotask(() => { if (screen === 'player') show('details'); });
  }
  if (native && state === 'ended') queueMicrotask(() => {
    if (screen === 'player') show('details');
  });
});
let diagnostic = '';
let screen: 'movies' | 'details' | 'player';
let lastBack = -Infinity;
let leaving = false;

function show(next: typeof screen): void {
  if (leaving) return;
  if (screen === 'player' && next !== 'player') {
    try {
      const release = playback.stop();
      if (release) {
        leaving = true;
        status.textContent = 'Closing player…';
        void release.then(() => { leaving = false; render(next); }, () => {
          leaving = false;
          status.textContent = 'Player did not close. Retry Stop / Close or exit and reopen the app.';
        });
        return;
      }
    } catch {
      status.textContent = 'Player did not close. Retry Stop / Close or exit and reopen the app.';
      return;
    }
  }
  render(next);
}

function render(next: typeof screen): void {
  screen = next;
  const player = next === 'player';
  surface.hidden = status.hidden = !player;
  timing.hidden = !player;
  timing.textContent = 'Position unavailable';
  title.textContent = next === 'movies' ? 'Movies' : next === 'details' ? 'Test Movie' : 'Video Player';
  description.textContent = 'Development only · 12-second local R6 diagnostic clip';
  controls.replaceChildren();
  function button(label: string, action: () => void): void {
    const control = document.createElement('button');
    control.type = 'button';
    control.textContent = label;
    control.addEventListener('click', action);
    controls.append(control);
  }
  if (next === 'movies') button('Test Movie', () => show('details'));
  else if (next === 'details') {
    if (!native || nativeReady) button('Play', () => { recoveredError = ''; show('player'); void playback.play(); });
    else description.textContent = 'Samsung AVPlay or packaged filesystem API unavailable.';
    if (native && nativeReady) button('Test offline error', () => { testError = true; show('player'); void playback.play(); });
    if (recoveredError) description.textContent = recoveredError;
    button('Back to Movies', () => show('movies'));
  } else {
    button('Play / Resume', () => { void playback.play(); });
    button('Pause', playback.pause);
    if (native && typeof environment.webapis?.avplay?.seekTo === 'function') {
      button('Seek Backward 3s', () => nativePort?.seek(-3000));
      button('Seek Forward 3s', () => nativePort?.seek(3000));
    }
    button('Stop / Close', () => show('details'));
    if (native) button('Exit test app', () => {
      try {
        const app = environment.tizen?.application?.getCurrentApplication();
        if (!app) throw new Error('Exit API unavailable');
        app.exit();
      } catch { status.textContent = 'Use Samsung Home to leave the test app.'; }
    });
  }
  controls.querySelector('button')?.focus();
}

show('movies');
function dispatch(action: RemoteAction): boolean {
  if (document.hidden) return false;
  if (action === 'back') {
    const now = performance.now();
    if (now - lastBack >= 450) {
      lastBack = now;
      if (screen === 'player') show('details');
      else if (screen === 'details') show('movies');
    }
    return true;
  }
  if (action === 'play' && screen === 'player') { void playback.play(); return true; }
  if (action === 'pause' && screen === 'player') { playback.pause(); return true; }
  const forward = action === 'down' || action === 'right';
  if (forward || action === 'up' || action === 'left') {
    const buttons = Array.from(controls.querySelectorAll('button'));
    const index = buttons.findIndex(button => button === document.activeElement);
    buttons[index < 0 ? 0 : (index + (forward ? 1 : -1) + buttons.length) % buttons.length]?.focus();
    return true;
  }
  return false;
}
if (native) {
  const input = createRemoteInput(dispatch);
  window.addEventListener('keydown', input.keydown);
  window.addEventListener('keyup', input.keyup);
  window.addEventListener('blur', input.reset);
  document.addEventListener('visibilitychange', () => {
    input.reset();
    if (document.hidden && screen === 'player') show('details');
    else if (!document.hidden && !controls.contains(document.activeElement)) controls.querySelector('button')?.focus();
  });
} else installRemoteInput(host, dispatch);
window.addEventListener('pagehide', () => {
  try { void playback.stop()?.catch(() => {}); } catch { /* The app is leaving. */ }
});
