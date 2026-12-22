// Credential store for Lane B user sources (DEC-04, DEC-07). Descriptors keep only a handle; the
// secret is read at transport/open time. WidgetData and KeyManager adapters follow the call shapes
// probed by H8/H9; both are UNVERIFIED until S1. Session storage is the safe fallback.
import { secureRandomBytes, secureToken, type RandomBytes } from '../util/secure-random';

export interface CredentialStore {
  readonly kind: 'widgetdata' | 'keymanager' | 'session';
  readonly persistent: boolean;
  put(handle: string, secret: string): Promise<void>;
  get(handle: string): Promise<string | null>;
  remove(handle: string): Promise<void>;
}
const HANDLE = /^cred-[a-z0-9]{8,40}$/;
const checkHandle = (h: string) => { if (!HANDLE.test(h)) throw new Error('INVALID_HANDLE'); };
const checkSecret = (s: string) => { if (typeof s !== 'string' || !s.length || s.length > 20000) throw new Error('INVALID_SECRET'); };

export class SessionCredentialStore implements CredentialStore {
  readonly kind = 'session' as const;
  readonly persistent = false;
  #map = new Map<string, string>();
  async put(handle: string, secret: string): Promise<void> { checkHandle(handle); checkSecret(secret); this.#map.set(handle, secret); }
  async get(handle: string): Promise<string | null> { checkHandle(handle); return this.#map.get(handle) ?? null; }
  async remove(handle: string): Promise<void> { checkHandle(handle); this.#map.delete(handle); }
}

interface WidgetDataApi { write(file: string, value: string): void; read(file: string): string; remove(file: string): void }
export class WidgetDataCredentialStore implements CredentialStore {
  readonly kind = 'widgetdata' as const;
  readonly persistent = true;
  constructor(private readonly api: WidgetDataApi) {}
  async put(handle: string, secret: string): Promise<void> { checkHandle(handle); checkSecret(secret); this.api.write(handle, secret); }
  async get(handle: string): Promise<string | null> { checkHandle(handle); try { const v = this.api.read(handle); return typeof v === 'string' && v.length ? v : null; } catch { return null; } }
  async remove(handle: string): Promise<void> { checkHandle(handle); try { this.api.remove(handle); } catch { /* Absent. */ } }
}

interface KeyManagerApi {
  saveData(name: string, value: string, password: null, ok: () => void, fail: (e: unknown) => void): void;
  getData(alias: { name: string }, password?: null): string;
  removeData(alias: { name: string }): void;
}
export class KeyManagerCredentialStore implements CredentialStore {
  readonly kind = 'keymanager' as const;
  readonly persistent = true;
  constructor(private readonly api: KeyManagerApi) {}
  async put(handle: string, secret: string): Promise<void> {
    checkHandle(handle); checkSecret(secret);
    try { this.api.removeData({ name: handle }); } catch { /* First write. */ }
    await new Promise<void>((resolve, reject) => this.api.saveData(handle, secret, null, resolve, reject));
  }
  async get(handle: string): Promise<string | null> { checkHandle(handle); try { const v = this.api.getData({ name: handle }, null); return typeof v === 'string' && v.length ? v : null; } catch { return null; } }
  async remove(handle: string): Promise<void> { checkHandle(handle); try { this.api.removeData({ name: handle }); } catch { /* Absent. */ } }
}

/** DEC-07 decision rule, applied to recorded S1 evidence. Absent evidence selects session-only. */
export function selectCredentialStore(evidence: { widgetData: boolean; keyManager: boolean },
  scope: { webapis?: { widgetdata?: unknown }; tizen?: { keymanager?: unknown } }): CredentialStore {
  const wd = scope.webapis?.widgetdata as WidgetDataApi | undefined;
  if (evidence.widgetData && wd && typeof wd.write === 'function') return new WidgetDataCredentialStore(wd);
  const km = scope.tizen?.keymanager as KeyManagerApi | undefined;
  if (evidence.keyManager && km && typeof km.saveData === 'function') return new KeyManagerCredentialStore(km);
  return new SessionCredentialStore();
}

/** Opaque handle for a stored secret: 24 secure random characters; throws if Web Crypto is missing. */
export function newCredentialHandle(bytes: RandomBytes = secureRandomBytes): string {
  return `cred-${secureToken(24, 'abcdefghijklmnopqrstuvwxyz0123456789', bytes)}`;
}
/** Redacts credential-bearing URL parts (Xtream path or query) for every log line. */
export function redactUrl(url: string): string {
  try {
    const u = new URL(url);
    if (u.protocol !== 'https:' && u.protocol !== 'http:') return '<invalid-url>';
    u.username = ''; u.password = ''; u.search = ''; u.hash = '';
    // Opaque signed paths and add-on configuration segments can also carry credentials.
    const stream = /^\/(live|movie|series)\/[^/]+\/[^/]+\/(\d+\.(?:m3u8|ts|mp4|mkv))$/i.exec(u.pathname);
    u.pathname = stream ? '/' + stream[1] + '/<redacted>/<redacted>/' + stream[2] : '/<redacted>';
    return u.toString();
  } catch { return '<invalid-url>'; }
}
