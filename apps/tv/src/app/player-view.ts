// Player overlay (plan M2): a modal over the frame with transport controls, audio/subtitle choice and
// status from the resolver and session controller. Back is a release barrier (UI_UX_SPEC): the overlay
// closes only after the player reached NONE; if it did not, it stays and says so.
import type { FocusManager } from '../focus/focus-manager';
import { format, translate, type Locale, type MessageKey } from '../locales';
import { clock } from '../ui/view-models';
import type { RemoteAction } from '../input/remote-input';
import type { SessionController } from '../player/session-controller';
import type { CatalogEntry } from '../catalog/unified';
import type { WorkKey } from '../identity/work-key';
import { createPlaybackEngine } from './playback';
import { createSleepTimer, SLEEP_OPTIONS_MIN, type SleepOption } from '../live/sleep-timer';
import { realScheduler } from '../player/session-controller';
import type { AppServices } from './screens';

export interface PlayerHost {
  controller: SessionController;
  /** <object type="application/avplayer"> on the TV, <video> in the browser build. */
  surface: HTMLElement;
}

export function createPlayerView(o: {
  parent: HTMLElement; focus: FocusManager; locale: () => Locale; services: AppServices; host: PlayerHost;
  /** Called with true while the overlay is up so the frame can make itself inert and transparent. */
  covering: (on: boolean) => void; closed: (workKey: WorkKey) => void;
}) {
  const t = (k: MessageKey) => translate(o.locale(), k);
  const el = <K extends keyof HTMLElementTagNameMap>(tag: K, cls?: string) => { const n = document.createElement(tag); if (cls) n.className = cls; return n; };
  const overlay = el('section', 'player'); overlay.id = 'player'; overlay.hidden = true; overlay.setAttribute('role', 'dialog'); overlay.setAttribute('aria-modal', 'true'); overlay.setAttribute('aria-labelledby', 'player-title');
  o.host.surface.classList.add('player-surface'); o.host.surface.setAttribute('aria-hidden', 'true');
  const bar = el('div', 'player-bar'), title = el('h2'), status = el('p', 'player-status'), time = el('p', 'player-time'), track = el('div', 'player-track'), fill = el('span');
  const caption = el('p', 'player-caption'); caption.id = 'player-caption'; caption.setAttribute('aria-live', 'polite'); caption.hidden = true;
  let captionTimer: ReturnType<typeof setTimeout> | null = null;
  const showCaption = (textValue: string, ms: number) => {
    if (captionTimer !== null) clearTimeout(captionTimer);
    caption.textContent = textValue; caption.hidden = !textValue;
    captionTimer = textValue ? setTimeout(() => { caption.hidden = true; caption.textContent = ''; captionTimer = null; }, ms) : null;
  };
  title.id = 'player-title'; status.setAttribute('role', 'status'); track.append(fill);
  const buttons = el('div', 'player-buttons');
  const ids = ['player-toggle', 'player-back10', 'player-forward10', 'player-audio', 'player-subtitles', 'player-sleep', 'player-close'] as const;
  const b = Object.fromEntries(ids.map(id => { const n = el('button'); n.type = 'button'; n.id = id; buttons.append(n); return [id, n]; })) as Record<typeof ids[number], HTMLButtonElement>;
  bar.append(title, time, track, status, buttons); overlay.append(o.host.surface, caption, bar); o.parent.append(overlay);
  o.focus.register({ id: 'player', initial: 'player-toggle', fallback: 'player-close', nodes: ids.map((id, i) => ({ id, region: 'player', element: () => document.getElementById(id),
    neighbors: { ...(i ? { left: ids[i - 1]! } : {}), ...(ids[i + 1] ? { right: ids[i + 1]! } : {}) } })) });

  let open = false, closing = false, current: CatalogEntry | null = null, audio = 0, text: number | 'off' = 'off', statusKey: MessageKey | null = null, statusArgs: Array<string | number> = [];
  const say = (key: MessageKey | null, ...args: Array<string | number>) => { statusKey = key; statusArgs = args; status.textContent = key ? format(o.locale(), key, ...args) : ''; };
  const engine = createPlaybackEngine({
    controller: o.host.controller, catalog: o.services.catalog, stores: o.services.stores, profileId: o.services.profileId, mediaOrigins: o.services.mediaApproved,
    onStatus: s => { if (!open || closing) return; if (s.type === 'trying') say('trying', s.attempt, s.of); if (s.type === 'playing') say(null); },
    onEvent: e => {
      if (!open) return;
      if (e.type === 'position' && e.durationMs > 0) { time.textContent = `${clock(e.ms)} / ${clock(e.durationMs)}`; fill.style.width = `${Math.min(100, (e.ms / e.durationMs) * 100)}%`; }
      if (e.type === 'state') labels();
      if (e.type === 'recovering' && !closing) say('recovering');
      if (e.type === 'recovered' && !closing) say(null);
      if (e.type === 'failed' && !closing) say('playbackFailed', e.failure);
      if (e.type === 'subtitle') showCaption(text === 'off' ? '' : e.text, e.durationMs);
      if (e.type === 'ended') { say('ended'); void close(); }
    },
  });
  function labels(): void {
    b['player-toggle'].textContent = engine.state() === 'paused' ? t('play') : t('pause');
    const left = sleep.remainingMs();
    b['player-sleep'].textContent = left === null ? `${t('sleep')}: ${t('off')}` : format(o.locale(), 'sleepLeft', Math.ceil(left / 60000));
    b['player-back10'].textContent = t('back10'); b['player-forward10'].textContent = t('forward10'); b['player-close'].textContent = t('closePlayer');
    const tracks = engine.state() === 'playing' || engine.state() === 'paused' ? engine.tracks() : { audio: [], text: [] };
    b['player-audio'].textContent = `${t('audio')}: ${tracks.audio[audio]?.label ?? t('noTracks')}`;
    b['player-subtitles'].textContent = `${t('subtitles')}: ${text === 'off' ? t('off') : tracks.text[text]?.label ?? t('off')}`;
    b['player-audio'].disabled = tracks.audio.length < 2; b['player-subtitles'].disabled = !tracks.text.length;
    title.textContent = current?.title ?? t('player');
    if (statusKey) status.textContent = format(o.locale(), statusKey, ...statusArgs);
  }
  b['player-toggle'].addEventListener('click', () => { engine.togglePause(); labels(); });
  b['player-back10'].addEventListener('click', () => engine.seekBy(-10000));
  b['player-forward10'].addEventListener('click', () => engine.seekBy(10000));
  b['player-audio'].addEventListener('click', () => { const n = engine.tracks().audio.length; if (n > 1) { audio = (audio + 1) % n; engine.selectAudio(engine.tracks().audio[audio]!.index); labels(); } });
  b['player-subtitles'].addEventListener('click', () => {
    const list = engine.tracks().text; text = text === 'off' ? (list.length ? 0 : 'off') : text + 1 < list.length ? text + 1 : 'off';
    engine.selectSubtitle(text === 'off' ? 'off' : list[text]!.index); if (text === 'off') showCaption('', 0); labels();
  });
  b['player-close'].addEventListener('click', () => { void close(); });
  // Sleep Timer (TV_ENHANCEMENTS_SPEC A): Off → 30 → 60 → 90 → Off. Memory-only; expiry releases the
  // player like Back does and leaves the user on Details (the TV itself is never switched off).
  const sleep = createSleepTimer({ scheduler: realScheduler, tickMs: 30000, onTick: () => labels(),
    onExpire: async () => { if (open) { await close(); const fs = document.getElementById('frame-status'); if (fs) fs.textContent = t('sleepStopped'); } } });
  b['player-sleep'].addEventListener('click', () => {
    const left = sleep.remainingMs(), currentMin = left === null ? 0 : SLEEP_OPTIONS_MIN.find(m => left <= m * 60000) ?? 90;
    const next = SLEEP_OPTIONS_MIN.find(m => m > currentMin);
    if (next) sleep.start(next as SleepOption); else sleep.cancel();
    labels();
  });

  // S1/Tizen lifecycle: leaving the app (Home, source change) hides the page. The session is released
  // (progress saved first) rather than left running in the background; Continue Watching resumes it.
  document.addEventListener('visibilitychange', () => { if (document.hidden && open) void close(); });

  async function close(): Promise<boolean> {
    if (!open) return false;
    if (closing) return true;
    closing = true; say('stopping');
    const result = await engine.stop();
    closing = false;
    if (result !== 'released') { say('playerStuck'); return true; }
    open = false; overlay.hidden = true; showCaption('', 0); sleep.cancel(); o.covering(false); o.focus.pop();
    const key = current!.workKey; current = null; o.closed(key);
    return true;
  }

  return {
    isOpen: () => open,
    async play(entry: CatalogEntry, workKey: WorkKey, startMs: number): Promise<void> {
      if (open) return;
      open = true; current = entry; audio = 0; text = 'off'; time.textContent = ''; fill.style.width = '0%';
      overlay.hidden = false; o.covering(true); say('preparing'); labels();
      if (!o.focus.push('player')) { open = false; overlay.hidden = true; o.covering(false); return; }
      const outcome = await engine.play(workKey, startMs);
      if (!open || closing) return;
      if (outcome.kind === 'unavailable') { say(outcome.message === 'NO_ELIGIBLE_SOURCE' ? 'noSource' : outcome.message === 'OFFLINE' ? 'offline' : outcome.message === 'PLAYER_STUCK' ? 'playerStuck' : 'allFailed'); o.focus.focus('player-close'); }
      labels();
    },
    /** Back while the overlay is up: always consumed; closes after release. */
    back: () => { if (!open) return false; void close(); return true; },
    /** Media keys while the overlay is up. */
    media(action: RemoteAction): boolean {
      if (!open || closing) return false;
      if (action === 'play' || action === 'pause' || action === 'playPause') { if ((action === 'play') === (engine.state() === 'paused') || action === 'playPause') engine.togglePause(); labels(); return true; }
      return false;
    },
    relabel: labels,
  };
}
export type PlayerView = ReturnType<typeof createPlayerView>;
