// Bounded retry primitives (DEC-24 N8b finding, 2026-12-09: a loop with no backoff retried ~1,940 times in
// 4 minutes of network loss). Every retry in LORI goes through these: an exponential delay with jitter and a
// cap, a rolling-window budget, and a cancellable wait for the network to come back. Pure and clock-injected.

/** Uniform [0,1) from the platform CSPRNG (project rule: no non-cryptographic randomness in app source). */
const cryptoRandom = (): number => crypto.getRandomValues(new Uint32Array(1))[0]! / 4294967296;

export interface BackoffOptions {
  /** Delay before the first retry. */
  baseMs: number;
  /** Upper bound for any delay. */
  maxMs: number;
  /** Growth per attempt (default 2). */
  factor?: number;
  /** ± fraction of the delay (0..0.5, default 0.2); spreads retries so devices never retry in lockstep. */
  jitter?: number;
  /** [0,1) source; injected in tests. */
  random?: () => number;
}

/** Delay before retry number `attempt` (0 = first retry): base·factor^attempt, capped, with jitter. Never below base/2. */
export function backoffDelayMs(attempt: number, o: BackoffOptions): number {
  const factor = o.factor ?? 2, jitter = Math.min(0.5, Math.max(0, o.jitter ?? 0.2)), random = o.random ?? cryptoRandom;
  const n = Math.max(0, Math.floor(Number.isFinite(attempt) ? attempt : 0));
  const raw = Math.min(o.maxMs, o.baseMs * Math.pow(factor, Math.min(n, 30)));
  const spread = raw * jitter * (random() * 2 - 1);
  return Math.round(Math.max(o.baseMs / 2, Math.min(o.maxMs, raw + spread)));
}

/** At most `max` uses in any `windowMs`; `take()` returns false (and records nothing) once spent. */
export function createWindowBudget(max: number, windowMs: number, now: () => number) {
  let uses: number[] = [];
  const prune = () => { const t = now(); uses = uses.filter(at => t - at < windowMs); };
  return {
    take(): boolean { prune(); if (uses.length >= max) return false; uses.push(now()); return true; },
    remaining(): number { prune(); return Math.max(0, max - uses.length); },
    reset(): void { uses = []; },
  };
}

export interface NetworkSignal {
  isOnline(): boolean;
  /** Subscribes to the next online event; returns an unsubscribe. */
  onOnline(listener: () => void): () => void;
}

/**
 * Resolves 'online' once the network is back (immediately if it already is), 'timeout' after `timeoutMs`,
 * or 'cancelled' when `signal` aborts (Back). One listener, one timer; both removed on settle.
 */
export function waitForOnline(net: NetworkSignal, o: { timeoutMs: number; signal?: AbortSignal; setTimer?: (fn: () => void, ms: number) => unknown; clearTimer?: (h: unknown) => void }): Promise<'online' | 'timeout' | 'cancelled'> {
  if (o.signal?.aborted) return Promise.resolve('cancelled');
  if (net.isOnline()) return Promise.resolve('online');
  const set = o.setTimer ?? ((fn, ms) => setTimeout(fn, ms)), clear = o.clearTimer ?? (h => clearTimeout(h as ReturnType<typeof setTimeout>));
  return new Promise(resolve => {
    let done = false;
    const finish = (r: 'online' | 'timeout' | 'cancelled') => { if (done) return; done = true; off(); clear(timer); o.signal?.removeEventListener('abort', abort); resolve(r); };
    const abort = () => finish('cancelled');
    const off = net.onOnline(() => finish('online'));
    const timer = set(() => finish('timeout'), o.timeoutMs);
    o.signal?.addEventListener('abort', abort);
  });
}

/** The browser/Tizen network signal (navigator.onLine plus the window 'online' event). */
export function browserNetwork(w: { navigator: { onLine: boolean }; addEventListener(t: string, l: () => void): void; removeEventListener(t: string, l: () => void): void }): NetworkSignal {
  return {
    isOnline: () => w.navigator.onLine !== false,
    onOnline(listener) { const l = () => listener(); w.addEventListener('online', l); return () => w.removeEventListener('online', l); },
  };
}
