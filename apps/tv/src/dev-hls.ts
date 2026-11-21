import { createHlsPilot, type PilotAvPlay } from './dev-hls-pilot';
import { installRemoteInput } from './input/remote-input';

declare const PHASE10A_SOURCE: string;
const host = document.querySelector<HTMLElement>('#app')!;
const title = document.createElement('h1');
title.textContent = 'LORI TV HLS 10A Test';
const status = document.createElement('p');
status.setAttribute('role', 'status');
const timeline = document.createElement('pre');
host.append(title, status);
const environment = window as Window & {
  webapis?: { avplay?: PilotAvPlay };
  tizen?: { application?: { getCurrentApplication(): { exit(): void } } };
};
const av = environment.webapis?.avplay;
if (!av) {
  status.textContent = 'Error · Samsung AVPlay unavailable';
} else {
  const surface = document.createElement('object');
  surface.type = 'application/avplayer';
  surface.width = '640';
  surface.height = '360';
  const controls = document.createElement('div');
  host.append(surface, controls, timeline);
  const pilot = createHlsPilot(av, PHASE10A_SOURCE, () => {
    const r = surface.getBoundingClientRect();
    return [r.left * 1920 / innerWidth, r.top * 1080 / innerHeight,
      r.width * 1920 / innerWidth, r.height * 1080 / innerHeight].map(Math.round) as [number, number, number, number];
  }, (state, events) => {
    status.textContent = state;
    timeline.textContent = events.join('\n');
  });
  function button(label: string, action: () => void) {
    const el = document.createElement('button');
    el.textContent = label;
    el.addEventListener('click', action);
    controls.append(el);
    return el;
  }
  const play = button('Play / Resume', () => { if (!document.hidden) void pilot.play(); });
  const stop = () => { void pilot.stop().then(closed => { if (closed && !document.hidden) play.focus(); }); };
  const buttons = [play, button('Pause', pilot.pause)];
  if (av.seekTo && av.getCurrentTime && av.getDuration) {
    buttons.push(button('Seek Backward 3s', () => pilot.seek(-3000)),
      button('Seek Forward 3s', () => pilot.seek(3000)));
  }
  buttons.push(button('Stop / Close', stop),
    button('Exit test app', () => {
      try {
        const app = environment.tizen?.application?.getCurrentApplication();
        if (!app) throw new Error('Exit unavailable');
        app.exit();
      }
      catch { status.textContent = 'Error · Exit unavailable'; }
    }));
  host.tabIndex = -1;
  play.focus();
  installRemoteInput(host, action => {
    if (document.hidden) return false;
    if (action === 'back') { stop(); return true; }
    const step = action === 'right' || action === 'down' ? 1 : action === 'left' || action === 'up' ? -1 : 0;
    if (!step) return false;
    const index = buttons.findIndex(item => item === document.activeElement);
    buttons[index < 0 ? 0 : (index + step + buttons.length) % buttons.length]?.focus();
    return true;
  });
  document.addEventListener('visibilitychange', () => {
    if (document.hidden) stop();
    else if (!controls.contains(document.activeElement)) play.focus();
  });
  window.addEventListener('pagehide', stop);
}
