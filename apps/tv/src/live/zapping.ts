// Channel Zapping (M4; TV_ENHANCEMENTS_SPEC B, FINAL-ARCHITECTURE "Zapping", AC-LIVE-1/2).
// - Stable order; unplayable/restricted channels are skipped; list ends wrap.
// - Rapid CH± presses coalesce (400 ms): only the final target opens, through release → start, so
//   20 presses open at most one channel and never two at once (no pre-warmed second player).
// - Last-channel toggle. Focusing a channel never plays; only zap()/watch() does.
import type { Scheduler } from '../player/session-controller';

export interface ZapChannel { id: string; name: string }
export interface Zapper {
  /** CH+ (+1) / CH− (−1) from the current or pending target. Returns the pending target id. */
  step(direction: 1 | -1): string | null;
  /** Open a specific channel (Watch), cancelling any pending coalesced step. */
  watch(id: string): Promise<void>;
  /** Back to the previous channel. */
  toggleLast(): Promise<void>;
  current(): string | null;
  pending(): string | null;
  dispose(): void;
}

export function createZapper(o: {
  channels: () => readonly ZapChannel[];
  /** Restricted (PIN/kids), unplayable or revoked channels return false and are skipped. */
  eligible: (id: string) => boolean;
  /** Must release the current session before starting the new one (session controller contract). */
  open: (id: string) => Promise<void>;
  scheduler: Scheduler; coalesceMs?: number; wrap?: boolean;
}): Zapper {
  const coalesceMs = o.coalesceMs ?? 400, wrap = o.wrap ?? true;
  let current: string | null = null, last: string | null = null, target: string | null = null;
  let timer: ReturnType<Scheduler['set']> | null = null, chain: Promise<void> = Promise.resolve(), disposed = false;

  function neighbour(from: string | null, direction: 1 | -1): string | null {
    const list = o.channels(); if (!list.length) return null;
    let i = from === null ? (direction === 1 ? -1 : list.length) : list.findIndex(c => c.id === from);
    if (i < 0 && from !== null) i = direction === 1 ? -1 : list.length;
    for (let n = 0; n < list.length; n++) {
      i += direction;
      if (i >= list.length || i < 0) { if (!wrap) return null; i = (i + list.length) % list.length; }
      const c = list[i]!; if (c.id !== from && o.eligible(c.id)) return c.id;
    }
    return null;
  }
  function openNow(id: string): Promise<void> {
    // Serialised: a new open waits for the previous to finish, so sessions never overlap.
    chain = chain.then(async () => {
      if (disposed || id === current) return;
      if (!o.eligible(id)) return;
      last = current; current = id;
      await o.open(id).catch(() => undefined);
    });
    return chain;
  }
  return {
    step(direction) {
      const next = neighbour(target ?? current, direction); if (!next) return target;
      target = next;
      if (timer !== null) o.scheduler.clear(timer);
      timer = o.scheduler.set(() => { timer = null; const t = target; target = null; if (t) void openNow(t); }, coalesceMs);
      return target;
    },
    watch(id) { if (timer !== null) { o.scheduler.clear(timer); timer = null; } target = null; return openNow(id); },
    toggleLast() { return last ? this.watch(last) : Promise.resolve(); },
    current: () => current, pending: () => target,
    dispose() { disposed = true; if (timer !== null) o.scheduler.clear(timer); timer = null; target = null; },
  };
}
