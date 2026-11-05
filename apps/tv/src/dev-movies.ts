import { createPlayback, openDiagnosticVideo } from './dev-playback';
import { openDiagnosticAvPlay, type AvPlayEnvironment } from './dev-avplay';
import { installRemoteInput } from './input/remote-input';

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
const native = Boolean(environment.tizen);
const surface = native ? document.createElement('object') : video;
if (native && surface instanceof HTMLObjectElement) {
  surface.type = 'application/avplayer';
  surface.width = '640';
  surface.height = '360';
}
host.append(title, description, surface, status, controls);
const playback = createPlayback(report => native ? openDiagnosticAvPlay(environment, () => {
  const rect = surface.getBoundingClientRect();
  const x = 1920 / window.innerWidth;
  const y = 1080 / window.innerHeight;
  return [Math.round(rect.left * x), Math.round(rect.top * y),
    Math.round(rect.width * x), Math.round(rect.height * y)];
}, report) : openDiagnosticVideo(video, report), state => {
  status.textContent = state === 'error' ? 'The local test video is unavailable or unsupported.' : state;
});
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
          status.textContent = 'Player did not close. Retry Stop / Close.';
        });
        return;
      }
    } catch {
      status.textContent = 'Player did not close. Retry Stop / Close.';
      return;
    }
  }
  render(next);
}

function render(next: typeof screen): void {
  screen = next;
  const player = next === 'player';
  surface.hidden = status.hidden = !player;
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
    button('Play', () => { show('player'); void playback.play(); });
    button('Back to Movies', () => show('movies'));
  } else {
    button('Play / Resume', () => { void playback.play(); });
    button('Pause', playback.pause);
    button('Stop / Close', () => show('details'));
  }
  controls.querySelector('button')?.focus();
}

show('movies');
installRemoteInput(host, action => {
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
    buttons[(index + (forward ? 1 : -1) + buttons.length) % buttons.length]?.focus();
    return true;
  }
  return false;
});
window.addEventListener('pagehide', () => {
  try { void playback.stop()?.catch(() => {}); } catch { /* The app is leaving. */ }
});
