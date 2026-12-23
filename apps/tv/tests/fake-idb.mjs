// IndexedDB double for startup and interruption tests: data survives a "restart" (a new boot on the same object),
// and each fault is explicit. The real browser IndexedDB is exercised by integration-app.test.mjs.
export function fakeIdb(seed = {}) {
  const data = new Map(Object.entries(seed).map(([k, v]) => [k, structuredClone(v)]));
  const idb = {
    data, delayMs: 0, openFails: false, hang: false,
    /** (mode, op, key) => 'fail' | 'cut' | undefined. 'cut': the power went; this and every later write is lost and never answers. */
    fault: () => undefined, dead: false, writes: [],
    restart() { idb.dead = false; idb.fault = () => undefined; idb.hang = false; idb.openFails = false; idb.delayMs = 0; idb.writes = []; return idb; },
    open() {
      const request = {};
      const answer = () => {
        if (idb.hang) return;
        if (idb.openFails) { request.error = new Error('open failed'); request.onerror?.(); return; }
        request.result = {
          objectStoreNames: { contains: () => true }, createObjectStore() {},
          transaction(_store, mode) {
            const tx = { error: null, objectStore: () => ({ get: k => op('get', k, () => structuredClone(data.get(k))), getAllKeys: () => op('keys', '', () => [...data.keys()]),
              put: (v, k) => op('put', k, () => { data.set(k, structuredClone(v)); return k; }), delete: k => op('delete', k, () => { data.delete(k); }) }) };
            const op = (name, key, run) => {
              const req = {};
              setTimeout(() => {
                if (idb.dead || idb.hang) return;
                const f = idb.fault(mode, name, key);
                if (f === 'cut') { idb.dead = true; return; }
                if (f === 'fail') { tx.error = new Error('tx failed'); tx.onabort?.(); return; }
                if (mode === 'readwrite') idb.writes.push(`${name} ${key}`);
                req.result = run(); tx.oncomplete?.();
              }, idb.delayMs);
              return req;
            };
            return tx;
          },
        };
        request.onsuccess?.();
      };
      setTimeout(answer, idb.delayMs);
      return request;
    },
  };
  return idb;
}
