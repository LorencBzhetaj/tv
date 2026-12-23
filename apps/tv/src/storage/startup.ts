// Opens the persistent store at startup. Three answers, never a guess:
//  - 'persistent': IndexedDB answered a read, so what was saved is known;
//  - 'session': the platform has no IndexedDB at all, so nothing can have been saved (memory only, said on screen);
//  - 'unavailable': IndexedDB exists but did not answer in time or failed. What was saved (kids profiles, PIN,
//    provider revocations) is UNKNOWN: the caller must start restricted and offer a retry.
// Before 2026-12-22 a store slower than 2 s was replaced by an empty one, which opened an adult session.
import { IndexedDbStore, MemoryStore, type KeyValueStore } from './kv';

export type StorageState = 'persistent' | 'session' | 'unavailable';
export const STORAGE_WAIT = Object.freeze({ slowMs: 2000, limitMs: 15000, retryMs: 500 });
export interface StartupStorage { kv: KeyValueStore; state: StorageState; /** Reads work but the test write failed (full or read-only store). */ writable: boolean }

export async function openStorage(o: { factory: IDBFactory | null | undefined; onSlow?: () => void; slowMs?: number; limitMs?: number; retryMs?: number }): Promise<StartupStorage> {
  if (!o.factory) return { kv: new MemoryStore(), state: 'session', writable: true };
  const factory = o.factory, limitMs = o.limitMs ?? STORAGE_WAIT.limitMs, retryMs = o.retryMs ?? STORAGE_WAIT.retryMs;
  let expired = false;
  const timers: Array<ReturnType<typeof setTimeout>> = [];
  const wait = (ms: number) => new Promise<void>(resolve => { timers.push(setTimeout(resolve, ms)); });
  const opened = (async (): Promise<StartupStorage | null> => {
    while (!expired) {
      try {
        const kv = new IndexedDbStore(factory);
        await kv.get('probe');
        const writable = await kv.put('probe', 1).then(async () => (await kv.get('probe')) === 1).catch(() => false);
        return { kv, state: 'persistent', writable };
      } catch { await wait(retryMs); }
    }
    return null;
  })();
  const slow = setTimeout(() => { try { o.onSlow?.(); } catch { /* a status line never stops the start */ } }, o.slowMs ?? STORAGE_WAIT.slowMs);
  const result = await Promise.race([opened, wait(limitMs).then(() => null)]);
  expired = true; clearTimeout(slow); for (const t of timers) clearTimeout(t);
  return result ?? { kv: new MemoryStore(), state: 'unavailable', writable: false };
}

/** Every call fails: given to a component that must treat its saved state as unreadable instead of empty. */
export const unreadableStore: KeyValueStore = Object.freeze({
  kind: 'indexeddb' as const,
  get: () => Promise.reject(new Error('STORAGE_UNAVAILABLE')), put: () => Promise.reject(new Error('STORAGE_UNAVAILABLE')),
  delete: () => Promise.reject(new Error('STORAGE_UNAVAILABLE')), keys: () => Promise.reject(new Error('STORAGE_UNAVAILABLE')),
});
