// node b4-bench.mjs <port> <outDir> [sizes...]   (Package 3B / B4 catalog-size benchmark on the TV)
// Needs a Dev build that carries the 3B packaged catalog and the Dev-only size key (src/content/bench-limit.ts).
// For each size: store `bench/catalogLimit`, relaunch LORI TV Dev (launch.sh), then measure on the TV:
//   boot (navigation start → boot ready), TMDB parse and catalog build, JS heap, Movies render time,
//   focus-step latency over 40 remote presses, Search keystroke-to-results time, and Home → Movies → Details.
// The key is removed at the end, so the TV returns to the full packaged catalog. Reads no personal data;
// the TV address comes from LORI_TV (never written to the output).
// Budgets compared (package 2 values): boot ready ≤ 3.0 s, heap ≤ 25 MB, focus step p95 ≤ 120 ms, Movies render ≤ 1.5 s.
import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';

const [port, outDir, ...rest] = process.argv.slice(2);
if (!port || !outDir) { console.error('usage: node b4-bench.mjs <port> <outDir> [sizes...]'); process.exit(1); }
const sizes = (rest.length ? rest : ['500', '1000', '2000', 'full']).map(s => (s === 'full' ? null : Number(s)));
const BUDGET = Object.freeze({ bootMs: 3000, heapMb: 25, stepP95Ms: 120, moviesMs: 1500 });
const here = path.dirname(new URL(import.meta.url).pathname.replace(/^\/([A-Za-z]:)/, '$1'));
const p2 = fs.readFileSync(path.join(here, 'p2.mjs'), 'utf8');
const prelude = p2.slice(p2.indexOf('const prelude = `') + 17, p2.indexOf('`;\nconst T'));
const cdp = expr => JSON.parse(execFileSync('node', [path.join(here, 'cdp.mjs'), port, expr], { encoding: 'utf8', maxBuffer: 1 << 24 }));
const run = body => cdp(`(async () => { ${prelude} try { ${body} } catch (e) { return { error: String(e && (e.message || e)) }; } })()`);
const idb = op => `await new Promise((res, rej) => { const r = indexedDB.open('lori-tv', 1); r.onerror = () => rej(r.error); r.onsuccess = () => { const tx = r.result.transaction('kv', 'readwrite'); ${op}; tx.oncomplete = () => { r.result.close(); res(true); }; tx.onerror = () => rej(tx.error); }; })`;
const setLimit = n => run(n === null ? `${idb("tx.objectStore('kv').delete('bench/catalogLimit')")}; return { ok: true };` : `${idb(`tx.objectStore('kv').put(${n}, 'bench/catalogLimit')`)}; return { ok: true };`);
const relaunch = () => execFileSync('bash', [path.join(here, 'launch.sh')], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] });

const MEASURE = `
  const nav = performance.timing ? performance.timing.navigationStart : 0;
  await H.waitFor(() => document.getElementById('boot-status')?.dataset.state === 'ready', 30000, 20);
  const bootMs = nav ? Date.now() - nav : null, bench = window.__loriBench || null;
  const r = { bootMs, bench, heapBoot: H.mem() };
  window.__lazyRows = true; const t0 = performance.now(); await H.go('movies'); r.moviesMs = Math.round(performance.now() - t0 - 400);
  r.cards = document.querySelectorAll('[id^="grid-movies-"]').length; r.rails = document.querySelectorAll('[id^="disc-"]').length;
  const first = document.querySelector('[id^="grid-movies-0"]') || document.querySelector('[id^="disc-"]'); if (first) first.focus();
  const steps = [];
  for (const k of ['right','right','right','right','right','down','down','down','left','left','down','down','right','right','right','up','up','down','down','down','down','down','right','right','left','down','down','down','up','up','down','down','down','right','right','right','down','down','down','down']) {
    const s0 = performance.now(), before = H.focus(); await H.key(...{ up: ['ArrowUp', 38], down: ['ArrowDown', 40], left: ['ArrowLeft', 37], right: ['ArrowRight', 39] }[k], 0);
    await new Promise(res => requestAnimationFrame(() => requestAnimationFrame(res))); steps.push([Math.round(performance.now() - s0), before !== H.focus() ? 1 : 0]);
  }
  const ms = steps.map(x => x[0]).sort((a, b) => a - b); r.stepMedianMs = ms[ms.length >> 1]; r.stepP95Ms = ms[Math.floor(ms.length * 0.95)]; r.stepMoved = steps.filter(x => x[1]).length;
  r.scrollTop = document.getElementById('frame-main')?.scrollTop ?? null;
  await H.go('search'); const input = document.getElementById('search-input'); const s0 = performance.now();
  if (input) { input.value = 'the'; input.dispatchEvent(new Event('input', { bubbles: true })); await H.waitFor(() => document.querySelector('#search-results button'), 5000, 10); }
  r.searchMs = Math.round(performance.now() - s0); r.searchResults = document.querySelectorAll('#search-results button').length;
  await H.go('home'); r.heapEnd = H.mem(); return r;`;

fs.mkdirSync(outDir, { recursive: true });
const results = [];
try {
  for (const n of sizes) {
    const label = n === null ? 'full' : String(n);
    const set = setLimit(n); if (set?.error) throw new Error(`set limit ${label}: ${set.error}`);
    relaunch();
    const r = run(MEASURE);
    const row = { size: label, at: new Date().toISOString(), ...r };
    row.withinBudget = !r.error && r.bootMs !== null && r.bootMs <= BUDGET.bootMs && (r.heapEnd ?? 0) <= BUDGET.heapMb && r.stepP95Ms <= BUDGET.stepP95Ms && r.moviesMs <= BUDGET.moviesMs;
    results.push(row); fs.writeFileSync(path.join(outDir, `b4-${label}.json`), JSON.stringify(row, null, 1) + '\n');
    console.log(JSON.stringify({ size: label, works: r.bench?.tmdbWorks, bootMs: r.bootMs, heapEnd: r.heapEnd, moviesMs: r.moviesMs, stepP95Ms: r.stepP95Ms, searchMs: r.searchMs, withinBudget: row.withinBudget }));
  }
} finally {
  try { setLimit(null); relaunch(); } catch (e) { console.error('cleanup failed: remove bench/catalogLimit before use', String(e)); }
}
const best = results.filter(r => r.withinBudget && r.size !== 'full').map(r => Number(r.size)).sort((a, b) => b - a)[0] ?? null;
const summary = { budget: BUDGET, results: results.map(r => ({ size: r.size, works: r.bench?.tmdbWorks ?? null, bootMs: r.bootMs, heapEnd: r.heapEnd, moviesMs: r.moviesMs, stepP95Ms: r.stepP95Ms, searchMs: r.searchMs, withinBudget: r.withinBudget })),
  largestWithinBudget: results.find(r => r.size === 'full')?.withinBudget ? 'full' : best };
fs.writeFileSync(path.join(outDir, 'b4-summary.json'), JSON.stringify(summary, null, 1) + '\n');
console.log(JSON.stringify(summary.largestWithinBudget));
