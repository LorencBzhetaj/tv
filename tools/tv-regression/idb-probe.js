// In-page probe (M1): N read-only `get` transactions on a fresh connection to the app's database.
// Returns mean latency (ms) of the first and last 200 transactions. window.__idbN sets N (default 3000).
(async () => {
  const db = await new Promise((res, rej) => { const r = indexedDB.open(window.__idbDb || 'lori-tv'); r.onsuccess = () => res(r.result); r.onerror = () => rej(r.error); });
  const store = [...db.objectStoreNames][0]; const N = window.__idbN || 3000, lat = [];
  for (let i = 0; i < N; i++) {
    const t0 = performance.now();
    await new Promise((res, rej) => { const tx = db.transaction(store, 'readonly'); tx.objectStore(store).get('probe'); tx.oncomplete = res; tx.onerror = rej; });
    lat.push(performance.now() - t0);
  }
  db.close();
  const mean = a => Math.round(a.reduce((x, y) => x + y, 0) / a.length * 100) / 100;
  return JSON.stringify({ N, store, first200: mean(lat.slice(0, 200)), last200: mean(lat.slice(-200)) });
})()
