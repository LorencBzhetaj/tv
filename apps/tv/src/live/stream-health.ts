// Stream Health (M4; TV_ENHANCEMENTS_SPEC C). Derives a user-facing status from the session
// controller's events only (no probing, no scraping). Recovery itself is the controller's bounded
// ladder (§8.3); this tracks it for display and keeps a small, redacted local history: failure
// classes and counts only, never URLs or credentials.
import type { SessionEvent, FailureClass } from '../player/session-controller';

export type HealthStatus = 'idle' | 'connecting' | 'buffering' | 'playing' | 'recovering' | 'failed';
export interface HealthSnapshot { status: HealthStatus; attempt: number; lastFailure: FailureClass | null; failures: number; recoveries: number }

export function createStreamHealth(onChange?: (s: HealthSnapshot) => void) {
  let s: HealthSnapshot = { status: 'idle', attempt: 0, lastFailure: null, failures: 0, recoveries: 0 };
  let gen = -1;
  const set = (patch: Partial<HealthSnapshot>) => { s = { ...s, ...patch }; onChange?.(s); };
  return {
    /** Feed every controller event. Events from an older generation are ignored. */
    observe(e: SessionEvent): void {
      if ('generation' in e && e.generation < gen) return;
      if ('generation' in e) gen = e.generation;
      if (e.type === 'state') {
        if (e.state === 'opening' || e.state === 'preparing' || e.state === 'starting') set({ status: s.status === 'recovering' ? 'recovering' : 'connecting' });
        else if (e.state === 'playing') set({ status: 'playing' });
        else if (e.state === 'idle' || e.state === 'ended') set({ status: s.status === 'failed' ? 'failed' : 'idle' });
      }
      if (e.type === 'recovering') set({ status: 'recovering', attempt: e.attempt, lastFailure: e.reason });
      if (e.type === 'recovered') set({ status: 'playing', recoveries: s.recoveries + 1, attempt: 0 });
      if (e.type === 'failed') set({ status: 'failed', lastFailure: e.failure, failures: s.failures + 1 });
    },
    buffering(on: boolean): void { if (s.status === 'playing' || s.status === 'buffering') set({ status: on ? 'buffering' : 'playing' }); },
    reset(): void { gen = -1; s = { status: 'idle', attempt: 0, lastFailure: null, failures: 0, recoveries: 0 }; onChange?.(s); },
    snapshot: (): HealthSnapshot => ({ ...s }),
  };
}
