// Profiles + parental PIN as one service for the UI (M7; ADR-006 accepted 2026-12-03: local convenience
// lock, reset by clearing app data). The PIN gates leaving a kids profile for a non-kids one, removing
// a profile, and changing or clearing the PIN. The active profile id is held here so every store
// follows it.
import type { KeyValueStore } from '../storage/kv';
import { createProfiles, type Profile } from './profiles';
import { createPinService, type PinCheck } from './pin';

export type GateResult = 'ok' | 'PIN_REQUIRED' | 'UNKNOWN' | { pin: Exclude<PinCheck, { ok: true }> };

export async function createProfileService(o: { kv: KeyValueStore; sha256: (t: string) => string; now: () => number; randomId: () => string; randomSalt: () => string }) {
  const store = createProfiles({ kv: o.kv, now: () => new Date(o.now()).toISOString(), newId: () => `p-${o.randomId()}` });
  const pin = createPinService({ kv: o.kv, sha256: o.sha256, now: o.now, random: o.randomSalt });
  let activeId = (await store.active()).id, pinIsSet = await pin.isSet();
  /** Runs the PIN check when one is set and a PIN was supplied. */
  const check = async (p: string | undefined): Promise<'ok' | 'PIN_REQUIRED' | { pin: Exclude<PinCheck, { ok: true }> }> => {
    if (!pinIsSet) return 'ok';
    if (p === undefined) return 'PIN_REQUIRED';
    const r = await pin.verify(p); return r.ok ? 'ok' : { pin: r };
  };
  return {
    activeId: () => activeId,
    list: store.list,
    active: store.active,
    create: store.create,
    pinSet: () => pinIsSet,
    async switchTo(id: string, p?: string): Promise<GateResult> {
      const all = await store.list(), to = all.find(x => x.id === id), from = await store.active();
      if (!to) return 'UNKNOWN';
      if (from.kids && !to.kids) { const g = await check(p); if (g !== 'ok') return g; }
      const r = await store.switchTo(id, true, pinIsSet);
      if (r === 'ok') activeId = id;
      return r;
    },
    async remove(id: string, p?: string): Promise<GateResult> {
      const g = await check(p); if (g !== 'ok') return g;
      return (await store.remove(id)) ? 'ok' : 'UNKNOWN';
    },
    async setPin(next: string, current?: string): Promise<PinCheck> { const r = await pin.set(next, current); if (r.ok) pinIsSet = true; return r; },
    async clearPin(current: string): Promise<PinCheck> { const r = await pin.clear(current); if (r.ok) pinIsSet = false; return r; },
  };
}
export type ProfileService = Awaited<ReturnType<typeof createProfileService>>;
export type { Profile };
