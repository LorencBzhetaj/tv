// B6 isolated contract. No fetch, key storage, activation or acquisition operations.
import type { Candidate } from './contracts';
import type { WorkKey } from '../identity/work-key';

type Entitlement = 'active' | 'expired' | 'unknown';
export interface DebridAdapter {
  entitlement(ref: string, signal: AbortSignal): Promise<Entitlement>;
  findOwned(ref: string, key: WorkKey, signal: AbortSignal): Promise<readonly string[]>;
  resolveOwned(ref: string, item: string, key: WorkKey, signal: AbortSignal): Promise<readonly Candidate[]>;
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
