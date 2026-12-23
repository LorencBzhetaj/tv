// User add-ons (package 3, W6; DEC-28, AC-ADD-6..10). Stremio-compatible add-ons the owner adds by typing a manifest
// address; LORI shows no directory and makes no recommendation. An add-on is used only when ALL of these hold:
//   - the signed catalog control allows user add-ons (DEC-32 kill switch; off in default Dev builds);
//   - the owner switched add-ons on in Settings (off by default) and this add-on is enabled;
//   - the add-on's server is in this package's approved API origins, and the owner allowed it on the TV.
// Then it is registered in the ProviderEngine and answers Play within the discovery limit (W1). Its streams pass the
// bounded client, the stream filter (no torrents, Usenet, YouTube, proxies or plain public HTTP), this package's
// media origins, the gate and the media check. LORI never sends player or library events to add-ons. The manifest
// address can carry a personal token, so it is kept in the credential store and only its origin is shown.
import type { KeyValueStore } from '../storage/kv';
import type { SubtitleRef } from '../content/v2';
import { rankSubtitles } from '../player/subtitle-priority';
import { newCredentialHandle, type CredentialStore } from '../storage/credentials';
import type { RandomBytes } from '../util/secure-random';
import { addonBase, createAddonClient, type AddonClient, type AddonManifest, type AddonTransport } from './stremio-client';
import { filterStream, stableHash } from './stream-filter';
import type { Candidate, ProviderDescriptor, ProviderEngine } from '../providers/contracts';
import { parseWorkKey, type WorkKey } from '../identity/work-key';

export const USER_ADDON_LIMIT = 10;
export interface UserAddon { id: string; name: string; origin: string; credentialRef: string; enabled: boolean; addedAt: string }
export type AddonStatus = 'off' | 'blocked-by-control' | 'disabled' | 'not-in-build' | 'needs-approval' | 'ready' | 'connected' | 'failed' | 'blocked-by-registry';
export type AddAddonError = 'URL_INVALID' | 'NOT_MANIFEST' | 'HTTPS_REQUIRED' | 'LIMIT' | 'DUPLICATE';
const LIST = 'addons/list', SWITCH = 'addons/enabled', APPROVED = 'addons/approved';

const SUB_LANG = /^[a-z]{2,3}(-[A-Za-z]{2})?$/;
/** Add-on subtitle entries: https, inside approved origins, a language code, SRT/VTT only, at most 8. */
export function addonSubtitles(list: ReadonlyArray<{ url: string; lang: string }>, approved: ReadonlySet<string>): SubtitleRef[] {
  const out: SubtitleRef[] = [];
  for (const x of list) {
    let u: URL; try { u = new URL(x.url); } catch { continue; }
    if (u.protocol !== 'https:' || u.username || u.password || !approved.has(u.origin) || !SUB_LANG.test(x.lang)) continue;
    const p = u.pathname.toLowerCase(), format = p.endsWith('.srt') ? 'srt' as const : p.endsWith('.vtt') ? 'webvtt' as const : null;
    if (format && !out.some(s => s.url === u.href)) out.push({ language: x.lang, format, url: u.href, default: false });
    if (out.length >= 8) break;
  }
  return out;
}

/** Stremio video id for a WorkKey: IMDb ids for movies and episodes (tt…:season:episode). */
export function stremioId(k: WorkKey, imdbOf: (k: WorkKey) => string | null): { type: 'movie' | 'series'; id: string } | null {
  const p = parseWorkKey(k); if (!p) return null;
  if (p.kind === 'movie') { const tt = imdbOf(k); return tt ? { type: 'movie', id: tt } : null; }
  if (p.scheme !== 'tmdb') return null;
  if (p.kind === 'episode') { const [series, season, episode] = p.parts; const tt = imdbOf(`s:tmdb:${series}`); return tt ? { type: 'series', id: `${tt}:${season}:${episode}` } : null; }
  return null;
}

export function createUserAddons(o: {
  kv: KeyValueStore; credentials: CredentialStore; engine: ProviderEngine; transport: AddonTransport;
  /** This package's approved API origins (manifest, catalog, stream requests) and media origins (the files). */
  buildOrigins: ReadonlySet<string>; mediaOrigins: ReadonlySet<string>;
  /** The signed control's switch, read each time (a newer control can turn every add-on off). */
  controlAllows: () => boolean;
  /** Signed provider registry: true when this server's provider is switched off or revoked. Read each time. */
  registryBlocks?: (origin: string) => boolean;
  imdbOf: (k: WorkKey) => string | null; now: () => string; randomBytes?: RandomBytes;
  /** 3B: viewer's subtitle language order, used to order the add-on's subtitle files. */
  subtitlePriority?: () => readonly string[];
}) {
  const list = async () => (await o.kv.get<UserAddon[]>(LIST).catch(() => undefined)) ?? [];
  const approvals = async () => new Set((await o.kv.get<string[]>(APPROVED).catch(() => undefined)) ?? []);
  const registered = new Map<string, AddonManifest>(), failures = new Map<string, string>();
  // The stored switch loads once; a choice made meanwhile is newer and wins.
  let switchedOn = false, touched = false;
  const loaded = o.kv.get<boolean>(SWITCH).then(v => { if (!touched) switchedOn = v === true; }).catch(() => undefined);

  async function status(a: UserAddon): Promise<AddonStatus> {
    await loaded;
    if (!o.controlAllows()) return 'blocked-by-control';
    if (!switchedOn) return 'off';
    if (!a.enabled) return 'disabled';
    if (!o.buildOrigins.has(a.origin)) return 'not-in-build';
    if (o.registryBlocks?.(a.origin)) return 'blocked-by-registry';
    if (!(await approvals()).has(`${a.id} ${a.origin}`)) return 'needs-approval';
    if (registered.has(a.id)) return 'connected';
    return failures.has(a.id) ? 'failed' : 'ready';
  }
  function unregister(id: string): void { if (registered.delete(id)) o.engine.unregister(`addon:${id}`); }

  async function connect(a: UserAddon): Promise<{ ok: true; name: string } | { ok: false; reason: string }> {
    const st = await status(a); if (st !== 'ready' && st !== 'failed' && st !== 'connected') return { ok: false, reason: st.toUpperCase().replace(/-/g, '_') };
    const url = await o.credentials.get(a.credentialRef).catch(() => null); if (!url) return { ok: false, reason: 'CREDENTIAL_MISSING' };
    let client: AddonClient, manifest: AddonManifest;
    try { client = createAddonClient({ manifestUrl: url, transport: o.transport }); manifest = await client.manifest(); } catch (e) { failures.set(a.id, 'MANIFEST'); return { ok: false, reason: e instanceof Error && /^[A-Z_]+$/.test(e.message) ? e.message : 'MANIFEST' }; }
    if (!manifest.resources.some(r => r.name === 'stream')) { failures.set(a.id, 'NO_STREAMS'); return { ok: false, reason: 'NO_STREAMS' }; }
    const types = manifest.types.filter(t => t === 'movie' || t === 'series');
    const descriptor: ProviderDescriptor = { id: `addon:${a.id}`, lane: 'user', kind: 'addon', contentTypes: types.includes('series') ? (types.includes('movie') ? ['movie', 'episode'] : ['episode']) : ['movie'], capabilities: ['resolve'],
      formats: ['mp4', 'hls'], auth: 'none', idTriggers: ['imdb', 'tmdb', 'provider'], /* asked for any title; answers only when LORI knows its IMDb id */ origins: { api: [a.origin], media: [...o.mediaOrigins].sort(), artwork: [], subtitles: [...o.mediaOrigins].sort() } };
    const label = `${manifest.name} (${new URL(a.origin).host})`;
    const resolve = async (k: WorkKey, signal?: AbortSignal): Promise<Candidate[]> => {
      if (!o.controlAllows() || !switchedOn || o.registryBlocks?.(a.origin)) return [];
      const sid = stremioId(k, o.imdbOf); if (!sid || !(await client.supports('stream', sid.type, sid.id))) return [];
      const out: Candidate[] = [];
      for (const s of await client.streams(sid.type, sid.id, signal)) {
        const r = filterStream(s, { addonId: a.id, lane: 'user', workKey: k, kind: 'vod', approvedMediaOrigins: o.mediaOrigins, approvedSubtitleOrigins: o.mediaOrigins, allowPrivateHttp: false });
        if ('accept' in r && r.accept) out.push({ ...r.candidate, name: `${label} · ${r.candidate.name}`.slice(0, 160) });
      }
      // 3B: the add-on's own subtitles resource, only for a title it can play; files outside the approved origins are dropped.
      if (out.length && manifest.resources.some(r => r.name === 'subtitles')) {
        const extra = addonSubtitles(await client.subtitles(sid.type, sid.id, signal).catch(() => []), o.mediaOrigins);
        if (extra.length) for (const c of out) c.subtitles = rankSubtitles([...c.subtitles, ...extra.filter(x => !c.subtitles.some(y => y.url === x.url))].slice(0, 12), o.subtitlePriority?.() ?? []);
      }
      return out;
    };
    unregister(a.id);
    o.engine.register(descriptor, { resolve: (k, ctx) => resolve(k, ctx?.signal) }, descriptor);
    registered.set(a.id, manifest); failures.delete(a.id);
    return { ok: true, name: manifest.name };
  }

  return {
    list, status,
    get switchedOn() { return switchedOn; },
    /** Settings switch, off by default (AC-ADD-6). Off unregisters every add-on at once (AC-ADD-8). */
    async setSwitch(on: boolean): Promise<void> { touched = true; switchedOn = on; await o.kv.put(SWITCH, on); if (!on) for (const id of [...registered.keys()]) unregister(id); },
    /** Typed manifest address only (https, ends in /manifest.json, no query). Stored as a secret; only its origin is shown. */
    async add(rawName: string, rawUrl: string): Promise<{ ok: true; addon: UserAddon } | { ok: false; error: AddAddonError }> {
      let base: string;
      try { base = addonBase(rawUrl.trim(), false); } catch (e) { const m = String((e as Error).message); return { ok: false, error: m === 'ADDON_URL_SCHEME' ? 'HTTPS_REQUIRED' : m === 'ADDON_URL_NOT_MANIFEST' ? 'NOT_MANIFEST' : 'URL_INVALID' }; }
      const items = await list();
      if (items.length >= USER_ADDON_LIMIT) return { ok: false, error: 'LIMIT' };
      const origin = new URL(base).origin, digest = stableHash(base);
      if (items.some(x => x.id === digest)) return { ok: false, error: 'DUPLICATE' };
      const credentialRef = newCredentialHandle(o.randomBytes);
      await o.credentials.put(credentialRef, rawUrl.trim());
      const addon: UserAddon = { id: digest, name: rawName.replace(/[\u0000-\u001f\u007f<>]/g, '').trim().slice(0, 64) || new URL(base).host, origin, credentialRef, enabled: true, addedAt: o.now() };
      await o.kv.put(LIST, [...items, addon]);
      return { ok: true, addon };
    },
    async approve(id: string): Promise<boolean> {
      const a = (await list()).find(x => x.id === id); if (!a || !o.buildOrigins.has(a.origin)) return false;
      const s = await approvals(); s.add(`${a.id} ${a.origin}`); await o.kv.put(APPROVED, [...s]); return true;
    },
    async setEnabled(id: string, enabled: boolean): Promise<void> { if (!enabled) unregister(id); await o.kv.put(LIST, (await list()).map(x => (x.id === id ? { ...x, enabled } : x))); },
    /** Removes the add-on, its stored address and its approval. */
    async remove(id: string): Promise<void> {
      unregister(id); const items = await list(), a = items.find(x => x.id === id); if (!a) return;
      await o.credentials.remove(a.credentialRef).catch(() => undefined);
      const s = await approvals(); for (const k of [...s]) if (k.startsWith(`${id} `)) s.delete(k); await o.kv.put(APPROVED, [...s]);
      await o.kv.put(LIST, items.filter(x => x.id !== id));
    },
    async connect(id: string) { const a = (await list()).find(x => x.id === id); return a ? connect(a) : { ok: false as const, reason: 'UNKNOWN' }; },
    /** Start-up and after a control refresh: connect what may run, unregister what may not (kill switch). */
    async sync(): Promise<void> {
      await loaded;
      for (const a of await list()) { const st = await status(a); if (st === 'ready') await connect(a); else if (st !== 'connected') unregister(a.id); }
    },
    /** Kill switch: the gate's userAddonsAllowed (resolver/gate.ts). */
    allowed: () => o.controlAllows() && switchedOn,
    /** Gate state for a registered add-on: its files only inside this package's media origins. */
    userSource: (providerId: string) => (providerId.startsWith('addon:') && registered.has(providerId.slice(6)) ? { enabled: true, approvedOrigins: o.mediaOrigins, allowPrivateHttp: false } : null),
    failure: (id: string) => failures.get(id) ?? null,
  };
}
export type UserAddons = ReturnType<typeof createUserAddons>;
