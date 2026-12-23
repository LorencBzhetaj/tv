// Profiles + parental PIN as one service for the UI (M7; ADR-006 accepted 2026-12-03: local convenience
// lock, reset by clearing app data). The PIN gates leaving a kids profile for a non-kids one, removing
// a profile, and changing or clearing the PIN. The active profile is held here so every store follows it.
//
// Authorization (2026-12-22): `restricted()` is synchronous and is the one answer every action handler asks. It
// fails closed: true for a kids profile, while a switch is being saved, and whenever the saved profiles could not
// be read. A slow or failing database therefore never opens adult functions, not even for one screen.
import type { KeyValueStore } from '../storage/kv';
import { createProfiles, kidsVisible, RESTRICTED_PROFILE, type Profile } from './profiles';
import { createPinService, type PinCheck } from './pin';

export type GateResult = 'ok' | 'PIN_REQUIRED' | 'UNKNOWN' | 'RESTRICTED' | 'STORAGE' | { pin: Exclude<PinCheck, { ok: true }> };
/** Longest wait for the saved profiles at startup; after it the session is restricted until a retry succeeds. */
export const PROFILE_LOAD_MS = 5000;

export async function createProfileService(o: { kv: KeyValueStore; sha256: (t: string) => string; now: () => number; randomId: () => string; randomSalt: () => string;
  /** False when persistent storage exists but could not be opened: what was saved is unknown, so the session is restricted. */
  trusted?: boolean; loadMs?: number }) {
  const store = createProfiles({ kv: o.kv, now: () => new Date(o.now()).toISOString(), newId: () => `p-${o.randomId()}` });
  const pin = createPinService({ kv: o.kv, sha256: o.sha256, now: o.now, random: o.randomSalt });
  let profile: Profile = RESTRICTED_PROFILE, pinIsSet = true, known = false, switching = 0, revision = 0;
  let queue: Promise<unknown> = Promise.resolve();
  /** Reads profile and PIN state together. Nothing is assumed when either is missing, damaged or late. */
  async function load(): Promise<boolean> {
    if (o.trusted === false) return false;
    let timer: ReturnType<typeof setTimeout> | undefined;
    try {
      const late = new Promise<never>((_, reject) => { timer = setTimeout(() => reject(new Error('PROFILES_TIMEOUT')), o.loadMs ?? PROFILE_LOAD_MS); });
      const [p, isSet] = await Promise.race([Promise.all([store.active(), pin.isSet()]), late]);
      profile = p; pinIsSet = isSet; known = true;
    } catch { profile = RESTRICTED_PROFILE; pinIsSet = true; known = false; }
    finally { clearTimeout(timer); }
    revision++;
    return known;
  }
  await load();
  const restricted = () => !known || switching > 0 || profile.kids;
  /** Profile changes run one after the other, so an older answer never replaces a newer choice. */
  const serial = <T>(run: () => Promise<T>): Promise<T> => { const next = queue.then(run, run); queue = next.catch(() => undefined); return next; };
  /** Runs the PIN check when one is set and a PIN was supplied. */
  const check = async (p: string | undefined): Promise<'ok' | 'PIN_REQUIRED' | { pin: Exclude<PinCheck, { ok: true }> }> => {
    if (!pinIsSet) return 'ok';
    if (p === undefined) return 'PIN_REQUIRED';
    const r = await pin.verify(p); return r.ok ? 'ok' : { pin: r };
  };
  const refused: PinCheck = { ok: false, reason: 'RESTRICTED' };
  return {
    activeId: () => profile.id,
    /** The active profile of this session, held in memory: no database read stands between a question and its answer. */
    current: (): Profile => profile,
    active: async (): Promise<Profile> => profile,
    /** False until the saved profiles were read: the session is restricted and `retry` may repair it. */
    known: () => known,
    restricted,
    /** Changes with every profile change; work started under an older number must not act. */
    revision: () => revision,
    /** Whether this session may open or play a title. */
    allows: (workKey: string, certification: (workKey: string) => string | null) => !restricted() || kidsVisible({ workKey: workKey as never }, certification),
    retry: () => serial(load),
    list: async (): Promise<Profile[]> => (known ? store.list() : []),
    async create(name: string, kids: boolean): Promise<Profile | { error: 'LIMIT' | 'NAME' | 'RESTRICTED' }> {
      return serial(async () => (restricted() ? { error: 'RESTRICTED' as const } : store.create(name, kids)));
    },
    pinSet: () => pinIsSet,
    async switchTo(id: string, p?: string): Promise<GateResult> {
      return serial(async (): Promise<GateResult> => {
        if (!known) return 'STORAGE';
        const from = profile;
        switching++; revision++;
        try {
          const to = (await store.list()).find(x => x.id === id);
          if (!to) return 'UNKNOWN';
          if (from.kids && !to.kids) { const g = await check(p); if (g !== 'ok') return g; }
          const r = await store.switchTo(id, true, pinIsSet);
          if (r === 'ok') profile = to;
          return r;
        } catch { return 'STORAGE'; }
        finally { switching--; revision++; }
      });
    },
    async remove(id: string, p?: string): Promise<GateResult> {
      return serial(async (): Promise<GateResult> => {
        if (restricted() || id === profile.id) return 'RESTRICTED';
        const g = await check(p); if (g !== 'ok') return g;
        return (await store.remove(id)) ? 'ok' : 'UNKNOWN';
      });
    },
    async setPin(next: string, current?: string): Promise<PinCheck> { return serial(async () => { if (restricted()) return refused; const r = await pin.set(next, current); if (r.ok) pinIsSet = true; return r; }); },
    async clearPin(current: string): Promise<PinCheck> { return serial(async () => { if (restricted()) return refused; const r = await pin.clear(current); if (r.ok) pinIsSet = false; return r; }); },
  };
}
export type ProfileService = Awaited<ReturnType<typeof createProfileService>>;
export type { Profile };

/** Thrown by a guarded action when the session is restricted. */
export class RestrictedError extends Error { constructor() { super('RESTRICTED_PROFILE'); } }
/**
 * The same object, with the named actions refused while `restricted()` says so. The check runs inside the action, at
 * the moment it is asked for, whoever asks: a screen, a stale button, the phone remote or a deep link.
 */
export function guardActions<T extends object, K extends keyof T>(target: T, restricted: () => boolean, actions: readonly K[], refuse: (action: K) => unknown = () => Promise.reject(new RestrictedError())): T {
  const guarded = new Set<PropertyKey>(actions as readonly PropertyKey[]);
  return new Proxy(target, { get(o, key) {
    const v = Reflect.get(o, key, o) as unknown;
    if (typeof v !== 'function') return v;
    return (...args: unknown[]) => (guarded.has(key) && restricted() ? refuse(key as K) : (v as (...a: unknown[]) => unknown).apply(o, args));
  } });
}
