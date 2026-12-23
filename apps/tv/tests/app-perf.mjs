// PC performance check of a built stage with its full catalog, in the real browser of tests/browser.mjs.
//   node tests/app-perf.mjs <stage folder> [cpu slowdown, default 6]
// The slowed-down PC finds regressions between two builds. Single runs vary (key P95 111 to 338 ms for the SAME build):
// alternate the two builds several times and compare the sum of the down keys. It is NOT a Samsung figure and cannot be converted to one.
import path from 'node:path';
import fs from 'node:fs';
import { openBrowser, serveStage, sleep } from './browser.mjs';
const stage = path.resolve(process.argv[2]), rate = Number(process.argv[3] ?? 6), site = await serveStage(stage), b = await openBrowser({ url: site.url });
const ready = `document.getElementById('boot-status')?.dataset.state === 'ready' && !!document.querySelector('button.card')`;
const heap = async () => { await b.send('HeapProfiler.collectGarbage'); return Math.round((await b.send('Runtime.getHeapUsage')).usedSize / 1e5) / 10; };
const frame = `new Promise(r => requestAnimationFrame(() => setTimeout(r, 0)))`;
/** Milliseconds from the action until the next picture is drawn and `done` holds. */
const time = (act, done = 'true') => b.run(`(async () => { const t = performance.now(); ${act}; do { await ${frame}; } while (!(${done}) && performance.now() - t < 15000); return Math.round(performance.now() - t); })()`);
const pct = (l, p) => [...l].sort((x, y) => x - y)[Math.min(l.length - 1, Math.floor(l.length * p))];
try {
  await b.send('Emulation.setCPUThrottlingRate', { rate });
  const starts = []; for (let i = 0; i < 4; i++) { await b.goto(site.url); await sleep(200); await b.until(ready, 30000); starts.push(await b.run('Math.round(window.__loriBench?.readyMs ?? performance.now())')); }
  const out = { stage: path.basename(path.dirname(stage)), slowdown: rate, firstStartMs: starts[0], laterStartsMs: starts.slice(1), titles: await b.run('window.__loriBench?.tmdbWorks'), heapHomeMB: await heap() };
  const dataBefore = b.requests.filter(u => /\/data\/(?!index)/.test(u) && u.endsWith('.json')).length;
  for (const s of ['movies', 'series']) out[`${s}Ms`] = await time(`document.getElementById('frame-nav-${s}').click()`, `document.getElementById('frame-nav-${s}').getAttribute('aria-current') === 'page' && !!document.querySelector('button.card')`);
  await b.run(`document.getElementById('frame-nav-movies').click()`); await sleep(600);
  const keys = [], down = []; let lost = 0; await b.run(`document.querySelector('button.card').focus()`);
  for (let i = 0; i < 60; i++) { const k = i % 6 === 5 ? 'ArrowDown' : i % 12 < 6 ? 'ArrowRight' : 'ArrowLeft';
    const r = await b.run(`(async () => { const t = performance.now(); (document.activeElement ?? document.body).dispatchEvent(new KeyboardEvent('keydown', { key: '${k}', code: '${k}', bubbles: true, cancelable: true })); await ${frame}; return [performance.now() - t, !!document.activeElement && document.activeElement !== document.body]; })()`); keys.push(r[0]); if (k === 'ArrowDown') down.push(Math.round(r[0])); if (!r[1]) lost++; }
  out.keyMedianMs = Math.round(pct(keys, .5)); out.keyP95Ms = Math.round(pct(keys, .95)); out.keyMaxMs = Math.round(Math.max(...keys)); out.downKeysMs = down; out.focusLost = lost; out.moviesNodes = await b.run(`document.getElementsByTagName('*').length`);
  out.detailFilesReadBeforeOpening = dataBefore;
  await b.run(`document.getElementById('frame-nav-search').click()`); await sleep(400); const type = [];
  for (const c of 'star') type.push(await time(`[...document.querySelectorAll('#search-osk button')].find(k => k.textContent === '${c}').click()`)); out.searchKeyMs = type; await b.until(`document.querySelectorAll('#frame-content [id^="grid-"], #frame-content button.card').length > 0`, 5000).catch(() => undefined); out.searchHits = await b.run(`document.querySelectorAll('#frame-content [id^="grid-"], #frame-content button.card').length`);
  // The longest series of the package: details and one season are read only when opened.
  await b.run(`document.getElementById('frame-nav-series').click()`); await sleep(500); const card = `document.querySelector('button.card')`;
  out.detailsMs = await time(`${card}.click()`, `!!document.querySelector('.details-title')`); await sleep(500); out.seasonButtons = await b.run(`document.querySelectorAll('[id^="season-"]').length`); out.heapAfterMB = await heap(); out.errors = b.problems;
  console.log(JSON.stringify(out));
} finally { await b.close(); site.close(); fs.rmSync(b.profile, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 }); }
