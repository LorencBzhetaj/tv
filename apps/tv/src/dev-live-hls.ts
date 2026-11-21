import { createLivePilot, type LiveAvPlay } from './dev-live-hls-pilot';
import { installRemoteInput } from './input/remote-input';

const host = document.querySelector<HTMLElement>('#app')!;
const title = document.createElement('h1');
title.textContent = 'LORI TV Live HLS 10B Test';
const status = document.createElement('p');
status.setAttribute('role', 'status');
host.append(title, status);
const environment = window as Window & {
  webapis?: { avplay?: LiveAvPlay };
  tizen?: { application?: { getCurrentApplication(): { exit(): void } } };
};
const av = environment.webapis?.avplay;
if (!av) {
  status.textContent = 'Samsung AVPlay unavailable';
} else {
  const surface = document.createElement('object');
  surface.type = 'application/avplayer';
  surface.width = '640';
  surface.height = '360';
  const controls = document.createElement('div');
  const timeline = document.createElement('pre');
  host.append(surface, controls, timeline);
  const pilot = createLivePilot(av, () => {
    const rect = surface.getBoundingClientRect();
    return [Math.round(rect.left * 1920 / innerWidth), Math.round(rect.top * 1080 / innerHeight),
      Math.round(rect.width * 1920 / innerWidth), Math.round(rect.height * 1080 / innerHeight)];
  }, (state, message, events) => {
    status.textContent = `${state} · ${message}`;
    timeline.textContent = events.slice(-4).join('\n');
  });
  function button(label: string, activate: () => void) {
    const element = document.createElement('button');
    element.type = 'button';
    element.textContent = label;
    element.addEventListener('click', activate);
    controls.append(element);
    return element;
  }
  let selected: HTMLButtonElement;
  const a = button('Channel A', () => { void pilot.select('A').then(opened => { if (opened) selected = a; }); });
  const b = button('Channel B', () => { void pilot.select('B').then(opened => { if (opened) selected = b; }); });
  selected = a;
  const buttons = [a, b];
  const stop = () => {
    void pilot.stop().then(closed => { if (closed && !document.hidden) selected.focus(); });
  };
  if (av.pause) buttons.push(button('Pause', pilot.pause), button('Resume', pilot.resume));
  buttons.push(button('Go Live', () => { void pilot.goLive(); }), button('Stop', stop),
    button('Exit test app', () => {
      try { environment.tizen?.application?.getCurrentApplication().exit(); }
      catch { status.textContent = 'Error · Use Samsung Home to exit'; }
    }));
  installRemoteInput(document.documentElement, (action, event) => {
    if (document.hidden) return false;
    if (action === 'back') { stop(); return true; }
    const index = buttons.findIndex(item => item === document.activeElement);
    if (action === 'ok') {
      if (event.repeat) return true;
      (buttons[index] ?? selected).click();
      return true;
    }
    const step = action === 'right' || action === 'down' ? 1 : action === 'left' || action === 'up' ? -1 : 0;
    if (!step) return false;
    (index < 0 ? selected : buttons[(index + step + buttons.length) % buttons.length])?.focus();
    return true;
  });
  document.addEventListener('visibilitychange', () => {
    void pilot.visibility(!document.hidden);
    if (!document.hidden) selected.focus();
  });
  window.addEventListener('pagehide', () => { void pilot.visibility(false); });
  a.focus();
}
