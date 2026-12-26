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
import type { ResolveOutcome } from '../resolver/resolver';
import { createSleepTimer, SLEEP_OPTIONS_MIN, type SleepOption } from '../live/sleep-timer';
import { realScheduler } from '../player/session-controller';
import type { AppServices } from './screens';
import type { LiveService } from '../live/live-service';
import { createZapper, type Zapper } from '../live/zapping';
import type { QualityCap } from '../live/channel-merge';
import { playWithFallback } from '../live/variant-fallback';
import { createStreamHealth, type HealthStatus } from '../live/stream-health';
import { backoffDelayMs, waitForOnline, type NetworkSignal } from '../net/backoff';
import type { MediaPreflight } from '../net/media-preflight';
import type { Candidate, HandoffOffer } from '../providers/contracts';
import type { GateContext } from '../resolver/gate';
import { pickSubtitle } from '../player/subtitle-priority';
import { watchFor } from '../content/tmdb-part';
import { createScreenSaverGuard, type ScreenSaverPort } from '../player/screen-saver';
import { nextEpisodeFor, type NextEpisode } from './next-episode';
import { autoplayDecision, PROGRESS_RULES } from '../progress/policy';

export interface PlayerHost {
  controller: SessionController;
  /** <object type="application/avplayer"> on the TV, <video> in the browser build. */
  surface: HTMLElement;
  /** Network signal for offline recovery; absent = an offline result is final (Back closes). */
  network?: NetworkSignal;
  /** Remote media preflight (entry, final URL after redirects, HLS children); absent = remote URLs are refused. */
  preflight?: MediaPreflight | null;
  /** Package 3, W1: every source for a title at once (catalog, attached libraries, registered providers). */
  discover?: (k: WorkKey) => Promise<Candidate[]>;
  beginDiscovery?: (k: WorkKey) => import('../providers/discovery').DiscoveryRun;
  /** Package 3: gate state of the owner's connected sources (absent: every user source is refused). */
  userSource?: GateContext['userSource']; credentialAvailable?: GateContext['credentialAvailable'];
  userAddonsAllowed?: () => boolean;
  /** B6a: the owner's source says, at Play time, how its file can be played. */
  resolveSource?: (c: Candidate, x: { signal: AbortSignal; audioIndex?: number | undefined }) => Promise<Candidate>;
  /** Samsung's screensaver switch (player/screen-saver.ts); absent on a PC. */
  screenSaver?: ScreenSaverPort | null;
}
/** Controls hide after this long without a key while a video plays (ACCEPTANCE_TESTS, Phase 01.5). */
export const CONTROLS_HIDE_MS = 4000;
const EPISODE_TAG = / · S\d+ E\d+$/;

/** Offline recovery (DEC-24 N8b): at most this many re-resolves per play, each after the network is back and a backoff. */
export const OFFLINE_RETRIES = 3;
/** A round is not started with less time than this left. */
export const RETRY_MIN_MS = 3000;
/** How long one wait for the network may last before the player gives up and says so. */
export const OFFLINE_WAIT_MS = 300000;
const abortableDelay = (ms: number, signal: AbortSignal) => new Promise<void>(resolve => {
  if (signal.aborted) return resolve();
  const id = setTimeout(done, ms); signal.addEventListener('abort', done);
  function done() { clearTimeout(id); signal.removeEventListener('abort', done); resolve(); }
});

export function createPlayerView(o: {
  parent: HTMLElement; focus: FocusManager; locale: () => Locale; services: AppServices; host: PlayerHost;
  /** Called with true while the overlay is up so the frame can make itself inert and transparent. */
  covering: (on: boolean) => void; closed: (workKey: WorkKey | null) => void;
}) {
  const t = (k: MessageKey) => translate(o.locale(), k);
  const el = <K extends keyof HTMLElementTagNameMap>(tag: K, cls?: string) => { const n = document.createElement(tag); if (cls) n.className = cls; return n; };
  const overlay = el('section', 'player'); overlay.id = 'player'; overlay.hidden = true; overlay.setAttribute('role', 'dialog'); overlay.setAttribute('aria-modal', 'true'); overlay.setAttribute('aria-labelledby', 'player-title');
  // M1 (2026-12-09, UE50M70HAUXXH): every time the <object type="application/avplayer"> goes from display:none to
  // rendered, the TV creates a new native plugin instance, and main-thread cost grows with each one until relaunch
  // (start +100 % after ~500 playbacks). The surface therefore lives in its own layer behind the app, created and
  // rendered once and never hidden; the overlay above it is shown and hidden as before. The opaque frame covers it
  // when nothing plays; while playing, the frame turns transparent (data-player='open') and the video shows through.
  const plane = el('div', 'player-plane'); plane.setAttribute('aria-hidden', 'true');
  o.host.surface.classList.add('player-surface'); o.host.surface.setAttribute('aria-hidden', 'true');
  plane.append(o.host.surface);
  (o.parent.parentElement ?? document.body).insertBefore(plane, o.parent);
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
  const ids = ['player-toggle', 'player-retry', 'player-next', 'player-chdown', 'player-chup', 'player-back10', 'player-forward10', 'player-audio', 'player-subtitles', 'player-sleep', 'player-handoff', 'player-close'] as const;
  const b = Object.fromEntries(ids.map(id => { const n = el('button'); n.type = 'button'; n.id = id; buttons.append(n); return [id, n]; })) as Record<typeof ids[number], HTMLButtonElement>;
  bar.append(title, time, track, status, buttons); overlay.append(caption, bar); o.parent.append(overlay);
  o.focus.register({ id: 'player', initial: 'player-toggle', fallback: 'player-close', nodes: ids.map((id, i) => ({ id, region: 'player', element: () => document.getElementById(id),
    neighbors: { ...(i ? { left: ids[i - 1]! } : {}), ...(ids[i + 1] ? { right: ids[i + 1]! } : {}) } })) });

  // Live mode (M4): CH± zapping through the coalescing zapper; Stream Health drives the status line.
  /** Last live channel opened (Multi-Watch active tile); kept after the player closes. */
  let lastLive: string | null = null;
  let live: { service: LiveService; zapper: Zapper; channelId: string | null; cap: QualityCap; variant: number } | null = null;
  const healthKey: Partial<Record<HealthStatus, MessageKey>> = { connecting: 'healthConnecting', buffering: 'healthBuffering', recovering: 'recovering' };
  const health = createStreamHealth(h => { if (!live || !open || closing) return; const k = healthKey[h.status]; if (k) say(k); else if (h.status === 'playing') say(null); });
  // Controls: hidden by opacity only, so the focused button stays focused and readable; the status line stays visible.
  let hidden = false, hideTimer: ReturnType<typeof setTimeout> | null = null;
  const saver = createScreenSaverGuard(o.host.screenSaver ?? null);
  const BUSY: ReadonlySet<string> = new Set(['opening', 'preparing', 'starting', 'playing', 'recovering']);
  /** Something waits for the viewer, or nothing plays: the controls must be there. */
  const needsControls = () => !!retry || upNext || !!handoffOffer || !['playing', 'paused', 'recovering'].includes(engine.state());
  function showControls(on: boolean): void {
    if (hideTimer !== null) { clearTimeout(hideTimer); hideTimer = null; }
    hidden = !on; overlay.dataset.controls = on ? 'shown' : 'hidden';
    if (on && open && !closing) hideTimer = setTimeout(() => { hideTimer = null; if (open && !closing && engine.state() === 'playing' && !needsControls()) showControls(false); }, CONTROLS_HIDE_MS);
  }
  /** Follows the player: keeps controls up when they are needed, starts the idle count when a video starts to play. */
  function follow(): void {
    saver.playing(open && !document.hidden && BUSY.has(engine.state()));
    if (hidden ? needsControls() : hideTimer === null && engine.state() === 'playing') showControls(true);
  }
  /** What "Try again" repeats, after playback could not start or stopped. */
  let retry: { key: WorkKey; at: number } | { channel: string } | null = null, asked: WorkKey | null = null;
  /** The episode after this one; `upNext` once this one is finished and it is offered. */
  let following: NextEpisode | null = null, upNext = false;
  let lastMs = 0, lastDurationMs = 0;
  let open = false, closing = false, current: CatalogEntry | null = null, audio = 0, text: number | 'off' = 'off', statusKey: MessageKey | null = null, statusArgs: Array<string | number> = [];
  let offlineWait: AbortController | null = null;
  /** W7: after every source failed, the official app is OFFERED as a secondary button; focus stays on Close, nothing opens by itself (AC-HND-3). */
  let handoffOffer: HandoffOffer | null = null;
  /** True once play() has reported a playing title: later 'unavailable' results are midstream. */
  let started = false;
  // Offline recovery: wait for the network (bounded, cancelled by Back), back off, re-resolve; never a tight loop.
  /** Number of the session on screen. Answers that belong to an older one are dropped. */
  let session = 0, waitingPlay = 0, closingNow: Promise<boolean> | null = null;
  async function settle(outcome: ResolveOutcome, workKey: WorkKey | null, startMs: number, until = engine.deadline()): Promise<void> {
    const mine = session, live = () => mine === session && open && !closing;
    if (!live() || (outcome.kind === 'unavailable' && outcome.message === 'CANCELLED')) return;
    for (let round = 0; workKey && outcome.kind === 'unavailable' && outcome.message === 'OFFLINE' && o.host.network && round < OFFLINE_RETRIES && live(); round++) {
      // The TV itself is offline: the wait is the viewer's, and a new deadline starts when the network is back. Otherwise
      // the servers did not answer, and further rounds share the deadline of the Play press.
      const wasOffline = !o.host.network.isOnline();
      if (!wasOffline && engine.remaining(until) < RETRY_MIN_MS) break;
      say('waitingNetwork'); o.focus.focus('player-close');
      const ctl = new AbortController(); offlineWait = ctl;
      const back = await waitForOnline(o.host.network, { timeoutMs: OFFLINE_WAIT_MS, signal: ctl.signal });
      if (back === 'online') await abortableDelay(backoffDelayMs(round, { baseMs: 2000, maxMs: 15000 }), ctl.signal);
      if (offlineWait === ctl) offlineWait = null;
      if (!live()) return;
      if (back !== 'online' || ctl.signal.aborted) break;
      if (wasOffline) until = engine.deadline(); else if (engine.remaining(until) < RETRY_MIN_MS) break;
      say('preparing');
      outcome = await engine.play(workKey, startMs, until);
    }
    if (!live() || (outcome.kind === 'unavailable' && outcome.message === 'CANCELLED')) return;
    started = outcome.kind === 'playing';
    if (outcome.kind === 'unavailable') {
      handoffOffer = (outcome.message === 'ALL_SOURCES_FAILED' || outcome.message === 'TIMED_OUT' || outcome.message === 'NO_ELIGIBLE_SOURCE') && o.services.handoff ? outcome.offers[0] ?? null : null;
      say(outcome.message === 'NO_ELIGIBLE_SOURCE' ? (o.services.providers?.locked ? 'providersLocked' : 'noSource') : outcome.message === 'OFFLINE' ? 'offline' : outcome.message === 'PLAYER_STUCK' ? 'playerStuck' : outcome.message === 'TIMED_OUT' ? 'playTimedOut' : 'allFailed');
      if (workKey) retry = { key: workKey, at: startMs };
      labels(); o.focus.focus(retry && !handoffOffer ? 'player-retry' : 'player-close');
    }
    labels();
  }
  /** A new source starts with subtitles off: the language the viewer chose is put back, or shown as off when this source lacks it. */
  let language: string | null = null;
  const keepSubtitle = () => {
    // 3B: with no choice yet, the first track in the viewer's language priority is turned on (none: stays off).
    if (language === null) {
      const list = engine.tracks().text, n = pickSubtitle(list, o.services.subtitles?.get() ?? []);
      if (n === 'off') return;
      text = n; language = list[n]!.label; engine.selectSubtitle(list[n]!.index); labels(); return;
    }
    const list = engine.tracks().text, n = list.findIndex(x => x.label === language);
    text = n < 0 ? 'off' : n; if (n >= 0) engine.selectSubtitle(list[n]!.index);
    labels();
  };
  const say = (key: MessageKey | null, ...args: Array<string | number>) => { statusKey = key; statusArgs = args; status.textContent = key ? format(o.locale(), key, ...args) : ''; };
  const engine = createPlaybackEngine({
    controller: o.host.controller, catalog: o.services.catalog, stores: o.services.stores, profileId: o.services.profileId, mediaOrigins: o.services.mediaApproved, preflight: o.host.preflight ?? null,
    ...(o.host.network ? { isOnline: () => o.host.network!.isOnline() } : {}),
    ...(o.host.discover ? { discover: o.host.discover } : {}),
    ...(o.host.beginDiscovery ? { beginDiscovery: o.host.beginDiscovery } : {}),
    ...(o.host.userSource ? { userSource: (id: string) => o.host.userSource!(id) } : {}), ...(o.host.credentialAvailable ? { credentialAvailable: (r: string) => o.host.credentialAvailable!(r) } : {}),
    ...(o.host.resolveSource ? { resolveSource: o.host.resolveSource } : {}),
    ...(o.host.userAddonsAllowed ? { userAddonsAllowed: () => o.host.userAddonsAllowed!() } : {}),
    offers: async k => {
      const e = o.services.catalog.get(k), wtw = watchFor(o.services.catalog.extras(k));
      const fromWatch: HandoffOffer[] = (wtw?.offers ?? []).filter(x => x.type === 'flatrate' || x.type === 'free' || x.type === 'ads')
        .map(x => ({ workKey: k, appName: x.provider, appId: null, url: null, offerType: x.type === 'flatrate' ? 'subscription' : 'free', sourceRef: `tmdb-watch:${wtw!.region}` }));
      const all = [...(e?.offers ?? []), ...fromWatch];
      const installed = await o.services.handoff?.installedNames(all.map(x => x.appName)).catch(() => null) ?? null;
      return installed ? all.filter(x => installed.has(x.appName)) : all;
    },
    onStatus: s => {
      if (!open || closing) return;
      if (s.type === 'trying') say('trying', s.attempt, s.of);
      if (s.type === 'playing') { say(null); keepSubtitle(); }
      // Midstream result (play() already returned): an outage waits for the network, anything else is final.
      if (s.type === 'unavailable' && started && s.message !== 'CANCELLED') { started = false; const key = engine.playing(); void settle({ kind: 'unavailable', message: s.message, reasons: s.reasons, offers: s.offers }, key, Math.max(0, engine.positionMs() - 10000)); }
    },
    onEvent: e => {
      if (!open) return;
      if (live) health.observe(e);
      if (e.type === 'position') { lastMs = e.ms; lastDurationMs = e.durationMs; }
      if (e.type === 'position' && e.durationMs > 0) { time.textContent = `${clock(e.ms)} / ${clock(e.durationMs)}`; fill.style.width = `${Math.min(100, (e.ms / e.durationMs) * 100)}%`; }
      if (e.type === 'state') labels();
      if (e.type === 'recovering' && !closing) say('recovering');
      if (e.type === 'buffering' && !live && !closing) say(e.active ? 'healthBuffering' : null);
      if (e.type === 'recovered' && !closing) say(null);
      if (e.type === 'failed' && !closing) say('playbackFailed', e.failure);
      if (e.type === 'subtitle') showCaption(text === 'off' ? '' : e.text, e.durationMs);
      if (e.type === 'ended') { if (live?.channelId) void reopenLive(live.channelId); else finished(); }
    },
  });
  function labels(): void {
    follow();
    b['player-toggle'].textContent = engine.state() === 'paused' ? t('play') : t('pause');
    const left = sleep.remainingMs();
    b['player-sleep'].textContent = left === null ? `${t('sleep')}: ${t('off')}` : format(o.locale(), 'sleepLeft', Math.ceil(left / 60000));
    b['player-back10'].textContent = t('back10'); b['player-forward10'].textContent = t('forward10'); b['player-close'].textContent = t('closePlayer');
    const tracks = engine.state() === 'playing' || engine.state() === 'paused' ? engine.tracks() : { audio: [], text: [] };
    b['player-audio'].textContent = `${t('audio')}: ${tracks.audio[audio]?.label ?? t('noTracks')}`;
    b['player-subtitles'].textContent = `${t('subtitles')}: ${text === 'off' ? t('off') : tracks.text[text]?.label ?? t('off')}`;
    b['player-audio'].disabled = tracks.audio.length < 2; b['player-subtitles'].disabled = !tracks.text.length;
    const ch = live?.channelId ? live.service.get(live.channelId) : undefined;
    const prog = ch ? live!.service.nowNext(ch.id, Date.parse(o.services.now())).now : null;
    title.textContent = ch ? `${ch.number} ${ch.name}${prog ? ` · ${prog.title}` : ''}` : current?.title ?? t('player');
    // ±10 s works only once playback is verified (the controller refuses seeks while it checks the stream, ~3 s on the TV).
    b['player-retry'].hidden = !retry; b['player-retry'].textContent = t('retry');
    b['player-next'].hidden = !following || !!live; if (following) b['player-next'].textContent = format(o.locale(), 'playNext', following.season, following.number);
    const seekable = engine.state() === 'playing' || engine.state() === 'paused';
    for (const id of ['player-back10', 'player-forward10'] as const) { b[id].hidden = !!live; b[id].disabled = !seekable; }
    for (const id of ['player-chdown', 'player-chup'] as const) b[id].hidden = !live;
    b['player-chdown'].textContent = t('chDown'); b['player-chup'].textContent = t('chUp');
    b['player-handoff'].hidden = !handoffOffer || started; if (handoffOffer) b['player-handoff'].textContent = format(o.locale(), 'watchOnApp', handoffOffer.appName);
    if (live) { time.textContent = ''; fill.style.width = '0%'; }
    if (statusKey) status.textContent = format(o.locale(), statusKey, ...statusArgs);
  }
  /** The stream reached its end. An end far before the known length is a broken stream: it can be tried again from there. */
  function finished(): void {
    const mine = session, key = asked, early = lastDurationMs > 0 && lastMs < lastDurationMs * PROGRESS_RULES.completedRatio;
    started = false;
    if (early && key) { retry = { key, at: Math.max(0, lastMs - PROGRESS_RULES.resumeBackMs) }; say('endedEarly'); labels(); o.focus.focus('player-retry'); }
    else {
      // DEC-11/DEC-27: moving on by itself is optional and off (no setting offers it yet), so the next episode is only offered.
      const next = following, d = autoplayDecision({ enabled: false, contentKind: next ? 'episode' : 'movie', completed: true, endOfStream: true, playerPlaying: true, appVisible: !document.hidden, sleepTimerExpired: false,
        next: next && key ? { workKey: next.workKey, seriesKey: key, season: next.season, number: next.number, eligible: true } : null, pinRequired: false, chainCount: 0 });
      if (d.action !== 'up-next' || !next) { say('ended'); void close(); return; }
      upNext = true; say('upNext', next.season, next.number); labels(); o.focus.focus('player-next');
    }
    // The picture is over: the decoder is freed while the question stays on screen.
    void engine.stop().then(r => { if (mine === session && open && !closing) { if (r !== 'released') say('playerStuck'); labels(); } });
  }
  /** One playback of a title in the open player: the first, a retry or the next episode. */
  async function begin(workKey: WorkKey, startMs: number): Promise<void> {
    const mine = ++session, until = engine.deadline();
    offlineWait?.abort(); offlineWait = null;
    retry = null; upNext = false; handoffOffer = null; started = false; asked = workKey; lastMs = startMs; lastDurationMs = 0;
    following = nextEpisodeFor(workKey, o.services.catalog, { canFind: k => o.services.canDiscover?.(k) ?? false, today: (o.services.now?.() ?? new Date().toISOString()).slice(0, 10) });
    audio = 0; text = 'off'; time.textContent = ''; fill.style.width = '0%'; showCaption('', 0); say('preparing'); labels();
    const outcome = await engine.play(workKey, startMs, until);
    if (mine === session) await settle(outcome, workKey, startMs, until);
  }
  b['player-retry'].addEventListener('click', () => {
    const r = retry; if (!r || closing) return;
    o.focus.focus('player-close'); retry = null;
    if ('channel' in r) void reopenLive(r.channel); else void begin(r.key, r.at);
  });
  b['player-next'].addEventListener('click', () => {
    const n = following; if (!n || closing || !current) return;
    if (o.services.profiles && !o.services.profiles.allows(current.workKey, k => o.services.catalog.certification(k as WorkKey))) { void close(); return refuse(); }
    current = { ...current, title: `${current.title.replace(EPISODE_TAG, '')} · S${n.season} E${n.number}` };
    o.focus.focus('player-close'); void begin(n.workKey, 0);
  });
  b['player-toggle'].addEventListener('click', () => { engine.togglePause(); labels(); });
  b['player-handoff'].addEventListener('click', async () => {
    const offer = handoffOffer, h = o.services.handoff; if (!offer || !h) return;
    const r = offer.appId ? await h.open(offer) : await h.openByName(offer.appName);
    say(r.ok ? 'handoffOpening' : r.reason === 'NOT_INSTALLED' ? 'handoffNotInstalled' : 'handoffFromHome', offer.appName);
  });
  b['player-back10'].addEventListener('click', () => engine.seekBy(-10000));
  b['player-forward10'].addEventListener('click', () => engine.seekBy(10000));
  b['player-audio'].addEventListener('click', () => { const n = engine.tracks().audio.length; if (n > 1) {
    const next = (audio + 1) % n, r = engine.selectAudio(engine.tracks().audio[next]!.index);
    // A stream converted by the server is made again with that track, from the same place; its first track is the one that plays.
    if (r === 'restart' && asked) { void begin(asked, Math.max(0, engine.positionMs())); return; }
    audio = next; labels(); } });
  b['player-subtitles'].addEventListener('click', () => {
    const list = engine.tracks().text; text = text === 'off' ? (list.length ? 0 : 'off') : text + 1 < list.length ? text + 1 : 'off';
    engine.selectSubtitle(text === 'off' ? 'off' : list[text]!.index); language = text === 'off' ? null : list[text]!.label; if (text === 'off') showCaption('', 0); labels();
  });
  b['player-close'].addEventListener('click', () => { void close(); });
  const zap = (dir: 1 | -1) => {
    if (!live || closing) return;
    const target = live.zapper.step(dir), c = target ? live.service.get(target) : undefined;
    if (c) say('zapTo', `${c.number} ${c.name}`);
  };
  b['player-chdown'].addEventListener('click', () => zap(-1));
  b['player-chup'].addEventListener('click', () => zap(1));
  /** The profile's quality setting (Settings → Quality) as a live variant cap; 'best' when unknown. */
  async function qualityCap(): Promise<QualityCap> {
    try { const p = await o.services.stores.ranking.get(o.services.profileId()); return p.qualityCap === 1080 || p.qualityCap === 720 ? p.qualityCap : 'best'; } catch { return 'best'; }
  }
  async function openChannel(id: string): Promise<void> {
    const l = live; if (!l || !open || closing) return;
    const c = l.service.get(id); if (!c) return;
    l.channelId = id; lastLive = id; retry = null; audio = 0; text = 'off'; language = null; showCaption('', 0); health.reset(); say('preparing'); labels();
    const until = engine.deadline();
    if (engine.state() !== 'idle' && engine.state() !== 'ended') { const r = await engine.stop(); if (r !== 'released') { say('playerStuck'); return; } }
    if (!open || closing || live !== l) return;
    // Quality variants in fallback order (declared quality within the profile's cap, playable only).
    const variants = l.service.variants(id, l.cap);
    if (!variants.length) { say('channelUnavailable'); labels(); return; }
    const out = await playWithFallback(variants, {
      play: v => engine.playLive(v, until),
      release: async () => (engine.state() === 'idle' || engine.state() === 'ended' ? 'released' : engine.stop()),
      current: () => open && !closing && live === l && l.channelId === id,
      onTry: (n, of) => { l.variant = n - 1; say('trying', n, of); },
    });
    if (out.kind === 'cancelled') return;
    if (out.kind !== 'playing') retry = { channel: id };
    if (out.kind === 'stuck') say('playerStuck');
    else if (out.kind === 'failed') say(out.reason === 'MEDIA_ORIGIN_NOT_APPROVED' ? 'channelUnavailable' : out.reason === 'TIMED_OUT' ? 'playTimedOut' : 'allFailed');
    else say(null);
    labels();
  }
  // Synthetic loop channels end; a live channel keeps going, so the same channel is reopened.
  async function reopenLive(id: string): Promise<void> { const l = live; if (!l) return; l.channelId = null; await openChannel(id); }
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
  document.addEventListener('visibilitychange', () => { if (document.hidden && open) void close(); follow(); });
  window.addEventListener('pagehide', () => saver.playing(false));

  function close(): Promise<boolean> {
    if (!open) return Promise.resolve(false);
    return closingNow ??= shut().finally(() => { closingNow = null; });
  }
  /** Back is acknowledged at once: from here on no answer of this session reaches the screen; the player is freed behind it. */
  async function shut(): Promise<boolean> {
    closing = true; session++; started = false; offlineWait?.abort(); offlineWait = null; retry = null; upNext = false; showControls(true); say('stopping');
    const result = await engine.stop();
    closing = false; follow();
    if (result !== 'released') { say('playerStuck'); return true; }
    open = false; showControls(true); overlay.hidden = true; showCaption('', 0); following = null; asked = null; sleep.cancel(); o.covering(false); o.focus.pop();
    const key = current?.workKey ?? null; current = null;
    if (live) { live.zapper.dispose(); live = null; health.reset(); }
    o.closed(key);
    return true;
  }

  overlay.dataset.controls = 'shown';
  for (const type of ['mousemove', 'mousedown', 'touchstart']) overlay.addEventListener(type, () => { if (open && !closing) showControls(true); });
  const refuse = (): void => { const fs = document.getElementById('frame-status'); if (fs) fs.textContent = t('restricted'); };
  return {
    isOpen: () => open,
    async play(entry: CatalogEntry, workKey: WorkKey, startMs: number): Promise<void> {
      // Parental control at the last step before playback, whoever asked for it.
      if (o.services.profiles && !o.services.profiles.allows(entry.workKey, k => o.services.catalog.certification(k as WorkKey))) return refuse();
      if (closingNow) { const asked = ++waitingPlay; await closingNow; if (asked !== waitingPlay) return; }
      if (open) return;
      open = true; current = entry; language = null; retry = null; upNext = false; handoffOffer = null; following = null; say('preparing'); labels(); showControls(true);
      overlay.hidden = false; o.covering(true);
      if (!o.focus.push('player')) { open = false; overlay.hidden = true; o.covering(false); return; }
      await begin(workKey, startMs);
    },
    /** Live TV: open the overlay on a channel; CH± zaps within the service's channel list, or only within `ring` (Multi-Watch pinned channels). */
    async playLive(service: LiveService, channelId: string, ring?: readonly string[] | null): Promise<void> {
      if (closingNow) { const asked = ++waitingPlay; await closingNow; if (asked !== waitingPlay) return; }
      if (open) return;
      if (o.services.profiles?.restricted()) return refuse();
      const c = service.get(channelId); if (!c?.playable) return;
      const cap = await qualityCap();
      if (open) return;
      if (o.services.profiles?.restricted()) return refuse();
      session++; handoffOffer = null; retry = null; upNext = false; following = null; asked = null; open = true; current = null; time.textContent = ''; fill.style.width = '0%';
      live = { service, channelId: null, cap, variant: 0, zapper: createZapper({ channels: () => (ring && ring.length ? service.channels().filter(c => ring.includes(c.id)) : service.channels()), eligible: id => !!service.get(id)?.playable, open: id => openChannel(id), scheduler: realScheduler }) };
      overlay.hidden = false; o.covering(true); say('preparing'); labels();
      if (!o.focus.push('player')) { open = false; overlay.hidden = true; o.covering(false); live.zapper.dispose(); live = null; return; }
      await live.zapper.watch(channelId);
    },
    /** Resolves when no close is in progress (a new Play waits for it by itself). */
    settled: () => closingNow ?? Promise.resolve(true),
    liveChannel: () => live?.channelId ?? null,
    lastLiveChannel: () => lastLive,
    /**
     * Back while the overlay is up: always consumed. Over a running or paused video it first hides the controls (UI_UX_SPEC,
     * Phase 01.5); with the controls hidden, or when nothing plays yet, it closes after release.
     */
    back: () => { if (!open) return false; if (!closing && !hidden && !needsControls() && engine.state() !== 'recovering') showControls(false); else void close(); return true; },
    /** Closes whatever the player shows (profile change, lifecycle). */
    close: () => close(),
    /** Any other key: brings the controls back. True when the key did only that. */
    wake(action: RemoteAction | null): boolean {
      if (!open || closing) return false;
      const was = hidden; showControls(true);
      if (!was || action === null || ['play', 'pause', 'playPause', 'channelUp', 'channelDown'].includes(action)) return false;
      o.focus.focus('player-toggle'); return true;
    },
    controls: () => (hidden ? 'hidden' : 'shown') as 'hidden' | 'shown', screenSaver: () => saver.state(),
    /** Media keys while the overlay is up. */
    media(action: RemoteAction): boolean {
      if (!open || closing) return false;
      if (action === 'channelUp' || action === 'channelDown') { if (!live) return false; zap(action === 'channelUp' ? 1 : -1); return true; }
      if (action === 'play' || action === 'pause' || action === 'playPause') { if ((action === 'play') === (engine.state() === 'paused') || action === 'playPause') engine.togglePause(); labels(); return true; }
      return false;
    },
    relabel: labels,
  };
}
export type PlayerView = ReturnType<typeof createPlayerView>;
