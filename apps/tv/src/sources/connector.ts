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
import { LibraryFailure, type LibraryChannel, type LibraryHttp, type UserLibrary } from './user-library';
import type { CatalogPart } from '../app/catalog-service';
import type { Candidate } from '../providers/contracts';
import type { WorkKey } from '../identity/work-key';
import { shiftGuide, type GuideResult } from '../live/xmltv';
import { createM3uLibrary } from './m3u-library';
import { createXtreamLibrary } from './xtream-library';
import { xtreamServer } from '../providers/xtream';

export type ConnectStatus = 'disabled' | 'credential-missing' | 'not-in-build' | 'needs-approval' | 'ready' | 'connected' | 'failed';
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
  allowPrivateHttp: () => boolean; nowMs: () => number;
  /** Live channels and guides of every connected source, after each change. */
  onLive?: (feeds: LiveFeed[]) => void;
  /** Library factory per kind; tests inject fixtures. Jellyfin (W5) registers its own. */
  libraries?: Partial<Record<SourceDescriptor['kind'], (d: SourceDescriptor, secret: string) => UserLibrary | null>>;
}) {
  const connected = new Map<string, { library: UserLibrary; summary: SourceSummary; feed: LiveFeed }>();
  const failures = new Map<string, string>();
  const approvals = async () => new Set((await o.kv.get<string[]>(APPROVALS).catch(() => undefined)) ?? []);
  const approvalKey = (d: SourceDescriptor, origin: string) => `${d.id} ${origin}`;
  const defaults: Record<string, (d: SourceDescriptor, secret: string) => UserLibrary | null> = {
    m3u: (d, secret) => createM3uLibrary({ sourceId: d.id, playlistUrl: secret, allowPrivateHttp: o.allowPrivateHttp(), http: o.http }),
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
    if (!(await approvals()).has(approvalKey(d, origin))) return 'needs-approval';
    if (!(await o.credentials.get(d.credentialRef).catch(() => null))) return 'credential-missing';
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
        connected.set(r.d.id, { library: r.library, summary: x.summary, feed: { sourceId: r.d.id, name: r.d.name, channels: x.channels, guide: x.guide } });
        failures.delete(r.d.id); pushLive();
        return { ok: true, summary: x.summary };
      } catch (e) { failures.set(r.d.id, reasonOf(e)); return { ok: false, reason: reasonOf(e) }; }
    },
    disconnect(id: string): void { if (connected.delete(id)) { o.catalog.detachUser(id); pushLive(); } failures.delete(id); },
    /** Start-up: every enabled, approved source of this build, one after another (bounded by SOURCE_LIMIT). */
    async connectAll(): Promise<Record<string, string>> {
      const out: Record<string, string> = {};
      for (const d of await o.registry.list()) { const st = await status(d); if (st === 'ready' || st === 'failed') { const r = await this.connect(d.id); out[d.id] = r.ok ? 'connected' : r.reason; } else out[d.id] = st; }
      return out;
    },
    /** Series episodes from the source that owns them, when the owner opens the series. */
    async episodes(id: string, series: WorkKey): Promise<void> {
      const c = connected.get(id); if (!c) return;
      try { o.catalog.addUserEpisodes(id, await c.library.episodes(series)); } catch { /* The series keeps what it had. */ }
    },
    /** Guide time offset for one source, in minutes (applied on the next connect). */
    async setGuideOffset(id: string, minutes: number): Promise<void> { await o.kv.put(`${OFFSETS}/${id}`, Number.isInteger(minutes) ? Math.max(-840, Math.min(840, minutes)) : 0); },
    summary: (id: string) => connected.get(id)?.summary ?? null,
    failure: (id: string) => failures.get(id) ?? null,
  };
}
export type SourceConnector = ReturnType<typeof createSourceConnector>;
