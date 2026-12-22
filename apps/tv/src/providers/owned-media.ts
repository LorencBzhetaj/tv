// B6 isolated contract. No fetch, key storage, activation or acquisition operations.
import type { Candidate } from './contracts';
import type { WorkKey } from '../identity/work-key';

type Entitlement = 'active' | 'expired' | 'unknown';
export interface DebridAdapter {
  entitlement(ref: string, signal: AbortSignal): Promise<Entitlement>;
  findOwned(ref: string, key: WorkKey, signal: AbortSignal): Promise<readonly string[]>;
  resolveOwned(ref: string, item: string, key: WorkKey, signal: AbortSignal): Promise<readonly Candidate[]>;
}

/** Only the credential broker may attach a token. Private item IDs never establish rights.
 * The broker must enforce the pinned service route, token generation and cancellation. */
export interface PrivateBroker {
  get: AccountPort;
  refreshOnce(ref: string, signal: AbortSignal): Promise<boolean>;
  forget(ref: string): Promise<void>;
  resolve(provider: Account, ref: string, item: string, key: WorkKey, signal: AbortSignal): Promise<readonly Candidate[]>;
}

export function privateLibrary(provider: Account, ref: string, broker: PrivateBroker,
  allowed: (item: string, key: WorkKey) => boolean, eligible: (c: Candidate) => boolean,
  compatible: (c: Candidate) => boolean, now: () => number) {
  let cooldown = 0, refreshed = false, closed = false;
  async function forget() { closed = true; await broker.forget(ref); }
  const request: AccountPort = async (service,path,handle,signal) => {
    if (closed || signal.aborted || service !== provider || handle !== ref || now() < cooldown) throw Error('UNAVAILABLE');
    let response = await broker.get(service,path,ref,signal);
    if (response.status === 401 && provider === 'real-debrid' && !refreshed && !signal.aborted && !closed) {
      refreshed = true;
      const renewed = await broker.refreshOnce(ref,signal).catch(() => false);
      if (renewed && !signal.aborted && !closed) response = await broker.get(service,path,ref,signal);
    }
    if (response.status === 429) cooldown = now() + 60000;
    if (response.status === 401 && !signal.aborted && !closed) await forget();
    return response;
  };
  const tor = provider === 'torbox';
  return ownedMedia(provider,ref,request,{
    async findOwned(_,key,signal) {
      const ids = new Set<string>();
      for (let offset = 0; offset < 100; offset += 50) {
        const path = (tor ? '/v1/api/webdl/mylist' : '/rest/1.0/downloads') + '?limit=50&offset=' + offset;
        const r = await request(provider,path,ref,signal);
        if (r.status === 204) break;
        if (r.status !== 200 || closed || signal.aborted) return [];
        const body = object(r.body);
        const list = tor ? (body.success === true && body.error === null ? body.data : null) : r.body;
        if (!Array.isArray(list) || list.length > (tor ? 51 : 50)) return [];
        for (const entry of list.slice(0,50)) {
          const id = object(entry).id;
          if (tor ? !Number.isSafeInteger(id) || Number(id) <= 0 : typeof id !== 'string') continue;
          const item = String(id);
          if (/^[a-zA-Z0-9_-]{1,128}$/.test(item) && allowed(item,key)) ids.add(item);
        }
        if (list.length < 50) break;
      }
      return [...ids];
    },
    async resolveOwned(_,item,key,signal) {
      if (closed || signal.aborted || !allowed(item,key)) return [];
      // Never follow embedded download links, only an independent authorized media mapping.
      const candidates = await broker.resolve(provider,ref,item,key,signal);
      if (closed || signal.aborted || candidates.length > 8) return [];
      return candidates.filter(c => {
        const url = new URL(c.url);
        return url.protocol === 'https:' && !url.username && !url.password && url.href === c.url &&
          !c.url.includes('#') && eligible(c) && compatible(c);
      });
    }
  },allowed,eligible,now,async()=>{ if (!closed) await forget(); });
}
type Account = 'torbox' | 'real-debrid';
type Response = { status: number; body: unknown };
type AccountPort = (provider: Account, path: string, ref: string, signal: AbortSignal) => Promise<Response>;
const object = (value: unknown): Record<string,unknown> =>
  value && typeof value === 'object' && !Array.isArray(value) ? value as Record<string,unknown> : {};

// A trusted broker owns Bearer credentials and is responsible for origin pinning, byte and time limits.
// Account tier alone never grants media rights.
export function ownedMedia(provider: Account, profileRef: string, port: AccountPort, inventory: Omit<DebridAdapter,'entitlement'>,
  allowed: (item: string, key: WorkKey) => boolean, eligible: (candidate: Candidate) => boolean,
  now: () => number, forget: (ref: string) => Promise<void>): DebridAdapter & { logout(): Promise<void> } {
  const session = new AbortController();
  let blockedUntil = 0, busy = false;
  const current = (ref: string, signal: AbortSignal) => !!profileRef && ref === profileRef && !signal.aborted && !session.signal.aborted;
  async function logout() {
    session.abort();
    await forget(profileRef);
  }
  async function bounded<T>(ref: string, signal: AbortSignal, fallback: T, fn: (s: AbortSignal) => Promise<T>): Promise<T> {
    if (!current(ref,signal) || busy || !Number.isFinite(now()) || now() < blockedUntil) return fallback;
    busy = true;
    const controller = new AbortController(), cancel = () => controller.abort();
    const timer = setTimeout(cancel, 8000);
    signal.addEventListener('abort',cancel);
    session.signal.addEventListener('abort',cancel);
    try {
      const result = await fn(controller.signal);
      return controller.signal.aborted ? fallback : result;
    } catch { return fallback; }
    finally {
      clearTimeout(timer);
      signal.removeEventListener('abort',cancel);
      session.signal.removeEventListener('abort',cancel);
      busy = false;
    }
  }
  async function account(s: AbortSignal): Promise<Entitlement> {
    const tor = provider === 'torbox';
    const r = await port(provider,tor ? '/v1/api/user/me' : '/rest/1.0/user',profileRef,s);
    if (s.aborted) return 'unknown';
    if (r.status === 401) { await logout(); return 'expired'; }
    if (r.status === 429) blockedUntil = now() + 60000;
    if (r.status !== 200) return 'unknown';
    const body = object(r.body);
    if (tor) {
      const data = object(body.data);
      if (body.success !== true || body.error !== null) return 'unknown';
      return data.plan === 1 || data.plan === 2 || data.plan === 3 ? 'active' : 'unknown';
    }
    return body.type === 'premium' && typeof body.premium === 'number' && Number.isSafeInteger(body.premium)
      ? body.premium > 0 ? 'active' : 'expired' : 'unknown';
  }
  async function find(key: WorkKey,s: AbortSignal) {
    if (await account(s) !== 'active' || s.aborted) return [];
    const ids = await inventory.findOwned(profileRef,key,s);
    return ids.length > 100 ? [] : [...new Set(ids.filter(id => /^[a-zA-Z0-9_-]{1,128}$/.test(id) && allowed(id,key)))];
  }
  return {
    logout,
    entitlement: (ref,signal) => bounded(ref,signal,'unknown',account),
    findOwned: (ref,key,signal) => bounded(ref,signal,[],s => find(key,s)),
    resolveOwned: (ref,item,key,signal) => bounded<readonly Candidate[]>(ref,signal,[],async s => {
      if (!(await find(key,s)).includes(item) || s.aborted) return [];
      const list = await inventory.resolveOwned(ref,item,key,s);
      if (list.length > 8 || s.aborted || !allowed(item,key)) return [];
      return list.filter(c => c.providerId === provider && c.workKey === key && c.lane === 'user' &&
        c.credentialRef === ref && c.refresh === 'resolve-again' && eligible(c));
    }),
  };
}
