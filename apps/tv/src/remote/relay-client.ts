// LORI Remote, TV side: receives relay events and maps phone commands onto the app's existing remote
// actions (input/remote-input.ts) and search screen. Everything is injected (transport, target, UI),
// so host tests run with a fake transport and no network.
//
// Security rules enforced here, on top of the relay's own checks:
//  - a phone is accepted only after an explicit on-screen confirmation on the TV, made with the TV's
//    own remote (the phone's commands are ignored while any confirmation is open);
//  - commands from a session this TV did not approve are dropped, and unknown live sessions revoked;
//  - every command is re-validated against the strict schema (no URLs; Send to TV is a WorkKey);
//  - Send to TV always asks on screen before it changes what is playing;
//  - kids profiles fail closed: no remote search results and no Send to TV.
// NOT reachable in production. The dev build includes it only when built with a relay origin, and the
// network gate stays closed until DEC-24 is approved (see docs/DEC-24-NETWORK-GATE-PROPOSAL.md).
import type { RemoteAction } from '../input/remote-input';
import { isWorkKey } from '../identity/work-key';
import { checkCastUrl, CAST_URL_MAX } from '../cast/cast-url';

export type RelayNav = 'up' | 'down' | 'left' | 'right' | 'ok' | 'back' | 'home';
export type RelayMsg =
  | { type: 'nav'; key: RelayNav }
  | { type: 'playback'; action: 'play' | 'pause' | 'stop' | 'ch+' | 'ch-' }
  | { type: 'playback'; action: 'seek'; seconds: number }
  | { type: 'search'; query: string }
  | { type: 'send'; workKey: string }
  | { type: 'open'; workKey: string }
  | { type: 'cast-url'; url: string }
  | { type: 'add-source'; kind: 'm3u'; name: string; url: string }
  | { type: 'add-source'; kind: 'xtream'; name: string; server: string; username: string; password: string };
export type SourceRequest = Extract<RelayMsg, { type: 'add-source' }>;
/** What the TV remembers to recover after a restart: its relay token and the phones it approved. */
export interface RelaySaved { token: string; sessions: Array<{ id: string; deviceName: string }> }
export interface RelayPersist { load(): Promise<RelaySaved | null>; save(v: RelaySaved | null): Promise<void> }
export interface ResultItem { workKey: string; title: string; year: number | null; kind: 'movie' | 'series' | 'episode' | 'channel' }
export type RelayEventName = 'ready' | 'pair-request' | 'command' | 'session-ended' | 'closed';
export interface RelayEvent { event: RelayEventName; data: unknown }
export interface PairCode { code: string; codeExpiresAt: number }

export interface RelayTransport {
  register(name: string): Promise<PairCode>;
  newCode(): Promise<PairCode>;
  cancelCode(): Promise<void>;
  /** Opens the event stream; resolves to a closer. Reconnects are the transport's job. */
  connect(onEvent: (e: RelayEvent) => void): Promise<() => void>;
  decide(sessionId: string, allow: boolean): Promise<boolean>;
  revoke(sessionId?: string): Promise<number>;
  results(sessionId: string, query: string, items: ResultItem[]): Promise<void>;
  logout(): Promise<void>;
  /** The current TV token (for session recovery) and restoring a saved one. */
  token(): string | null;
  restore(token: string): void;
}
export interface RelayTarget {
  /** Feeds one action through the app's normal remote-input path. */
  key(action: RemoteAction): void;
  home(): void;
  playerActive(): boolean;
  seek(seconds: number): void;
  /** Shows the query on the app's search screen and returns the top results (titles only). */
  search(query: string): ResultItem[];
  lookup(workKey: string): { title: string } | null;
  /** Called only after the on-screen confirmation. */
  openWork(workKey: string): void;
  /** Direct navigation to a title's Details (no playback change). False when the title is unknown. */
  openDetails(workKey: string): boolean;
  /** Saves a source the user confirmed on the TV. Secrets go to the TV credential store only. */
  addSource(req: SourceRequest): Promise<{ ok: true } | { ok: false; error: string }>;
  /** LORI Cast stage 2: plays a checked direct URL after confirmation; refuses origins the build does not approve. Absent: casting URLs is off. */
  castUrl?(url: string, host: string): Promise<{ ok: true } | { ok: false; error: string }>;
  /** True when the active profile is a kids profile (fail closed). */
  restricted(): Promise<boolean>;
}
export type RelayNotice = 'paired' | 'denied' | 'ended' | 'unknownItem' | 'restricted' | 'offline' | 'online' | 'opened' | 'sourceAdded' | 'sourceFailed' | 'expired' | 'castRefused' | 'castPlaying';
export interface RelayUi {
  showCode(code: string, qrText: string, expiresAt: number, onClose: () => void): void;
  hideCode(): void;
  confirmPair(deviceName: string): Promise<boolean>;
  confirmSend(title: string, deviceName: string): Promise<boolean>;
  /** Shows the source name, kind and host only (never the path, query or credentials). */
  confirmSource(name: string, kind: 'm3u' | 'xtream', host: string, deviceName: string): Promise<boolean>;
  /** Shows the host only (never the path or query, which may hold tokens). */
  confirmCast?(host: string, deviceName: string): Promise<boolean>;
  notice(kind: RelayNotice, detail?: string): void;
}

const NAV: readonly string[] = ['up', 'down', 'left', 'right', 'ok', 'back', 'home'];
const PLAY: readonly string[] = ['play', 'pause', 'stop', 'ch+', 'ch-'];
const UNSAFE_TEXT = /[\p{Cc}\u2028\u2029\u202a-\u202e\u2066-\u2069]/u;
const plain = (x: unknown): x is Record<string, unknown> => !!x && typeof x === 'object' && !Array.isArray(x) && Object.getPrototypeOf(x) === Object.prototype;
const exact = (x: Record<string, unknown>, keys: string[]) => Object.keys(x).length === keys.length && keys.every(k => Object.hasOwn(x, k));

/** Defence in depth: the same strict schema the relay applies (services/remote-relay/src/schema.mjs). */
export function parseRelayCommand(x: unknown): RelayMsg | null {
  if (!plain(x)) return null;
  if (x.type === 'nav' && exact(x, ['type', 'key']) && typeof x.key === 'string' && NAV.includes(x.key)) return { type: 'nav', key: x.key as RelayNav };
  if (x.type === 'playback' && x.action === 'seek' && exact(x, ['type', 'action', 'seconds']) && Number.isSafeInteger(x.seconds) && x.seconds !== 0 && Math.abs(x.seconds as number) <= 3600) return { type: 'playback', action: 'seek', seconds: x.seconds as number };
  if (x.type === 'playback' && exact(x, ['type', 'action']) && typeof x.action === 'string' && PLAY.includes(x.action)) return { type: 'playback', action: x.action as 'play' };
  if (x.type === 'search' && exact(x, ['type', 'query']) && typeof x.query === 'string') {
    const q = x.query.normalize('NFC').trim();
    return q && [...q].length <= 80 && !UNSAFE_TEXT.test(q) ? { type: 'search', query: q } : null;
  }
  if (x.type === 'send' && exact(x, ['type', 'workKey']) && isWorkKey(x.workKey)) return { type: 'send', workKey: x.workKey as string };
  if (x.type === 'open' && exact(x, ['type', 'workKey']) && isWorkKey(x.workKey)) return { type: 'open', workKey: x.workKey as string };
  if (x.type === 'cast-url' && exact(x, ['type', 'url'])) return typeof x.url === 'string' && x.url.length <= CAST_URL_MAX ? { type: 'cast-url', url: x.url } : null; // policy check (with a reason shown) in onCommand
  if (x.type === 'add-source' && typeof x.name === 'string') {
    const name = x.name.normalize('NFC').trim();
    if (!name || [...name].length > 40 || UNSAFE_TEXT.test(name)) return null;
    const url = (v: unknown, originOnly: boolean): string | null => {
      if (typeof v !== 'string' || v.length > 2048 || UNSAFE_TEXT.test(v)) return null;
      let u: URL; try { u = new URL(v); } catch { return null; }
      if ((u.protocol !== 'https:' && u.protocol !== 'http:') || u.username || u.password || u.hash) return null;
      return originOnly ? (u.pathname === '/' && !u.search ? u.origin : null) : u.href;
    };
    const secret = (v: unknown) => (typeof v === 'string' && v.length >= 1 && v.length <= 128 && !UNSAFE_TEXT.test(v) ? v : null);
    if (x.kind === 'm3u' && exact(x, ['type', 'kind', 'name', 'url'])) { const u = url(x.url, false); return u ? { type: 'add-source', kind: 'm3u', name, url: u } : null; }
    if (x.kind === 'xtream' && exact(x, ['type', 'kind', 'name', 'server', 'username', 'password'])) {
      const server = url(x.server, true), username = secret(x.username), password = secret(x.password);
      return server && username && password ? { type: 'add-source', kind: 'xtream', name, server, username, password } : null;
    }
  }
  return null;
}

interface SessionInfo { deviceName: string }

export function createRelayClient(o: { transport: RelayTransport; target: RelayTarget; ui: RelayUi; relayOrigin: string; tvName?: string;
  /** Session recovery across app restarts (dev: the TV credential store). */
  persist?: RelayPersist;
  /** Reconnect scheduling after the relay stream gave up (backoff 2 s → 60 s). */
  setTimer?: (fn: () => void, ms: number) => unknown }) {
  const approved = new Map<string, SessionInfo>();
  let offline = false, retryMs = 2000, retrying = false;
  const save = () => { const token = o.transport.token(); void o.persist?.save(token ? { token, sessions: [...approved].map(([id, v]) => ({ id, deviceName: v.deviceName })) } : null).catch(() => undefined); };
  function scheduleReconnect(): void {
    if (retrying || !o.setTimer || !registered) return;
    retrying = true;
    o.setTimer(() => { retrying = false; ensureConnected().catch(() => scheduleReconnect()); }, retryMs);
    retryMs = Math.min(retryMs * 2, 60_000);
  }
  const prompted = new Set<string>(); // pair requests already answered or on screen (a reconnect may repeat them)
  let modal = false, closer: (() => void) | null = null, connecting: Promise<void> | null = null, dropped = 0;
  const qrText = (code: string) => `${o.relayOrigin}/#pair=${code}`;

  async function ensureConnected(): Promise<void> {
    if (closer) return;
    connecting ??= o.transport.connect(e => { void handle(e); }).then(c => { closer = c; }).finally(() => { connecting = null; });
    return connecting;
  }
  async function withModal<T>(run: () => Promise<T>, fallback: T): Promise<T> {
    if (modal) return fallback;
    modal = true;
    try { return await run(); } finally { modal = false; }
  }

  async function onPairRequest(data: unknown): Promise<void> {
    if (!plain(data) || typeof data.sessionId !== 'string' || typeof data.deviceName !== 'string') return;
    const { sessionId } = data, deviceName = data.deviceName.slice(0, 40);
    if (prompted.has(sessionId)) return;
    prompted.add(sessionId);
    o.ui.hideCode();
    // One prompt at a time: a second phone arriving while a prompt is open is refused.
    if (modal) { await o.transport.decide(sessionId, false).catch(() => false); return; }
    const allow = await withModal(() => o.ui.confirmPair(deviceName), false);
    const ok = await o.transport.decide(sessionId, allow).catch(() => false);
    if (allow && ok) { approved.set(sessionId, { deviceName }); save(); o.ui.notice('paired', deviceName); }
    else o.ui.notice('denied', deviceName);
  }

  async function onCommand(data: unknown): Promise<void> {
    if (!plain(data) || typeof data.sessionId !== 'string') return;
    const session = approved.get(data.sessionId);
    const msg = parseRelayCommand(data.msg);
    // Unsolicited (unknown session), malformed, or arriving while the TV shows a confirmation: dropped.
    if (!session || !msg || modal) { dropped++; return; }
    const t = o.target;
    switch (msg.type) {
      case 'nav': if (msg.key === 'home') t.home(); else t.key(msg.key); return;
      case 'playback':
        if (msg.action === 'seek') { if (t.playerActive()) t.seek(msg.seconds); return; }
        if (msg.action === 'stop') { if (t.playerActive()) t.key('back'); return; } // Back in the player = Stop/Close (Phase 01)
        t.key(msg.action === 'ch+' ? 'channelUp' : msg.action === 'ch-' ? 'channelDown' : msg.action);
        return;
      case 'search': {
        const items = (await t.restricted()) ? [] : t.search(msg.query).slice(0, 20);
        await o.transport.results(data.sessionId, msg.query, items).catch(() => undefined);
        return;
      }
      case 'send': {
        if (await t.restricted()) { o.ui.notice('restricted'); return; }
        const item = t.lookup(msg.workKey);
        if (!item) { o.ui.notice('unknownItem'); return; }
        const yes = await withModal(() => o.ui.confirmSend(item.title, session.deviceName), false);
        if (yes && approved.has(data.sessionId)) { t.openWork(msg.workKey); o.ui.notice('opened', item.title); }
        return;
      }
      case 'open': {
        // Navigation only. While something plays, leaving the player needs the same confirmation as Send.
        if (await t.restricted()) { o.ui.notice('restricted'); return; }
        const item = t.lookup(msg.workKey);
        if (!item) { o.ui.notice('unknownItem'); return; }
        if (t.playerActive()) {
          const yes = await withModal(() => o.ui.confirmSend(item.title, session.deviceName), false);
          if (!yes || !approved.has(data.sessionId)) return;
          t.key('back');
        }
        if (!t.openDetails(msg.workKey)) o.ui.notice('unknownItem');
        return;
      }
      case 'cast-url': {
        // Stage 2 cast: kids fail closed; off unless the build provides a cast target and confirmation UI.
        if (await t.restricted()) { o.ui.notice('restricted'); return; }
        const c = checkCastUrl(msg.url);
        if (!c.ok) { o.ui.notice('castRefused', c.reason); return; }
        if (!t.castUrl || !o.ui.confirmCast) { o.ui.notice('castRefused', 'DISABLED'); return; }
        const confirm = o.ui.confirmCast.bind(o.ui);
        const yes = await withModal(() => confirm(c.host, session.deviceName), false);
        if (!yes || !approved.has(data.sessionId)) return;
        const r = await t.castUrl(c.url, c.host).catch(() => ({ ok: false as const, error: 'FAILED' }));
        o.ui.notice(r.ok ? 'castPlaying' : 'castRefused', r.ok ? c.host : r.error);
        return;
      }
      case 'add-source': {
        // Kids profiles cannot add sources. The TV shows name, kind and host; nothing secret is displayed,
        // logged or sent back to the phone. Only the TV's own remote can confirm.
        if (await t.restricted()) { o.ui.notice('restricted'); return; }
        let host = '';
        try { host = new URL(msg.kind === 'm3u' ? msg.url : msg.server).host; } catch { return; }
        const yes = await withModal(() => o.ui.confirmSource(msg.name, msg.kind, host, session.deviceName), false);
        if (!yes || !approved.has(data.sessionId)) return;
        const r = await t.addSource(msg).catch(() => ({ ok: false as const, error: 'FAILED' }));
        if (r.ok) o.ui.notice('sourceAdded', msg.name); else o.ui.notice('sourceFailed', r.error);
        return;
      }
    }
  }

  async function handle(e: RelayEvent): Promise<void> {
    switch (e.event) {
      case 'pair-request': return onPairRequest(e.data);
      case 'command': return onCommand(e.data);
      case 'session-ended':
        if (plain(e.data) && typeof e.data.sessionId === 'string' && approved.delete(e.data.sessionId)) { save(); o.ui.notice('ended'); }
        return;
      case 'ready': {
        // The stream may open after a phone already submitted the code (its pair-request was emitted to
        // nobody): pending sessions are prompted now. Live sessions this TV did not approve are revoked.
        const list = plain(e.data) && Array.isArray(e.data.sessions) ? e.data.sessions : [];
        if (offline) { offline = false; o.ui.notice('online'); }
        retryMs = 2000;
        // Recovery: phones approved earlier that the relay no longer knows (expired, relay restart) are forgotten.
        const live = new Set(list.filter(plain).map(s => s.sessionId));
        let changed = false;
        for (const id of [...approved.keys()]) if (!live.has(id)) { approved.delete(id); changed = true; }
        if (changed) save();
        for (const s of list) {
          if (!plain(s) || typeof s.sessionId !== 'string') continue;
          if (s.status === 'active' && !approved.has(s.sessionId)) await o.transport.revoke(s.sessionId).catch(() => 0);
          else if (s.status === 'pending') void onPairRequest({ sessionId: s.sessionId, deviceName: s.deviceName });
        }
        return;
      }
      // The stream gave up (relay or network down). Approved phones are kept; the client reconnects with
      // backoff and the next 'ready' reconciles them. Only the relay can end a session.
      case 'closed': closer = null; if (!offline) { offline = true; o.ui.notice('offline'); } scheduleReconnect(); return;
    }
  }

  let registered = false;
  return {
    /** User action on the TV ("Pair phone"): shows a fresh code and QR until paired, closed or expired. */
    async startPairing(): Promise<void> {
      if (modal) return;
      const code = registered ? await o.transport.newCode() : await o.transport.register(o.tvName ?? 'LORI TV');
      registered = true; save();
      await ensureConnected();
      o.ui.showCode(code.code, qrText(code.code), code.codeExpiresAt, () => { o.ui.hideCode(); void o.transport.cancelCode().catch(() => undefined); });
    },
    async revokeAll(): Promise<void> { await o.transport.revoke(); approved.clear(); save(); },
    /** Device management: disconnect one phone. */
    async revoke(sessionId: string): Promise<boolean> {
      if (!approved.has(sessionId)) return false;
      await o.transport.revoke(sessionId); approved.delete(sessionId); save(); return true;
    },
    /**
     * Session recovery after an app restart: restores the saved TV token and approved phones and reconnects.
     * A token the relay refuses (expired, relay restarted) clears the saved state; the user pairs again.
     */
    async resume(): Promise<'resumed' | 'none' | 'expired' | 'offline'> {
      const saved = await o.persist?.load().catch(() => null);
      if (!saved || typeof saved.token !== 'string' || !Array.isArray(saved.sessions)) return 'none';
      o.transport.restore(saved.token); registered = true;
      for (const s of saved.sessions.slice(0, 8)) if (typeof s?.id === 'string' && typeof s.deviceName === 'string') approved.set(s.id, { deviceName: s.deviceName.slice(0, 40) });
      try { await ensureConnected(); return 'resumed'; }
      catch (e) {
        if (/RELAY_40[13]/.test(String((e as Error)?.message))) { approved.clear(); registered = false; await o.persist?.save(null).catch(() => undefined); o.ui.notice('expired'); return 'expired'; }
        offline = true; scheduleReconnect(); return 'offline';
      }
    },
    async stop(): Promise<void> { closer?.(); closer = null; approved.clear(); if (registered) await o.transport.logout().catch(() => undefined); registered = false; await o.persist?.save(null).catch(() => undefined); },
    online: () => !offline && !!closer,
    handle,
    sessions: () => [...approved.entries()].map(([id, s]) => ({ id, deviceName: s.deviceName })),
    dropped: () => dropped,
    busy: () => modal,
  };
}
export type RelayClient = ReturnType<typeof createRelayClient>;

/** Allowed relay origins: https anywhere, or plain http on loopback for local testing only. */
export function relayOriginAllowed(origin: string): boolean {
  let u: URL; try { u = new URL(origin); } catch { return false; }
  if (u.origin !== origin || u.username || u.password) return false;
  return u.protocol === 'https:' || (u.protocol === 'http:' && (u.hostname === '127.0.0.1' || u.hostname === 'localhost' || u.hostname === '[::1]'));
}

interface Fetchish { (url: string, init: { method: string; headers: Record<string, string>; body?: string; credentials: 'omit'; cache: 'no-store' }): Promise<{ status: number; json(): Promise<unknown> }> }
interface EventSourceish { addEventListener(type: string, fn: (e: MessageEvent<string>) => void): void; close(): void; onerror: ((e: Event) => void) | null }

/** Relay transport over fetch + EventSource (SSE). The stream is opened with a single-use ticket. */
export function createFetchTransport(origin: string, deps: { fetch: Fetchish; EventSource: new (url: string) => EventSourceish; setTimeout: (fn: () => void, ms: number) => unknown }): RelayTransport {
  if (!relayOriginAllowed(origin)) throw new Error('RELAY_ORIGIN');
  let token: string | null = null;
  async function call(path: string, body?: unknown, method = 'POST'): Promise<Record<string, unknown>> {
    const headers: Record<string, string> = { 'content-type': 'application/json' };
    if (token) headers.authorization = `Bearer ${token}`;
    const res = await deps.fetch(`${origin}/api/v1/tv/${path}`, { method, headers, ...(method === 'POST' ? { body: JSON.stringify(body ?? {}) } : {}), credentials: 'omit', cache: 'no-store' });
    const json = await res.json().catch(() => null);
    if (res.status < 200 || res.status >= 300 || !plain(json)) throw new Error(`RELAY_${res.status}`);
    return json;
  }
  const code = (j: Record<string, unknown>): PairCode => {
    if (typeof j.code !== 'string' || !/^[A-Z2-9]{8}$/.test(j.code) || typeof j.codeExpiresAt !== 'number') throw new Error('RELAY_SCHEMA');
    return { code: j.code, codeExpiresAt: j.codeExpiresAt };
  };
  return {
    async register(name) { const j = await call('register', { name }); if (typeof j.tvToken !== 'string') throw new Error('RELAY_SCHEMA'); token = j.tvToken; return code(j); },
    async newCode() { return code(await call('code')); },
    async cancelCode() { await call('cancel-code'); },
    async connect(onEvent) {
      let source: EventSourceish | null = null, stopped = false, backoff = 1000;
      const open = async (): Promise<void> => {
        const j = await call('stream-ticket');
        if (stopped || typeof j.ticket !== 'string') return;
        source = new deps.EventSource(`${origin}/api/v1/tv/events?ticket=${encodeURIComponent(j.ticket)}`);
        for (const name of ['ready', 'pair-request', 'command', 'session-ended', 'closed'] as const)
          source.addEventListener(name, e => { backoff = 1000; let data: unknown = null; try { data = JSON.parse(e.data); } catch { return; } onEvent({ event: name, data }); });
        // A used ticket cannot reconnect; open a new stream with a new ticket after a backoff.
        source.onerror = () => { source?.close(); source = null; if (stopped) return; deps.setTimeout(() => { void open().catch(() => onEvent({ event: 'closed', data: { reason: 'offline' } })); }, backoff); backoff = Math.min(backoff * 2, 30_000); };
      };
      await open();
      return () => { stopped = true; source?.close(); source = null; };
    },
    async decide(sessionId, allow) { await call('decision', { sessionId, allow }); return true; },
    async revoke(sessionId) { const j = await call('revoke', sessionId === undefined ? {} : { sessionId }); return typeof j.revoked === 'number' ? j.revoked : 0; },
    async results(sessionId, query, items) { await call('results', { sessionId, query, items }); },
    async logout() { if (token) await call('logout'); token = null; },
    token: () => token,
    restore(t) { token = t; },
  };
}
