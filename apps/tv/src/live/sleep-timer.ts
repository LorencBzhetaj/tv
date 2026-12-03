// Sleep Timer (M4; TV_ENHANCEMENTS_SPEC A, AC-LIVE-5). Off/30/60/90 min, remaining time, cancel and
// extend. On expiry it stops playback through the normal release path (never powers the TV off).
// It is deliberately memory-only: nothing is persisted, so it can never survive an app restart.
// Wall-clock based: pausing does not stop the countdown (the user asked to stop *by* a time).
import type { Scheduler } from '../player/session-controller';

export const SLEEP_OPTIONS_MIN = [30, 60, 90] as const;
export type SleepOption = typeof SLEEP_OPTIONS_MIN[number];

export function createSleepTimer(o: { scheduler: Scheduler; onExpire: () => void | Promise<unknown>; tickMs?: number; onTick?: (remainingMs: number) => void }) {
  let deadline: number | null = null, timer: number | null = null, ticker: number | null = null;
  const clear = () => { if (timer !== null) o.scheduler.clear(timer); if (ticker !== null) o.scheduler.clear(ticker); timer = ticker = null; };
  const tick = () => { if (deadline === null) return; o.onTick?.(Math.max(0, deadline - o.scheduler.now())); ticker = o.scheduler.set(tick, o.tickMs ?? 1000); };
  function arm(): void {
    clear(); if (deadline === null) return;
    timer = o.scheduler.set(() => { clear(); deadline = null; void Promise.resolve().then(o.onExpire).catch(() => undefined); }, Math.max(0, deadline - o.scheduler.now()));
    if (o.onTick) tick();
  }
  return {
    start(minutes: SleepOption): void { if (!SLEEP_OPTIONS_MIN.includes(minutes)) throw new Error('SLEEP_OPTION'); deadline = o.scheduler.now() + minutes * 60000; arm(); },
    extend(minutes: SleepOption): void { if (deadline === null) { this.start(minutes); return; } deadline = Math.min(deadline + minutes * 60000, o.scheduler.now() + 180 * 60000); arm(); },
    cancel(): void { deadline = null; clear(); },
    remainingMs: (): number | null => (deadline === null ? null : Math.max(0, deadline - o.scheduler.now())),
    active: () => deadline !== null,
  };
}
export type SleepTimer = ReturnType<typeof createSleepTimer>;
