// Profiles and kids filtering (M7; T05-01/02, AC-AUTO-5; ADR-006/DEC-12 OPEN). Every store is already
// keyed by profileId, so isolation comes from passing the active profile id. Kids profiles fail
// closed: a title is visible only with an explicit kids-safe certification; unknown means hidden.
import type { KeyValueStore } from '../storage/kv';
import type { CatalogEntry } from '../catalog/unified';

export interface Profile { id: string; name: string; kids: boolean; createdAt: string }
export const DEFAULT_PROFILE: Profile = Object.freeze({ id: 'default', name: 'LORI', kids: false, createdAt: '1970-01-01T00:00:00.000Z' });
/**
 * The session profile while the saved profiles cannot be read, or when they name an active profile that is not in the
 * list. It has a kids profile's limits: unknown never means adult.
 */
export const RESTRICTED_PROFILE: Profile = Object.freeze({ id: 'restricted', name: '', kids: true, createdAt: '1970-01-01T00:00:00.000Z' });
export const PROFILE_LIMITS = Object.freeze({ max: 6, name: 24 });
/** Certifications treated as suitable for children (US MPAA/TV, UK BBFC, PEGI-style numeric ≤ 7). */
export const KIDS_CERTIFICATIONS: ReadonlySet<string> = new Set(['G', 'TV-Y', 'TV-Y7', 'TV-G', 'U', 'PG-0', '0', '6', '7', 'ALL']);

export function kidsVisible(entry: Pick<CatalogEntry, 'workKey'>, certification: (workKey: string) => string | null): boolean {
  const c = certification(entry.workKey);
  return !!c && KIDS_CERTIFICATIONS.has(c.trim().toUpperCase());
}

export function createProfiles(o: { kv: KeyValueStore; now: () => string; newId: () => string }) {
  const KEY = 'profiles:list', ACTIVE = 'profiles:active';
  const clean = (name: string) => String(name ?? '').replace(/[\u0000-\u001f\u007f<>]/g, '').trim().slice(0, PROFILE_LIMITS.name);
  /** Nothing saved yet means the first run (one adult profile). A damaged list throws; a record without a clear `kids: false` counts as kids. */
  async function list(): Promise<Profile[]> {
    const l = await o.kv.get<Profile[]>(KEY);
    if (l === undefined) return [DEFAULT_PROFILE];
    if (!Array.isArray(l) || !l.length || !l.every(p => p && typeof p.id === 'string' && p.id && typeof p.name === 'string')) throw new Error('PROFILES_INVALID');
    return l.map(p => ({ ...p, kids: p.kids !== false }));
  }
  return {
    list,
    async create(name: string, kids: boolean): Promise<Profile | { error: 'LIMIT' | 'NAME' }> {
      const l = await list(), n = clean(name);
      if (!n) return { error: 'NAME' };
      if (l.length >= PROFILE_LIMITS.max) return { error: 'LIMIT' };
      const p: Profile = { id: o.newId(), name: n, kids: !!kids, createdAt: o.now() };
      await o.kv.put(KEY, [...l, p]); return p;
    },
    /** Removing a profile needs the caller to have passed the PIN gate; the default profile stays. */
    async remove(id: string): Promise<boolean> {
      if (id === DEFAULT_PROFILE.id) return false;
      const l = await list(); if (!l.some(p => p.id === id)) return false;
      await o.kv.put(KEY, l.filter(p => p.id !== id));
      if ((await o.kv.get<string>(ACTIVE)) === id) await o.kv.put(ACTIVE, DEFAULT_PROFILE.id);
      return true;
    },
    async active(): Promise<Profile> { const id = await o.kv.get<string>(ACTIVE), l = await list(); return id === undefined ? l[0]! : l.find(p => p.id === id) ?? RESTRICTED_PROFILE; },
    /**
     * Switching profiles. Leaving a kids profile for a non-kids one requires the PIN when one is set
     * (profile escape, T05-02); `pinOk` is the result of the PIN gate the UI ran.
     */
    async switchTo(id: string, pinOk: boolean, pinSet: boolean): Promise<'ok' | 'PIN_REQUIRED' | 'UNKNOWN'> {
      const l = await list(), to = l.find(p => p.id === id); if (!to) return 'UNKNOWN';
      const from = await this.active();
      if (from.kids && !to.kids && pinSet && !pinOk) return 'PIN_REQUIRED';
      await o.kv.put(ACTIVE, id); return 'ok';
    },
  };
}
