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
if (sizes.some(n => n !== null && (!Number.isSafeInteger(n) || n < 50 || n > 5000))) throw Error('invalid benchmark size');
const BUDGET = Object.freeze({ bootMs: 3000, heapMb: 25, stepP95Ms: 120, moviesMs: 1500 });
const here = path.dirname(new URL(import.meta.url).pathname.replace(/^\/([A-Za-z]:)/, '$1'));
const p2 = fs.readFileSync(path.join(here, 'p2.mjs'), 'utf8').replaceAll('\r\n', '\n');
const prelude = p2.slice(p2.indexOf('const prelude = `') + 17, p2.indexOf('`;\nconst T'));
const cdp = expr => JSON.parse(execFileSync('node', [path.join(here, 'cdp.mjs'), port, expr], { encoding: 'utf8', maxBuffer: 1 << 24 }));
const run = body => cdp(`(async () => { ${prelude} try { ${body} } catch (e) { return { error: String(e && (e.message || e)) }; } })()`);
const idb = op => `await new Promise((res, rej) => { const r = indexedDB.open('lori-tv', 1); r.onerror = () => rej(r.error); r.onsuccess = () => { const tx = r.result.transaction('kv', 'readwrite'); ${op}; tx.oncomplete = () => { r.result.close(); res(true); }; tx.onerror = () => rej(tx.error); }; })`;
const setLimit = n => run(n === null ? `${idb("tx.objectStore('kv').delete('bench/catalogLimit')")}; return { ok: true };` : `${idb(`tx.objectStore('kv').put(${n}, 'bench/catalogLimit')`)}; return { ok: true };`);
const relaunch = () => execFileSync('bash', [path.join(here, 'launch.sh')], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] });

const MEASURE = `
  if (!(await H.waitFor(() => document.getElementById('boot-status')?.dataset.state === 'ready', 30000, 20)).ok) throw Error('boot timeout');
  const bench = window.__loriBench || null, bootMs = bench?.readyMs > 0 ? bench.readyMs : null;
  const r = { bootMs, bench, heapBoot: H.mem() };
  const measure = async (click, ready) => {
    const start = performance.now();
    click();
    if (!(await H.waitFor(ready, 10000, 10)).ok) return null;
    await new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)));
    return Math.round(performance.now() - start);
  };
  const browse = name => {
    const before = document.querySelector('#frame-screen [id]');
    return measure(() => document.getElementById('frame-nav-' + name).click(),
      () => !before?.isConnected && document.querySelector('[id^="grid-' + name + '-"],[id^="disc-"]'));
  };
  window.__lazyRows = true;
  r.moviesMs = await browse('movies');
  if (r.moviesMs === null) throw Error('Movies did not render');
  const posters = [...document.querySelectorAll('#frame-screen img')].filter(i => {
    const b = i.getBoundingClientRect();
    return b.width && b.height && b.top < innerHeight && b.bottom > 0 && b.left < innerWidth && b.right > 0;
  });
  r.visibleImages = posters.length;
  const artStart = performance.now();
  if (posters.length) await H.waitFor(() => posters.every(i => i.complete), 5000, 25);
  r.imagesLoaded = posters.filter(i => i.complete && i.naturalWidth > 0).length;
  r.artworkWaitMs = posters.length && r.imagesLoaded === posters.length ? Math.round(performance.now() - artStart) : null;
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
  r.searchResults = document.querySelectorAll('#search-results button').length;
  r.searchMs = input && r.searchResults ? Math.round(performance.now() - s0) : null;
  r.seriesMs = await browse('series');
  const series = document.querySelector('button[id^="grid-series-"],button[id^="disc-"]');
  if (series && r.seriesMs !== null) {
    r.detailsMs = await measure(() => series.click(), () => document.getElementById('details-watchlist'));
    const season = document.querySelector('button[id^="season-"]:not(.selected):not(#season-retry)');
    r.seasonEpisodesMs = season ? await measure(() => season.click(),
      () => !season.isConnected && document.getElementById(season.id)?.classList.contains('selected') &&
        document.querySelector('button[id^="episode-"]')) : null;
  }
  const dbStart = performance.now();
  ${idb("tx.objectStore('kv').get('bench/catalogLimit')").replace("'readwrite'", "'readonly'")};
  r.idbOpenReadMs = Math.round(performance.now() - dbStart);
  await H.go('home'); r.heapEnd = H.mem();
  r.heapGrowthMb = r.heapEnd === null || r.heapBoot === null ? null : r.heapEnd - r.heapBoot;
  return r;`;

const devId = 'LoriDv0001.LORITVDev';
if ((process.env.LORI_APP || devId) !== devId || String(process.env.LORI_INSPECT_PORT || 9301) !== port ||
    !process.env.LORI_TV || !/^\d{1,5}$/.test(port)) throw Error('Expected explicit TV and matching Dev inspector');
function requireDev() {
  const target = run('return { id: window.tizen.application.getCurrentApplication().appInfo.id, ready: window.__loriBench?.readyMs > 0 };');
  if (target?.id !== devId || !target.ready) throw Error('Unverified Dev benchmark target');
}
requireDev();
const available = run('return window.__loriBench.tmdbWorks');
if (!Number.isSafeInteger(available) || available < 1) throw Error('Missing packaged catalog');
fs.mkdirSync(outDir);
const results = [];
const previous = run(`let prior; ${idb("const req = tx.objectStore('kv').get('bench/catalogLimit'); req.onsuccess = () => { prior = req.result }").replace("'readwrite'", "'readonly'")}; return { empty: prior === undefined };`);
if (!previous?.empty) throw Error('Cannot safely reserve bench/catalogLimit');
try {
  for (const n of sizes) {
    const label = n === null ? 'full' : String(n);
    if (n !== null && (n > 2000 || n > available)) {
      results.push({ size: label, withinBudget: false, error: n > 2000 ? 'UNSUPPORTED_PACKAGED_LIMIT' : 'INSUFFICIENT_REAL_TITLES' });
      continue;
    }
    requireDev();
    const set = setLimit(n); if (!set?.ok) throw new Error(`set limit ${label} failed`);
    relaunch();
    requireDev();
    const r = run(MEASURE);
    const row = { size: label, at: new Date().toISOString(), ...r };
    row.moviesTargetMet = Number.isFinite(r.moviesMs) && r.moviesMs <= 700;
    row.withinBudget = !r.error && r.bench?.limit === n && r.bench.tmdbWorks === (n ?? available) &&
      [r.bootMs, r.heapEnd, r.heapGrowthMb, r.moviesMs, r.seriesMs, r.detailsMs, r.seasonEpisodesMs, r.idbOpenReadMs, r.searchMs, r.stepP95Ms].every(Number.isFinite) &&
      r.stepMoved > 0 && r.bootMs <= BUDGET.bootMs && r.heapEnd <= BUDGET.heapMb && r.stepP95Ms <= BUDGET.stepP95Ms && r.moviesMs <= BUDGET.moviesMs;
    results.push(row); fs.writeFileSync(path.join(outDir, `b4-${label}.json`), JSON.stringify(row, null, 1) + '\n');
    console.log(JSON.stringify({ size: label, works: r.bench?.tmdbWorks, bootMs: r.bootMs, heapEnd: r.heapEnd, moviesMs: r.moviesMs, stepP95Ms: r.stepP95Ms, searchMs: r.searchMs, withinBudget: row.withinBudget }));
  }
} finally {
  requireDev();
  if (!setLimit(null)?.ok) throw Error('cleanup failed: remove bench/catalogLimit before use');
  relaunch();
  requireDev();
  if (run('return window.__loriBench.limit === null && window.__loriBench.tmdbWorks') !== available) throw Error('Full catalog restoration unverified');
}
const best = results.filter(r => r.withinBudget && r.size !== 'full').map(r => Number(r.size)).sort((a, b) => b - a)[0] ?? null;
const summary = { budget: BUDGET, results: results.map(r => ({ size: r.size, error: r.error, works: r.bench?.tmdbWorks ?? null, bootMs: r.bootMs, heapEnd: r.heapEnd, heapGrowthMb: r.heapGrowthMb, moviesMs: r.moviesMs, seriesMs: r.seriesMs, detailsMs: r.detailsMs, seasonEpisodesMs: r.seasonEpisodesMs, idbOpenReadMs: r.idbOpenReadMs, stepP95Ms: r.stepP95Ms, searchMs: r.searchMs, withinBudget: r.withinBudget })),
  largestWithinBudget: results.find(r => r.size === 'full')?.withinBudget ? 'full' : best };
fs.writeFileSync(path.join(outDir, 'b4-summary.json'), JSON.stringify(summary, null, 1) + '\n');
console.log(JSON.stringify(summary.largestWithinBudget));
