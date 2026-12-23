// Source Manager registry (M5; Lane B, AC-LANE-1..4, SEC-1..5). The user's own sources: M3U playlist
// URLs and Xtream accounts. Descriptors in IndexedDB hold no secret: an M3U URL (which often carries
// credentials in its query) and Xtream username/password go to the credential store behind a handle;
// the descriptor keeps only a redacted display form. Nothing is fetched or played while the build's
// network gate is closed (DEC-09/DEC-24): sources are saved and shown as "waiting for network".
import type { KeyValueStore } from '../storage/kv';
import { newCredentialHandle, redactUrl, type CredentialStore } from '../storage/credentials';
import { xtreamServer } from '../providers/xtream';
import { userStreamUrl } from '../live/user-m3u';
import type { RandomBytes } from '../util/secure-random';

export type SourceKind = 'm3u' | 'xtream' | 'jellyfin';
export interface SourceDescriptor { id: string; kind: SourceKind; name: string; display: string; credentialRef: string; enabled: boolean; addedAt: string }
export type SourceStatus = 'waiting-network' | 'disabled' | 'credential-missing' | 'ready';
export type AddError = 'NAME' | 'URL_INVALID' | 'HTTPS_REQUIRED' | 'CREDENTIALS_IN_URL' | 'PATH_NOT_ALLOWED' | 'QUERY_NOT_ALLOWED' | 'CREDENTIAL_CHARSET' | 'LIMIT' | 'DUPLICATE' | 'RESTRICTED';
export const SOURCE_LIMIT = 20;
/** True when the source talks plain HTTP (allowed only for private LAN hosts the owner approved): the UI warns. */
export function usesPlainHttp(d: Pick<SourceDescriptor, 'display'>): boolean { try { return new URL(d.display).protocol === 'http:'; } catch { return false; } }
const KEY = 'sources/list';
const SAFE_CRED = /^[A-Za-z0-9._~-]{1,128}$/;

export function createSourceRegistry(o: { kv: KeyValueStore; credentials: CredentialStore; networkAllowed: () => boolean; allowPrivateHttp: () => boolean; now: () => string; randomBytes?: RandomBytes }) {
  const load = async () => (await o.kv.get<SourceDescriptor[]>(KEY)) ?? [];
  const save = (list: SourceDescriptor[]) => o.kv.put(KEY, list);
  const cleanName = (n: string) => n.replace(/[\u0000-\u001f\u007f<>]/g, '').trim().slice(0, 64);
  async function add(kind: SourceKind, name: string, display: string, secret: string): Promise<{ ok: true; source: SourceDescriptor } | { ok: false; error: AddError }> {
    const list = await load();
    if (list.length >= SOURCE_LIMIT) return { ok: false, error: 'LIMIT' };
    // Redacted display strings deliberately collide. Compare M3U references only inside the credential boundary.
    for (const item of list) {
      if (item.kind !== kind) continue;
      if (kind === 'm3u') {
        if (new URL(item.display).origin !== new URL(display).origin) continue;
        if (await o.credentials.get(item.credentialRef) !== secret) continue;
      } else if (item.display !== display) continue;
      return { ok: false, error: 'DUPLICATE' };
    }
    const credentialRef = newCredentialHandle(o.randomBytes);
    await o.credentials.put(credentialRef, secret);
    const source: SourceDescriptor = { id: `src-${credentialRef.slice(5, 17)}`, kind, name, display, credentialRef, enabled: true, addedAt: o.now() };
    await save([...list, source]);
    return { ok: true, source };
  }
  return {
    list: load,
    /** M3U playlist URL: https (or http on an approved private LAN host); no userinfo. Query credentials are allowed but stored only as a secret. */
    async addM3u(rawName: string, rawUrl: string) {
      const name = cleanName(rawName); if (!name) return { ok: false as const, error: 'NAME' as const };
      let u: URL; try { u = new URL(rawUrl.trim()); } catch { return { ok: false as const, error: 'URL_INVALID' as const }; }
      if (u.username || u.password) return { ok: false as const, error: 'CREDENTIALS_IN_URL' as const };
      if (!userStreamUrl(u.href, o.allowPrivateHttp())) return { ok: false as const, error: 'HTTPS_REQUIRED' as const };
      return add('m3u', name, redactUrl(u.href), u.href);
    },
    /** Xtream account: server origin only; username and password go to the credential store. */
    async addXtream(rawName: string, rawServer: string, username: string, password: string) {
      const name = cleanName(rawName); if (!name) return { ok: false as const, error: 'NAME' as const };
      const server = xtreamServer(rawServer.trim(), o.allowPrivateHttp());
      if ('error' in server) return { ok: false as const, error: server.error as AddError };
      if (!SAFE_CRED.test(username) || !SAFE_CRED.test(password)) return { ok: false as const, error: 'CREDENTIAL_CHARSET' as const };
      return add('xtream', name, server.origin, JSON.stringify({ origin: server.origin, username, password }));
    },
    /**
     * Jellyfin (W5): the server origin only. No password is ever typed: the access token arrives later through
     * Quick Connect (setSecret) and sign-out removes it again.
     */
    async addJellyfin(rawName: string, rawServer: string) {
      const name = cleanName(rawName); if (!name) return { ok: false as const, error: 'NAME' as const };
      const server = xtreamServer(rawServer.trim(), o.allowPrivateHttp());
      if ('error' in server) return { ok: false as const, error: server.error as AddError };
      return add('jellyfin', name, server.origin, JSON.stringify({ origin: server.origin }));
    },
    /** Replaces a source's secret (Jellyfin token after sign-in, or without it after sign-out). */
    async setSecret(id: string, secret: string): Promise<boolean> {
      const s = (await load()).find(x => x.id === id); if (!s) return false;
      await o.credentials.put(s.credentialRef, secret); return true;
    },
    async setEnabled(id: string, enabled: boolean): Promise<void> { await save((await load()).map(s => (s.id === id ? { ...s, enabled } : s))); },
    /** Removes the descriptor and its secret. */
    async remove(id: string): Promise<void> {
      const list = await load(), s = list.find(x => x.id === id); if (!s) return;
      await o.credentials.remove(s.credentialRef).catch(() => undefined);
      await save(list.filter(x => x.id !== id));
    },
    async status(s: SourceDescriptor): Promise<SourceStatus> {
      if (!s.enabled) return 'disabled';
      if (!(await o.credentials.get(s.credentialRef))) return 'credential-missing';
      return o.networkAllowed() ? 'ready' : 'waiting-network';
    },
    credentialsPersistent: () => o.credentials.persistent,
  };
}
export type SourceRegistry = ReturnType<typeof createSourceRegistry>;
