// Connects the owner's own sources (package 3, W3/W4/W5) to the unified catalog and to Live TV.
// A source is fetched only when BOTH hold:
//   1. its server origin is in this package's approved network profile (CSP connect-src; the owner approves the exact
//      origin before a build, P3-C). Anything else is "not in this build" and is never requested;
//   2. the owner confirmed on the TV that LORI may connect to that server (asked once per source, revocable).
// Secrets are read from the credential store only here, at load time; no URL that carries one is logged, stored or
// shown. Library content is untrusted and bounded by the library modules. Nothing here widens an origin: playback
// still passes the source gate, the media check and the final AVPlay origin check, which use the build's media list.
import type { CredentialStore } from '../storage/credentials';
import type { KeyValueStore } from '../storage/kv';
import type { SourceDescriptor, SourceRegistry } from './source-registry';
import { rankSubtitles } from '../player/subtitle-priority';
import { LibraryFailure, type LibraryChannel, type LibraryHttp, type ResolveOptions, type UserLibrary } from './user-library';
import type { CatalogPart } from '../app/catalog-service';
import type { Candidate } from '../providers/contracts';
import type { WorkKey } from '../identity/work-key';
import { shiftGuide, type GuideResult } from '../live/xmltv';
import { createM3uLibrary } from './m3u-library';
import { createXtreamLibrary } from './xtream-library';
import { xtreamServer } from '../providers/xtream';
import { createJellyfinLibrary, jellyfinQuickConnect } from './jellyfin-library';

export type ConnectStatus = 'disabled' | 'credential-missing' | 'not-in-build' | 'needs-approval' | 'needs-sign-in' | 'ready' | 'connected' | 'failed' | 'blocked-by-registry';
/** Jellyfin Quick Connect: poll every 5 s for at most 5 minutes (the code on screen expires on the server too). */
export const QUICK_CONNECT = Object.freeze({ pollMs: 5000, maxMs: 300000 });
/** How long signing out waits for the server; the login is already gone from the TV by then. */
export const SIGN_OUT_WAIT_MS = 5000;
/** Sources connected at the same time at start-up: one silent server must not hold up the others. */
const CONNECT_AT_ONCE = 3;
interface JellyfinSecret { origin: string; token?: string; userId?: string; deviceId?: string }
const jellyfinSecret = (s: string): JellyfinSecret | null => { try { const v = JSON.parse(s) as JellyfinSecret; return typeof v.origin === 'string' ? v : null; } catch { return null; } };
export interface SourceSummary { movies: number; series: number; channels: number; guide: boolean }
export type TestResult = { ok: true; summary: SourceSummary } | { ok: false; reason: string };
export interface LiveFeed { sourceId: string; name: string; channels: Array<LibraryChannel & { url: string }>; guide: GuideResult | null }
export interface CatalogTarget { attachUser(id: string, part: CatalogPart, candidates: (k: WorkKey) => Candidate[]): void; detachUser(id: string): void; addUserEpisodes(id: string, list: NonNullable<CatalogPart['episodes']>): void }

const APPROVALS = 'sources/approved-origins', OFFSETS = 'sources/guide-offset';
const reasonOf = (e: unknown) => (e instanceof LibraryFailure ? e.reason : 'FAILED');

export function createSourceConnector(o: {
  registry: SourceRegistry; credentials: CredentialStore; kv: KeyValueStore; http: LibraryHttp; catalog: CatalogTarget;
  /** API origins of this package's approved network profile (connect-src). Empty: no source is ever fetched. */
  buildOrigins: ReadonlySet<string>;
  /** Signed provider registry: true when this server's provider is switched off or revoked. Read each time. */
  registryBlocks?: (origin: string) => boolean;
  /** Media origins of this package (the final AVPlay check uses the same list); a connected source plays only inside it. */
  mediaOrigins?: ReadonlySet<string>;
  allowPrivateHttp: () => boolean; subtitlePriority?: () => readonly string[]; nowMs: () => number;
  /** Device id for a new Jellyfin sign-in (random, per source); and the waits between Quick Connect polls. */
  randomId?: () => string; sleep?: (ms: number, signal: AbortSignal) => Promise<void>;
  /** Live channels and guides of every connected source, after each change. */
  onLive?: (feeds: LiveFeed[]) => void;
  /** Library factory per kind; tests inject fixtures. Jellyfin (W5) registers its own. */
  libraries?: Partial<Record<SourceDescriptor['kind'], (d: SourceDescriptor, secret: string) => UserLibrary | null>>;
}) {
  const connected = new Map<string, { library: UserLibrary; summary: SourceSummary; feed: LiveFeed; credentialRef: string; origin: string | null }>();
  const failures = new Map<string, string>();
  let connecting: Promise<Record<string, string>> | null = null;
  const approvals = async () => new Set((await o.kv.get<string[]>(APPROVALS).catch(() => undefined)) ?? []);
  const approvalKey = (d: SourceDescriptor, origin: string) => `${d.id} ${origin}`;
  const defaults: Record<string, (d: SourceDescriptor, secret: string) => UserLibrary | null> = {
    m3u: (d, secret) => createM3uLibrary({ sourceId: d.id, playlistUrl: secret, allowPrivateHttp: o.allowPrivateHttp(), http: o.http }),
    jellyfin: (d, secret) => {
      const v = jellyfinSecret(secret);
      if (!v?.token || !v.userId || !v.deviceId || v.origin !== originOf(d)) return null;
      return createJellyfinLibrary({ sourceId: d.id, name: d.name, credentialRef: d.credentialRef, origin: v.origin, client: { deviceId: v.deviceId, version: '1' }, session: { token: v.token, userId: v.userId }, http: o.http, conversions: true });
    },
    xtream: (d, secret) => {
      let v: { origin?: unknown; username?: unknown; password?: unknown };
      try { v = JSON.parse(secret) as typeof v; } catch { return null; }
      const server = xtreamServer(String(v.origin ?? ''), o.allowPrivateHttp());
      if ('error' in server || typeof v.username !== 'string' || typeof v.password !== 'string') return null;
      return createXtreamLibrary({ sourceId: d.id, name: d.name, credentialRef: d.credentialRef, server, credential: { username: v.username, password: v.password }, http: o.http });
    },
  };
  const factory = (k: SourceDescriptor['kind']) => o.libraries?.[k] ?? defaults[k];

  /** The server a source talks to, from its redacted display form (no secret needed). */
  function originOf(d: SourceDescriptor): string | null { try { return new URL(d.display).origin; } catch { return null; } }
  const pushLive = () => { try { o.onLive?.([...connected.values()].map(c => c.feed)); } catch { /* UI faults never break sources. */ } };

  async function status(d: SourceDescriptor): Promise<ConnectStatus> {
    if (!d.enabled) return 'disabled';
    const origin = originOf(d);
    if (!origin || !o.buildOrigins.has(origin)) return 'not-in-build';
    if (o.registryBlocks?.(origin)) return 'blocked-by-registry';
    if (!(await approvals()).has(approvalKey(d, origin))) return 'needs-approval';
    const secret = await o.credentials.get(d.credentialRef).catch(() => null);
    if (!secret) return 'credential-missing';
    if (d.kind === 'jellyfin' && !jellyfinSecret(secret)?.token) return 'needs-sign-in';
    if (connected.has(d.id)) return 'connected';
    return failures.has(d.id) ? 'failed' : 'ready';
  }
  async function find(id: string) { return (await o.registry.list()).find(x => x.id === id) ?? null; }
  async function open(id: string): Promise<{ d: SourceDescriptor; library: UserLibrary } | { error: string }> {
    const d = await find(id); if (!d) return { error: 'UNKNOWN' };
    const st = await status(d);
    if (st !== 'ready' && st !== 'connected' && st !== 'failed') return { error: st.toUpperCase().replace(/-/g, '_') };
    const secret = await o.credentials.get(d.credentialRef).catch(() => null); if (!secret) return { error: 'CREDENTIAL_MISSING' };
    const library = factory(d.kind)?.(d, secret) ?? null;
    return library ? { d, library } : { error: 'UNSUPPORTED' };
  }
  async function loadAll(d: SourceDescriptor, library: UserLibrary) {
    const loaded = await library.load();
    let guide: GuideResult | null = null;
    try { guide = (await library.guide?.(o.nowMs())) ?? null; } catch { guide = null; }
    const offset = (await o.kv.get<number>(`${OFFSETS}/${d.id}`).catch(() => undefined)) ?? 0;
    if (guide) guide = shiftGuide(guide, offset);
    const channels = loaded.channels.flatMap(c => { const url = library.channelUrl(c.id); return url ? [{ ...c, url }] : []; });
    const summary: SourceSummary = { movies: loaded.part.entries.filter(e => e.kind === 'movie').length, series: loaded.part.entries.filter(e => e.kind === 'series').length, channels: channels.length, guide: !!guide };
    return { loaded, guide, channels, summary };
  }
  return {
    status, originOf,
    /** The owner's yes on the TV for this source's server. Refused when the server is not in this package. */
    async approve(id: string): Promise<boolean> {
      const d = await find(id), origin = d && originOf(d);
      if (!d || !origin || !o.buildOrigins.has(origin)) return false;
      const set = await approvals(); set.add(approvalKey(d, origin)); await o.kv.put(APPROVALS, [...set]); return true;
    },
    async revoke(id: string): Promise<void> {
      await this.signOut(id).catch(() => false); // Removal goes on; the registry deletes the login as well.
      this.disconnect(id);
      const set = await approvals(); for (const k of [...set]) if (k.startsWith(`${id} `)) set.delete(k); await o.kv.put(APPROVALS, [...set]);
    },
    /** "Test source": loads once and reports counts or a reason code. It never returns or shows a secret or address. */
    async test(id: string): Promise<TestResult> {
      const r = await open(id); if ('error' in r) return { ok: false, reason: r.error };
      try { return { ok: true, summary: (await loadAll(r.d, r.library)).summary }; } catch (e) { return { ok: false, reason: reasonOf(e) }; }
    },
    async connect(id: string): Promise<TestResult> {
      const r = await open(id); if ('error' in r) return { ok: false, reason: r.error };
      try {
        const x = await loadAll(r.d, r.library);
        o.catalog.attachUser(r.d.id, x.loaded.part, k => r.library.candidates(k));
        connected.set(r.d.id, { library: r.library, summary: x.summary, feed: { sourceId: r.d.id, name: r.d.name, channels: x.channels, guide: x.guide }, credentialRef: r.d.credentialRef, origin: originOf(r.d) });
        failures.delete(r.d.id); pushLive();
        return { ok: true, summary: x.summary };
      } catch (e) { failures.set(r.d.id, reasonOf(e)); return { ok: false, reason: reasonOf(e) }; }
    },
    disconnect(id: string): void { if (connected.delete(id)) { o.catalog.detachUser(id); pushLive(); } failures.delete(id); },
    /** Start-up, and again when the network returns: every enabled, approved source that is not connected yet, a few at a time. */
    connectAll(): Promise<Record<string, string>> {
      return connecting ??= (async () => {
        const out: Record<string, string> = {}, queue = await o.registry.list();
        const next = async (): Promise<void> => {
          for (let d = queue.shift(); d; d = queue.shift()) {
            const st = await status(d);
            // A login the server refused is not tried again by itself: the owner signs in once more.
            if (st !== 'ready' && !(st === 'failed' && failures.get(d.id) !== 'UNAUTHORIZED')) { out[d.id] = st; continue; }
            const r = await this.connect(d.id); out[d.id] = r.ok ? 'connected' : r.reason;
          }
        };
        await Promise.all(Array.from({ length: CONNECT_AT_ONCE }, next));
        return out;
      })().finally(() => { connecting = null; });
    },
    /** Play time: the source says how this candidate can be played now. A refused login disconnects the source. */
    async resolve(c: Candidate, x: ResolveOptions = {}): Promise<Candidate> {
      const library = connected.get(c.providerId)?.library;
      if (!library?.resolve) return c;
      try {
        const got = await library.resolve(c, x);
        // The player takes a limited number of subtitle files: the owner's languages come first.
        return { ...got, subtitles: rankSubtitles(got.subtitles, o.subtitlePriority?.() ?? []) };
      } catch (e) {
        if (reasonOf(e) === 'UNAUTHORIZED' && connected.get(c.providerId)?.library === library) { this.disconnect(c.providerId); failures.set(c.providerId, 'UNAUTHORIZED'); }
        throw e;
      }
    },
    /** Series episodes from the source that owns them, when the owner opens the series. */
    async episodes(id: string, series: WorkKey): Promise<void> {
      const c = connected.get(id); if (!c) return;
      try { o.catalog.addUserEpisodes(id, await c.library.episodes(series)); } catch { /* The series keeps what it had. */ }
    },
    /**
     * Jellyfin sign-in (W5): only for a server this package lists and the owner allowed. Returns the code to show;
     * `done` resolves once the owner approved it in Jellyfin (token saved, library connected), or with a reason.
     * No password is typed on the TV. Cancel with the signal (Back).
     */
    async jellyfinSignIn(id: string, signal: AbortSignal): Promise<{ code: string; done: Promise<TestResult> } | { error: string }> {
      const d = await find(id); if (!d || d.kind !== 'jellyfin') return { error: 'UNKNOWN' };
      const st = await status(d); if (st !== 'needs-sign-in' && st !== 'ready' && st !== 'failed') return { error: st.toUpperCase().replace(/-/g, '_') };
      const origin = originOf(d)!, deviceId = o.randomId?.() ?? '';
      if (!/^[A-Za-z0-9]{8,64}$/.test(deviceId)) return { error: 'NO_RANDOM' };
      const qc = jellyfinQuickConnect({ origin, client: { deviceId, version: '1' }, http: o.http });
      let begun: { code: string; secret: string };
      try { begun = await qc.begin(); } catch (e) { return { error: reasonOf(e) }; }
      const sleep = o.sleep ?? ((ms: number, sig: AbortSignal) => new Promise<void>(r => { const t = setTimeout(r, ms); sig.addEventListener('abort', () => { clearTimeout(t); r(); }, { once: true }); }));
      const done = (async (): Promise<TestResult> => {
        for (let waited = 0; waited < QUICK_CONNECT.maxMs && !signal.aborted; waited += QUICK_CONNECT.pollMs) {
          await sleep(QUICK_CONNECT.pollMs, signal); if (signal.aborted) break;
          let session; try { session = await qc.poll(begun.secret); } catch (e) { return { ok: false, reason: reasonOf(e) }; }
          if (!session) continue;
          await o.registry.setSecret(id, JSON.stringify({ origin, token: session.token, userId: session.userId, deviceId }));
          return this.connect(id);
        }
        return { ok: false, reason: signal.aborted ? 'CANCELLED' : 'EXPIRED' };
      })();
      return { code: begun.code, done };
    },
    /**
     * Jellyfin sign-out: the login is deleted from this TV first, then the server ends the session. The server stays
     * listed. Returns false when the server did not confirm: the login may still work until the owner removes the
     * device in Jellyfin.
     */
    async signOut(id: string): Promise<boolean> {
      const d = await find(id); if (!d || d.kind !== 'jellyfin') return true;
      const secret = await o.credentials.get(d.credentialRef).catch(() => null);
      this.disconnect(id);
      const forget = async () => { await o.registry.setSecret(id, JSON.stringify({ origin: originOf(d) })); };
      const v = secret ? jellyfinSecret(secret) : null, origin = originOf(d);
      if (!v?.token || !v.userId || !v.deviceId || v.origin !== origin || !origin) { await forget(); return true; }
      const library = createJellyfinLibrary({ sourceId: d.id, name: d.name, credentialRef: d.credentialRef, origin, client: { deviceId: v.deviceId, version: '1' }, session: { token: v.token, userId: v.userId }, http: o.http });
      // Only a server this package lists and the owner allowed is contacted, also to say goodbye.
      if (!o.buildOrigins.has(origin) || o.registryBlocks?.(origin) || !(await approvals()).has(approvalKey(d, origin))) { await forget(); return false; }
      const ctl = new AbortController(), timer = setTimeout(() => ctl.abort(), SIGN_OUT_WAIT_MS);
      let forgotten = false;
      try { await library.signOut(async () => { await forget(); forgotten = true; }, ctl.signal); return true; } catch (e) { if (!forgotten) throw e; return false; } finally { clearTimeout(timer); }
    },
    /** Guide time offset for one source, in minutes (applied on the next connect). */
    async setGuideOffset(id: string, minutes: number): Promise<void> { await o.kv.put(`${OFFSETS}/${id}`, Number.isInteger(minutes) ? Math.max(-840, Math.min(840, minutes)) : 0); },
    summary: (id: string) => connected.get(id)?.summary ?? null,
    /** Source gate state (resolver/gate.ts): only a connected source is known, and only this package's media origins are approved. */
    userSource: (providerId: string) => (connected.has(providerId) ? { enabled: !o.registryBlocks?.(connected.get(providerId)!.origin ?? ''), approvedOrigins: o.mediaOrigins ?? new Set<string>(), allowPrivateHttp: false } : null),
    credentialAvailable: (ref: string) => [...connected.values()].some(c => c.credentialRef === ref),
    failure: (id: string) => failures.get(id) ?? null,
  };
}
export type SourceConnector = ReturnType<typeof createSourceConnector>;
