// Durable key-value port (Final-Spec-03 M10). Values are plain JSON. The IndexedDB adapter is
// UNVERIFIED on the TV until S1-1..S1-3 pass; the memory store is for tests and session-only use.
export interface KeyValueStore {
  readonly kind: 'memory' | 'indexeddb';
  get<T = unknown>(key: string): Promise<T | undefined>;
  put(key: string, value: unknown): Promise<void>;
  delete(key: string): Promise<void>;
  /** Keys with the prefix, sorted. */
  keys(prefix: string): Promise<string[]>;
}

const clone = <T>(value: T): T => (value === undefined ? value : JSON.parse(JSON.stringify(value)) as T);
const checkKey = (key: string) => { if (typeof key !== 'string' || !key || key.length > 512) throw new Error('INVALID_KEY'); };

export class MemoryStore implements KeyValueStore {
  readonly kind = 'memory' as const;
  #map = new Map<string, unknown>();
  async get<T>(key: string): Promise<T | undefined> { checkKey(key); return clone(this.#map.get(key)) as T | undefined; }
  async put(key: string, value: unknown): Promise<void> { checkKey(key); this.#map.set(key, clone(value)); }
  async delete(key: string): Promise<void> { checkKey(key); this.#map.delete(key); }
  async keys(prefix: string): Promise<string[]> { return [...this.#map.keys()].filter(k => k.startsWith(prefix)).sort(); }
}

/** IndexedDB key-value adapter. Each call is one committed transaction (resolves on `complete`). */
export class IndexedDbStore implements KeyValueStore {
  readonly kind = 'indexeddb' as const;
  #db: Promise<IDBDatabase> | null = null;
  #open: () => Promise<IDBDatabase>;
  constructor(factory: IDBFactory, name = 'lori-tv', store = 'kv') {
    this.#store = store;
    this.#open = () => new Promise((resolve, reject) => {
      const request = factory.open(name, 1);
      request.onupgradeneeded = () => { if (!request.result.objectStoreNames.contains(store)) request.result.createObjectStore(store); };
      // The platform may close an idle connection; the next call opens a new one instead of failing for the whole session.
      request.onsuccess = () => { const db = request.result; db.onclose = () => { this.#db = null; }; resolve(db); };
      request.onerror = () => reject(request.error ?? new Error('IDB_OPEN'));
    });
    this.#db = this.#connect();
    this.#db.catch(() => undefined); // Reported by the first call.
  }
  #store: string;
  #connect(): Promise<IDBDatabase> { const p = this.#open(); p.catch(() => { if (this.#db === p) this.#db = null; }); return p; }
  async #tx<T>(mode: IDBTransactionMode, work: (store: IDBObjectStore) => IDBRequest | null): Promise<T | undefined> {
    const db = await (this.#db ??= this.#connect());
    return new Promise((resolve, reject) => {
      const tx = db.transaction(this.#store, mode);
      const request = work(tx.objectStore(this.#store));
      tx.oncomplete = () => resolve(request ? clone(request.result as T) : undefined);
      tx.onerror = tx.onabort = () => reject(tx.error ?? new Error('IDB_TX'));
    });
  }
  async get<T>(key: string): Promise<T | undefined> { checkKey(key); return this.#tx<T>('readonly', s => s.get(key)); }
  async put(key: string, value: unknown): Promise<void> { checkKey(key); await this.#tx('readwrite', s => s.put(clone(value), key)); }
  async delete(key: string): Promise<void> { checkKey(key); await this.#tx('readwrite', s => s.delete(key)); }
  async keys(prefix: string): Promise<string[]> {
    const all = await this.#tx<IDBValidKey[]>('readonly', s => s.getAllKeys());
    return (all ?? []).map(String).filter(k => k.startsWith(prefix)).sort();
  }
}
