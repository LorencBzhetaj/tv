// Parental PIN (M7; ADR-006/DEC-12 OPEN, so this is the local mechanism only; T05-02).
// - 4 digits; stored as {salt, iterated SHA-256}, never the PIN itself; per-device salt.
// - Lockout after 5 wrong attempts: 60 s, doubling to at most 30 min; the counter is persisted so a
//   restart does not reset it. Checked at navigation into locked content and at playback.
import type { KeyValueStore } from '../storage/kv';

export const PIN_RULES = Object.freeze({ digits: 4, maxAttempts: 5, lockoutMs: 60000, maxLockoutMs: 30 * 60000, iterations: 2000 });
interface PinRecord { salt: string; hash: string; iterations: number }
interface AttemptRecord { failures: number; lockedUntil: number; lockouts: number }
export type PinCheck = { ok: true } | { ok: false; reason: 'NO_PIN' | 'WRONG' | 'LOCKED' | 'INVALID' | 'RESTRICTED'; retryAfterMs?: number; left?: number };

export function createPinService(o: { kv: KeyValueStore; sha256: (text: string) => string; now: () => number; random: () => string }) {
  const KEY = 'pin:record', ATT = 'pin:attempts';
  const valid = (pin: string) => typeof pin === 'string' && new RegExp(`^\\d{${PIN_RULES.digits}}$`).test(pin);
  const derive = (pin: string, salt: string, n: number) => { let h = o.sha256(`${salt}:${pin}`); for (let i = 1; i < n; i++) h = o.sha256(`${salt}:${h}`); return h; };
  const equal = (a: string, b: string) => { let d = a.length ^ b.length; for (let i = 0; i < Math.max(a.length, b.length); i++) d |= (a.charCodeAt(i) || 0) ^ (b.charCodeAt(i) || 0); return d === 0; };
  async function attempts(): Promise<AttemptRecord> { return (await o.kv.get<AttemptRecord>(ATT)) ?? { failures: 0, lockedUntil: 0, lockouts: 0 }; }
  return {
    async isSet(): Promise<boolean> { return !!(await o.kv.get<PinRecord>(KEY)); },
    /** Setting or changing the PIN requires the current PIN when one exists. */
    async set(pin: string, current?: string): Promise<PinCheck> {
      if (!valid(pin)) return { ok: false, reason: 'INVALID' };
      if (await this.isSet()) { const c = await this.verify(current ?? ''); if (!c.ok) return c; }
      const salt = o.random();
      await o.kv.put(KEY, { salt, hash: derive(pin, salt, PIN_RULES.iterations), iterations: PIN_RULES.iterations } satisfies PinRecord);
      await o.kv.put(ATT, { failures: 0, lockedUntil: 0, lockouts: 0 } satisfies AttemptRecord);
      return { ok: true };
    },
    async verify(pin: string): Promise<PinCheck> {
      const rec = await o.kv.get<PinRecord>(KEY); if (!rec) return { ok: false, reason: 'NO_PIN' };
      const a = await attempts(), now = o.now();
      if (a.lockedUntil > now) return { ok: false, reason: 'LOCKED', retryAfterMs: a.lockedUntil - now };
      if (valid(pin) && equal(derive(pin, rec.salt, rec.iterations), rec.hash)) { await o.kv.put(ATT, { failures: 0, lockedUntil: 0, lockouts: a.lockouts }); return { ok: true }; }
      const failures = a.failures + 1;
      if (failures >= PIN_RULES.maxAttempts) {
        const wait = Math.min(PIN_RULES.lockoutMs * 2 ** a.lockouts, PIN_RULES.maxLockoutMs);
        await o.kv.put(ATT, { failures: 0, lockedUntil: now + wait, lockouts: a.lockouts + 1 });
        return { ok: false, reason: 'LOCKED', retryAfterMs: wait };
      }
      await o.kv.put(ATT, { ...a, failures });
      return { ok: false, reason: 'WRONG', left: PIN_RULES.maxAttempts - failures };
    },
    /** Clearing the PIN requires the current PIN (ADR-006). */
    async clear(current: string): Promise<PinCheck> {
      const c = await this.verify(current); if (!c.ok) return c;
      await o.kv.delete(KEY); await o.kv.put(ATT, { failures: 0, lockedUntil: 0, lockouts: 0 } satisfies AttemptRecord);
      return { ok: true };
    },
  };
}
