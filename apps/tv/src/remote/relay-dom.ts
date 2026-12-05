// LORI Remote, TV DOM side (dev only, behind a build flag): the target that feeds relay commands into
// the frame's own remote-input path, and the on-screen pairing / confirmation overlay.
// Styles are applied through CSSOM (allowed by style-src 'self'); text uses textContent only.
import type { RemoteAction } from '../input/remote-input';
import type { CatalogService } from '../app/catalog-service';
import { encodeQr } from './qr';
import { createFetchTransport, createRelayClient, relayOriginAllowed, type RelayNotice, type RelayPersist, type RelayTarget, type RelayUi, type ResultItem, type SourceRequest } from './relay-client';
import type { FrameApi } from '../frame';

/** The parts of the TV source registry the phone flow may use (names and secrets go to the credential store there). */
export interface SourceSink {
  addM3u(name: string, url: string): Promise<{ ok: true } | { ok: false; error: string }>;
  addXtream(name: string, server: string, username: string, password: string): Promise<{ ok: true } | { ok: false; error: string }>;
}

type Locale = 'en' | 'sq';
const S: Record<Locale, Record<string, string>> = {
  en: { pairTitle: 'Pair a phone', pairHint: 'On your phone, open {origin} and enter this code, or scan the QR code.', expires: 'Code expires in {t}', close: 'Close',
    allowTitle: 'Allow this phone?', allowBody: '“{device}” wants to control LORI TV.', allow: 'Allow', deny: 'Deny',
    sendTitle: 'Play on this TV?', sendBody: '“{device}” sent “{title}”.', open: 'Open', cancel: 'Cancel', hint: 'Yellow: Pair phone',
    paired: '{detail} can now control this TV.', denied: 'Phone not allowed.', ended: 'A phone was disconnected.', unknownItem: 'That title is not in this catalog.',
    restricted: 'Not available on a kids profile.', offline: 'LORI Remote is offline. Reconnecting…', opened: 'Opened “{detail}”. Press OK to play.',
    online: 'LORI Remote is connected again.', expired: 'Phone pairing expired. Press Yellow to pair again.', sourceTitle: 'Add this source?', sourceBody: '“{device}” wants to add “{name}” ({kind}) from {host}.', add: 'Add',
    sourceAdded: 'Source “{detail}” saved.', sourceFailed: 'The source was not saved ({detail}).', devicesTitle: 'Paired phones', disconnect: 'Disconnect', disconnectAll: 'Disconnect all', pairAnother: 'Pair a phone', noDevices: 'No phones are paired.',
    castTitle: 'Play this video on the TV?', castBody: '“{device}” wants to play a video from {host}.', play: 'Play', castPlaying: 'Playing video from {detail}.', castRefused: 'That video cannot be played here ({detail}).' },
  sq: { pairTitle: 'Lidh një telefon', pairHint: 'Në telefon, hap {origin} dhe shkruaj këtë kod, ose skano kodin QR.', expires: 'Kodi skadon pas {t}', close: 'Mbyll',
    allowTitle: 'Ta lejoj këtë telefon?', allowBody: '“{device}” do të kontrollojë LORI TV.', allow: 'Lejo', deny: 'Refuzo',
    sendTitle: 'Ta luaj në këtë TV?', sendBody: '“{device}” dërgoi “{title}”.', open: 'Hap', cancel: 'Anulo', hint: 'E verdha: Lidh telefonin',
    paired: '{detail} tani mund ta kontrollojë këtë TV.', denied: 'Telefoni nuk u lejua.', ended: 'Një telefon u shkëput.', unknownItem: 'Ky titull nuk është në katalog.',
    restricted: 'Nuk lejohet në profilin e fëmijëve.', offline: 'LORI Remote nuk është i lidhur. Po rilidhet…', opened: 'U hap “{detail}”. Shtyp OK për ta luajtur.',
    online: 'LORI Remote u lidh përsëri.', expired: 'Lidhja e telefonit skadoi. Shtyp të verdhën për ta lidhur përsëri.', sourceTitle: 'Ta shtoj këtë burim?', sourceBody: '“{device}” do të shtojë “{name}” ({kind}) nga {host}.', add: 'Shto',
    sourceAdded: 'Burimi “{detail}” u ruajt.', sourceFailed: 'Burimi nuk u ruajt ({detail}).', devicesTitle: 'Telefonat e lidhur', disconnect: 'Shkëput', disconnectAll: 'Shkëputi të gjithë', pairAnother: 'Lidh një telefon', noDevices: 'Asnjë telefon nuk është i lidhur.',
    castTitle: 'Ta luaj këtë video në TV?', castBody: '“{device}” do të luajë një video nga {host}.', play: 'Luaj', castPlaying: 'Po luhet video nga {detail}.', castRefused: 'Kjo video nuk mund të luhet këtu ({detail}).' },
};
const fill = (s: string, v: Record<string, string>) => s.replace(/\{(\w+)\}/g, (_, k: string) => v[k] ?? '');

const KEY_NAMES: Partial<Record<RemoteAction, string>> = { up: 'ArrowUp', down: 'ArrowDown', left: 'ArrowLeft', right: 'ArrowRight', ok: 'Enter', back: 'GoBack',
  play: 'MediaPlay', pause: 'MediaPause', playPause: 'MediaPlayPause', channelUp: 'ChannelUp', channelDown: 'ChannelDown' };

/** Feeds commands through the frame's installed remote input, exactly like a physical key press. */
export function domRelayTarget(frame: HTMLElement, catalog: Pick<CatalogService, 'index' | 'get'>, restricted: () => Promise<boolean>, app: () => FrameApi | null = () => null, sources: SourceSink | null = null): RelayTarget {
  const playerActive = () => frame.dataset.player === 'open';
  const press = (name: string) => {
    const active = document.activeElement;
    const target = active instanceof HTMLElement && frame.contains(active) ? active : frame;
    for (const type of ['keydown', 'keyup']) target.dispatchEvent(new KeyboardEvent(type, { key: name, bubbles: true, cancelable: true }));
  };
  const click = (id: string) => { const el = document.getElementById(id); if (el instanceof HTMLButtonElement && frame.contains(el)) el.click(); };
  function showQuery(query: string): void {
    if (playerActive()) return; // results go to the phone; the player is never covered by navigation
    click('frame-nav-search');
    let tries = 0;
    const step = () => {
      const input = document.getElementById('search-input');
      if (input instanceof HTMLInputElement && frame.contains(input)) { input.value = query; input.dispatchEvent(new Event('input', { bubbles: true })); return; }
      if (++tries < 60) requestAnimationFrame(step);
    };
    step();
  }
  return {
    key(action) { const name = KEY_NAMES[action]; if (name) press(name); },
    home() { if (playerActive()) press('GoBack'); else click('frame-nav-home'); },
    playerActive,
    seek(seconds) { const id = seconds < 0 ? 'player-back10' : 'player-forward10'; for (let i = 0; i < Math.min(Math.ceil(Math.abs(seconds) / 10), 30); i++) click(id); },
    search(query): ResultItem[] {
      showQuery(query);
      return catalog.index.search(query).hits.slice(0, 20).map(h => ({ workKey: h.entry.workKey, title: h.entry.title, year: h.entry.year, kind: h.entry.kind }));
    },
    lookup(workKey) { const e = catalog.get(workKey); return e ? { title: e.title } : null; },
    // Lands on the title's Details (direct WorkKey navigation); playback still starts only with OK on the TV.
    openWork(workKey) { const a = app(); if (a?.openDetails(workKey)) return; const e = catalog.get(workKey); if (e) showQuery(e.title); },
    openDetails(workKey) { return !!app()?.openDetails(workKey); },
    async castUrl(url, host) { const a = app(); if (!a?.playUrl) return { ok: false, error: 'UNAVAILABLE' }; return a.playUrl(url, host) ? { ok: true } : { ok: false, error: 'MEDIA_ORIGIN_NOT_APPROVED' }; },
    async addSource(req: SourceRequest) {
      if (!sources) return { ok: false, error: 'UNAVAILABLE' };
      return req.kind === 'm3u' ? sources.addM3u(req.name, req.url) : sources.addXtream(req.name, req.server, req.username, req.password);
    },
    restricted,
  };
}

function css(el: HTMLElement, styles: Record<string, string>): HTMLElement { for (const [k, v] of Object.entries(styles)) el.style.setProperty(k, v); return el; }
const BACK = new Set(['Escape', 'GoBack', 'Back', 'Backspace']);

/** Full-screen overlay for the code/QR panel, the confirmations and short notices. */
export function overlayUi(frame: HTMLElement, locale: () => Locale, origin: string): RelayUi & { dispose(): void; showDevices(list: ReadonlyArray<{ id: string; deviceName: string }>, h: { revoke(id: string): void; revokeAll(): void; pair(): void }): void } {
  const t = (k: string, v: Record<string, string> = {}) => fill(S[locale()][k] ?? S.en[k] ?? k, v);
  const layer = css(document.createElement('div'), { position: 'fixed', inset: '0', display: 'none', 'align-items': 'center', 'justify-content': 'center', background: 'rgba(3,6,14,.78)', 'z-index': '1000', 'font-family': 'inherit' });
  layer.className = 'relay-overlay';
  const toast = css(document.createElement('div'), { position: 'fixed', left: '50%', bottom: '64px', transform: 'translateX(-50%)', padding: '18px 28px', 'border-radius': '16px', background: '#18243D', color: '#EEF3FF', 'font-size': '24px', 'z-index': '1001', display: 'none', border: '1px solid #24324F' });
  toast.setAttribute('role', 'status');
  const hint = css(document.createElement('div'), { position: 'fixed', right: '48px', bottom: '24px', padding: '8px 14px', 'border-radius': '999px', background: 'rgba(17,26,46,.85)', color: '#9AA8C7', 'font-size': '18px', 'z-index': '999', 'pointer-events': 'none' });
  document.body.append(layer, toast, hint);
  const renderHint = () => { hint.textContent = t('hint'); };
  renderHint();
  let restore: Element | null = null, toastTimer: ReturnType<typeof setTimeout> | null = null, timer: ReturnType<typeof setInterval> | null = null;
  let onKey: ((e: KeyboardEvent) => void) | null = null;

  function open(panel: HTMLElement, buttons: HTMLButtonElement[], onBack: () => void): void {
    restore = document.activeElement; frame.inert = true;
    layer.replaceChildren(panel); layer.style.display = 'flex';
    onKey = (e: KeyboardEvent) => {
      e.stopPropagation();
      const i = buttons.indexOf(document.activeElement as HTMLButtonElement);
      if (e.key === 'ArrowLeft' || e.keyCode === 37) { e.preventDefault(); buttons[Math.max(0, i - 1)]?.focus(); }
      else if (e.key === 'ArrowRight' || e.keyCode === 39) { e.preventDefault(); buttons[Math.min(buttons.length - 1, i + 1)]?.focus(); }
      else if (BACK.has(e.key) || e.keyCode === 10009) { e.preventDefault(); onBack(); }
    };
    layer.addEventListener('keydown', onKey);
    buttons[0]?.focus();
  }
  function close(): void {
    if (timer) clearInterval(timer); timer = null;
    if (onKey) layer.removeEventListener('keydown', onKey); onKey = null;
    layer.style.display = 'none'; layer.replaceChildren(); frame.inert = false;
    if (restore instanceof HTMLElement && restore.isConnected) restore.focus();
    restore = null;
  }
  function panel(title: string, body: string): HTMLElement {
    const p = css(document.createElement('div'), { background: '#111A2E', color: '#EEF3FF', border: '1px solid #24324F', 'border-radius': '24px', padding: '40px 48px', 'max-width': '900px', 'text-align': 'center', 'box-shadow': '0 20px 60px rgba(0,0,0,.6)' });
    const h = css(document.createElement('h2'), { margin: '0 0 12px', 'font-size': '40px' }); h.textContent = title;
    const b = css(document.createElement('p'), { margin: '0 0 24px', 'font-size': '24px', color: '#9AA8C7' }); b.textContent = body;
    p.append(h, b); return p;
  }
  function btn(label: string, primary: boolean): HTMLButtonElement {
    const b = document.createElement('button'); b.type = 'button'; b.textContent = label;
    css(b, { margin: '0 12px', padding: '16px 40px', 'font-size': '24px', 'border-radius': '14px', border: '3px solid transparent', color: '#EEF3FF', background: primary ? '#2F7BFF' : '#18243D', 'font-weight': '650' });
    b.addEventListener('focus', () => { b.style.setProperty('border-color', '#EEF3FF'); }); b.addEventListener('blur', () => { b.style.setProperty('border-color', 'transparent'); });
    return b;
  }
  function ask(title: string, body: string, yes: string, no: string): Promise<boolean> {
    return new Promise(resolve => {
      const p = panel(title, body), deny = btn(no, false), allow = btn(yes, true);
      const done = (v: boolean) => { close(); resolve(v); };
      deny.addEventListener('click', () => done(false)); allow.addEventListener('click', () => done(true));
      const row = document.createElement('div'); row.append(deny, allow); p.append(row);
      open(p, [deny, allow], () => done(false)); // the safe answer has focus first
    });
  }
  return {
    showCode(code, qrText, expiresAt, onClose) {
      close();
      const p = panel(t('pairTitle'), t('pairHint', { origin }));
      const c = css(document.createElement('div'), { 'font-size': '72px', 'font-weight': '800', 'letter-spacing': '8px', margin: '8px 0 20px', 'font-variant-numeric': 'tabular-nums' });
      c.textContent = `${code.slice(0, 4)}-${code.slice(4)}`;
      const qr = encodeQr(qrText), unit = Math.max(4, Math.floor(280 / (qr.size + 8)));
      const canvas = document.createElement('canvas'); canvas.width = canvas.height = (qr.size + 8) * unit;
      const g = canvas.getContext('2d');
      if (g) { g.fillStyle = '#fff'; g.fillRect(0, 0, canvas.width, canvas.height); g.fillStyle = '#000'; qr.dark.forEach((row, r) => row.forEach((v, col) => { if (v) g.fillRect((col + 4) * unit, (r + 4) * unit, unit, unit); })); }
      const left = css(document.createElement('p'), { 'font-size': '22px', color: '#9AA8C7', margin: '16px 0' });
      const closeBtn = btn(t('close'), false); closeBtn.addEventListener('click', onClose);
      p.append(c, canvas, left, closeBtn);
      const tick = () => { const s = Math.max(0, Math.round((expiresAt - Date.now()) / 1000)); left.textContent = t('expires', { t: `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}` }); if (!s) onClose(); };
      open(p, [closeBtn], onClose); tick(); timer = setInterval(tick, 1000);
    },
    hideCode: close,
    confirmPair: device => ask(t('allowTitle'), t('allowBody', { device }), t('allow'), t('deny')),
    confirmSend: (title, device) => ask(t('sendTitle'), t('sendBody', { device, title }), t('open'), t('cancel')),
    confirmCast: (host, device) => ask(t('castTitle'), t('castBody', { device, host }), t('play'), t('cancel')),
    confirmSource: (name, kind, host, device) => ask(t('sourceTitle'), t('sourceBody', { device, name, kind: kind === 'm3u' ? 'M3U' : 'Xtream', host }), t('add'), t('cancel')),
    /** Device management panel: one Disconnect per phone, Disconnect all, Pair a phone, Close. */
    showDevices(list: ReadonlyArray<{ id: string; deviceName: string }>, h: { revoke(id: string): void; revokeAll(): void; pair(): void }) {
      close();
      const p = panel(t('devicesTitle'), list.length ? '' : t('noDevices'));
      const buttons: HTMLButtonElement[] = [];
      for (const d of list) {
        const row = css(document.createElement('div'), { display: 'flex', 'align-items': 'center', 'justify-content': 'space-between', gap: '24px', margin: '8px 0', 'font-size': '26px' });
        const name = document.createElement('span'); name.textContent = d.deviceName;
        const b = btn(t('disconnect'), false); b.addEventListener('click', () => { close(); h.revoke(d.id); });
        row.append(name, b); p.append(row); buttons.push(b);
      }
      const actions = document.createElement('div');
      const closeBtn = btn(t('close'), false), pair = btn(t('pairAnother'), true);
      closeBtn.addEventListener('click', close); pair.addEventListener('click', () => { close(); h.pair(); });
      actions.append(closeBtn);
      if (list.length > 1) { const all = btn(t('disconnectAll'), false); all.addEventListener('click', () => { close(); h.revokeAll(); }); actions.append(all); buttons.push(all); }
      actions.append(pair); p.append(actions);
      open(p, [closeBtn, ...buttons, pair], close);
    },
    notice(kind: RelayNotice, detail = '') {
      renderHint(); toast.textContent = t(kind, { detail }); toast.style.display = 'block';
      if (toastTimer) clearTimeout(toastTimer); toastTimer = setTimeout(() => { toast.style.display = 'none'; }, 4000);
    },
    dispose() { close(); layer.remove(); toast.remove(); hint.remove(); },
  };
}

/** Dev-flag entry point. The yellow key (or "y" on a keyboard) asks for a pairing code. */
export function mountRelayBridge(o: { frame: HTMLElement; catalog: Pick<CatalogService, 'index' | 'get'>; origin: string; locale: () => Locale; restricted: () => Promise<boolean>;
  app?: () => FrameApi | null; sources?: SourceSink | null; persist?: RelayPersist }): () => void {
  if (!relayOriginAllowed(o.origin)) throw new Error('RELAY_ORIGIN');
  const ui = overlayUi(o.frame, o.locale, o.origin);
  const transport = createFetchTransport(o.origin, { fetch: (url, init) => window.fetch(url, init), EventSource: window.EventSource, setTimeout: (fn, ms) => window.setTimeout(fn, ms) });
  const client = createRelayClient({ transport, target: domRelayTarget(o.frame, o.catalog, o.restricted, o.app, o.sources ?? null), ui, relayOrigin: o.origin, tvName: 'LORI TV',
    ...(o.persist ? { persist: o.persist } : {}), setTimer: (fn, ms) => window.setTimeout(fn, ms) });
  void client.resume().catch(() => undefined);
  const pair = () => { void client.startPairing().catch(() => ui.notice('offline')); };
  const onKey = (e: KeyboardEvent) => {
    if (e.key !== 'ColorF2Yellow' && e.keyCode !== 405 && !(e.key === 'y' && !e.repeat)) return;
    const a = document.activeElement;
    if (a instanceof HTMLInputElement || a instanceof HTMLTextAreaElement || client.busy()) return;
    e.preventDefault();
    // With phones paired, Yellow opens device management; otherwise it shows a pairing code.
    const list = client.sessions();
    if (list.length) ui.showDevices(list, { revoke: id => { void client.revoke(id).then(() => ui.notice('ended')).catch(() => ui.notice('offline')); }, revokeAll: () => { void client.revokeAll().catch(() => ui.notice('offline')); }, pair });
    else pair();
  };
  document.addEventListener('keydown', onKey);
  return () => { document.removeEventListener('keydown', onKey); void client.stop(); ui.dispose(); };
}
