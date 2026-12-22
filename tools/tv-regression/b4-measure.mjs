// node b4-measure.mjs <port> <outDir> <label> [--cold] [--works N] [--runs N]   (Package 3B / B4, adapted to the B5 file catalog)
// Measures LORI TV Dev on the TV over one persistent inspector connection.
//   --cold      kill and relaunch the app (launch.sh path); without it the page is reloaded in the same process (warm)
//   --works N   total titles: the packaged REAL titles, plus SYNTHETIC copies up to N. Synthetic titles exist only in
//               this page's memory: the tool wraps JSON.parse before the app starts. Nothing is stored or packaged.
//               Each one is titled "[SYNTHETIC n] ...", has no IMDb id and is in no row. N below the real count trims.
// Time spent building synthetic text is measured and subtracted (adjusted* fields). LORI_TV is never written out.
import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url)), argv = process.argv.slice(2);
const [port, outDir, label] = argv, opt = k => { const i = argv.indexOf(k); return i > 0 ? Number(argv[i + 1]) : null; };
if (!port || !outDir || !label) { console.error('usage: b4-measure.mjs <port> <outDir> <label> [--cold] [--works N] [--runs N]'); process.exit(64); }
const cold = argv.includes('--cold'), works = opt('--works'), runs = opt('--runs') ?? 1;
const dev = 'LoriDv0001.LORITVDev';
if (!/^\d{1,5}$/.test(port) || port !== (process.env.LORI_INSPECT_PORT || '9301') ||
    (process.env.LORI_APP || dev) !== dev || !process.env.LORI_TV || !/^[\w-]+$/.test(label) ||
    !Number.isInteger(runs) || runs < 1 || runs > 10 ||
    (argv.includes('--works') && (!Number.isInteger(works) || works < 50 || works > 2000))) throw Error('Invalid Dev benchmark parameters');
if (cold && works) { console.error('a cold start runs the packaged catalog only'); process.exit(64); }
const sleep = ms => new Promise(r => setTimeout(r, ms));

async function attach() {
  const targets = await (await fetch(`http://127.0.0.1:${port}/json`, { signal: AbortSignal.timeout(5000) })).json();
  const pages = targets.filter(t => t.type === 'page');
  if (pages.length !== 1) throw Error('Ambiguous inspector');
  const endpoint = new URL(pages[0].webSocketDebuggerUrl);
  if (endpoint.protocol !== 'ws:' || !['localhost', '127.0.0.1'].includes(endpoint.hostname) || endpoint.port !== port) throw Error('Unexpected inspector');
  const ws = new WebSocket(endpoint);
  await new Promise((r, j) => { ws.onopen = r; ws.onerror = () => j(new Error('ws')); });
  let id = 0; const pending = new Map();
  ws.onmessage = m => { const d = JSON.parse(m.data); pending.get(d.id)?.(d); pending.delete(d.id); };
  ws.onclose = () => { for (const p of pending.values()) p({ error: { message: 'closed' } }); pending.clear(); };
  const call = (method, params = {}, ms = 240000) => new Promise((res, rej) => { const n = ++id, g = setTimeout(() => rej(new Error(`${method} timeout`)), ms);
    pending.set(n, d => { clearTimeout(g); d.error ? rej(new Error(`${method}: ${d.error.message}`)) : res(d.result); }); ws.send(JSON.stringify({ id: n, method, params })); });
  const ev = async (expression, ms) => { const r = await call('Runtime.evaluate', { expression, awaitPromise: true, returnByValue: true }, ms); if (r.exceptionDetails) throw new Error(r.exceptionDetails.exception?.description ?? r.exceptionDetails.text); return r.result.value; };
  if (await ev('window.tizen?.application.getCurrentApplication().appInfo.id') !== dev) {
    ws.close(); throw Error('Unexpected application');
  }
  return { call, ev, close: () => ws.close() };
}

// Runs before the app's script. Records when boot becomes ready; optionally resizes the packaged catalog index.
const hook = `(() => {
  const B = window.__b4 = { readyMs: null, synth: null };
  const look = () => { const n = document.getElementById('boot-status'); if (n && n.dataset.state === 'ready') { B.readyMs = performance.now(); return; } requestAnimationFrame(look); }; requestAnimationFrame(look);
  const want = ${JSON.stringify(works)}; if (!want) return;
  const parse = JSON.parse;
  JSON.parse = function (s, r) {
    if (typeof s !== 'string' || s.length < 100000 || !s.startsWith('{"schema":2,"source":"tmdb"')) return parse.call(JSON, s, r);
    JSON.parse = parse; const t0 = performance.now(); let d = parse(s); const real = d.works.length;
    const n = want || real, base = d.works; d.works = base.slice(0, n);
    for (let i = 0; d.works.length < n; i++) { const w = base[i % base.length], id = 900000000 + i, k = w.workKey[0] + ':tmdb:' + id; d.works.push({ ...w, workKey: k, imdb: null, collection: null, title: '[SYNTHETIC ' + (i + 1) + '] ' + w.title }); }
    const text = JSON.stringify(d); d = null; const t1 = performance.now(), out = parse(text), t2 = performance.now();
    B.synth = { real: Math.min(real, n), synthetic: Math.max(0, n - real), chars: text.length, nativeParseMs: Math.round(t2 - t1), overheadMs: Math.round(t1 - t0) };
    return out;
  };
})()`;

const MEASURE = `(async () => {
  const raf2 = () => new Promise(r => requestAnimationFrame(() => requestAnimationFrame(r)));
  const until = async (f, ms = 60000) => { const t = performance.now(); while (performance.now() - t < ms) { if (f()) return true; await new Promise(r => requestAnimationFrame(r)); } return false; };
  const $ = id => document.getElementById(id), q = s => document.querySelector('#frame-screen ' + s);
  const inView = () => [...document.querySelectorAll('#frame-screen img')].filter(i => { const b = i.getBoundingClientRect(); return b.bottom > 0 && b.top < innerHeight && b.right > 0 && b.left < innerWidth; });
  const open = async (name, act, sel) => { const t = performance.now(); act(); const ok = await until(() => q(sel)); await raf2(); const ms = Math.round(performance.now() - t); const im = await until(() => inView().every(i => i.complete), 20000);
    return { ms, ok, imagesMs: im ? Math.round(performance.now() - t) : null, nodes: document.querySelectorAll('#frame-screen *').length, cards: document.querySelectorAll('#frame-screen .card').length, imgs: document.querySelectorAll('#frame-screen img').length, inView: inView().length, broken: inView().filter(i => !i.naturalWidth).length }; };
  const nav = (s, sel) => open(s, () => $('frame-nav-' + s).click(), sel);
  const key = (k, c) => { const t = document.activeElement || document.body; for (const type of ['keydown', 'keyup']) { const e = new KeyboardEvent(type, { key: k, bubbles: true, cancelable: true }); Object.defineProperty(e, 'keyCode', { get: () => c }); t.dispatchEvent(e); } };
  const D = { r: ['ArrowRight', 39], d: ['ArrowDown', 40], l: ['ArrowLeft', 37], u: ['ArrowUp', 38] };
  const steps = async plan => { const a = []; let moved = 0, late = 0; for (const k of plan) { const b = document.activeElement, t = performance.now(); key(...D[k]); await raf2(); a.push(performance.now() - t); if (document.activeElement !== b) moved++; if (inView().some(i => !i.complete)) late++; }
    a.sort((x, y) => x - y); return { n: a.length, median: Math.round(a[a.length >> 1]), p95: Math.round(a[Math.floor(a.length * .95)]), max: Math.round(a.at(-1)), moved, lateImages: late }; };
  const R = {}; const med = async f => { const x = []; for (let i = 0; i < 3; i++) { x.push(await f()); } x.sort((a, b) => a.ms - b.ms); return { ...x[1], all: x.map(y => y.ms) }; };
  R.movies = await med(async () => { await nav('home', '[id^="rail-"]'); return nav('movies', '[id^="disc-"], [id^="grid-movies-"]'); });
  const first = q('[id^="disc-"]') || q('[id^="grid-movies-"]'); first.focus(); R.stepsMovies = await steps([...'rrrrrddddllddrrruudddddrrldddddddddddddddd']);
  R.series = await med(async () => { await nav('home', '[id^="rail-"]'); return nav('series', '[id^="disc-"], [id^="grid-series-"]'); });
  (q('[id^="disc-"]') || q('[id^="grid-series-"]')).focus(); R.stepsSeries = await steps([...'rrrrrddddllddrrruudddddrrldddddddddddddddd']);
  R.home = await med(async () => { await nav('settings', 'button, select'); return nav('home', '[id^="rail-"]'); });
  const detail = async (sc, pre, title) => { await nav(sc, '.card'); window.__loriBench.buildAll(); await raf2(); const c = [...document.querySelectorAll('[id^="' + pre + '"]')].find(n => n.querySelector('.card-title') && n.querySelector('.card-title').textContent === title); return c ? open('details', () => c.click(), '#details-primary, #details-watchlist') : { ms: -1, missing: title }; };
  R.detailsFilm = await med(() => detail('movies', 'grid-movies-', 'Elephants Dream'));
  R.detailsSeries = await med(() => detail('series', 'grid-series-', 'One Piece'));
  await nav('search', '#search-input'); const inp = $('search-input'); R.search = {};
  if (inp) for (const w of ['the', 'avengers', 'one piece']) { const t = performance.now(); inp.value = w; inp.dispatchEvent(new Event('input', { bubbles: true })); const want = () => [...document.querySelectorAll('#frame-screen .card')].length > 0; await new Promise(r => setTimeout(r, 0)); const ok = await until(want, 8000); await raf2(); R.search[w] = { ms: Math.round(performance.now() - t), ok, cards: document.querySelectorAll('#frame-screen .card').length }; inp.value = ''; inp.dispatchEvent(new Event('input', { bubbles: true })); await new Promise(r => setTimeout(r, 700)); }
  await nav('home', '[id^="rail-"]'); return R; })()`;

const BOOT = `(() => { const n = performance.getEntriesByType('navigation')[0] || {}, b = window.__loriBench || null, a = performance.getEntriesByName(new URL('app.js', location.href).href)[0], p = performance.getEntriesByType('paint').map(x => [x.name, Math.round(x.startTime)]);
  return { state: document.getElementById('boot-status')?.dataset.state, readyMs: window.__b4 && window.__b4.readyMs !== null ? Math.round(window.__b4.readyMs) : null, synth: window.__b4?.synth ?? null, bench: b, appJsMs: a ? Math.round(a.responseEnd) : null, appJsBytes: a ? a.decodedBodySize : null, paint: p }; })()`;
const READY = `(async () => { const at0 = performance.now(), already = document.getElementById('boot-status')?.dataset.state === 'ready'; while (document.getElementById('boot-status')?.dataset.state !== 'ready') { if (performance.now() - at0 > 120000) throw new Error('boot not ready'); await new Promise(r => setTimeout(r, 10)); } return { attachedMs: Math.round(at0), readyMs: Math.round(performance.now()), upperBound: already }; })()`;

async function connectWithin(ms) { const t = Date.now(); for (;;) { try { return await attach(); } catch (e) { if (Date.now() - t > ms) throw e; await sleep(60); } } }
fs.mkdirSync(outDir, { recursive: true });
if (fs.existsSync(path.join(outDir, label + '.json'))) throw Error('Preserve prior evidence');
if (cold) (await attach()).close();
const out = { label, mode: cold ? 'cold' : 'warm-reload', works, at: new Date().toISOString(), runs: [] };
for (let i = 0; i < runs; i++) {
  let c, boot;
  if (cold) {
    const TV = process.env.LORI_TV, SDB = process.env.LORI_SDB, sdb = (...a) => { try { return execFileSync(SDB, ['-s', TV, ...a], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'], timeout: 60000 }); } catch (e) { return String(e.stdout ?? ''); } };
    sdb('shell', '0', 'kill', 'LoriDv0001'); await sleep(4000);
    const p = /port: (\d+)/.exec(sdb('shell', '0', 'debug', 'LoriDv0001.LORITVDev'))?.[1]; if (!p) throw new Error('launch failed');
    fs.writeFileSync(path.join(here, '.inspector-remote-port'), p + '\n'); sdb('forward', '--remove', `tcp:${port}`); sdb('forward', `tcp:${port}`, `tcp:${p}`);
    c = await connectWithin(30000); const ready = await c.ev(READY); boot = { ...(await c.ev(BOOT)), ...ready };
  } else {
    c = await attach(); await c.call('Page.enable'); await c.call('Page.addScriptToEvaluateOnNewDocument', { source: hook }); await c.call('Page.reload', {});
    await sleep(500); const t = Date.now(); for (;;) { try { boot = await c.ev(BOOT, 120000); if (boot.readyMs !== null) break; } catch { /* navigating */ } if (Date.now() - t > 180000) throw new Error('reload not ready'); await sleep(100); }
    if (boot.synth) { boot.adjustedReadyMs = boot.readyMs - boot.synth.overheadMs; if (boot.bench) boot.adjustedParseMs = boot.bench.parseMs - boot.synth.overheadMs; }
  }
  if (boot.bench?.limit !== null || !boot.bench?.tmdbWorks ||
      (works && (!boot.synth || boot.bench.tmdbWorks !== works))) throw Error('Unverified benchmark population');
  if (boot.bench.readyMs > 0) {
    boot.readyMs = boot.bench.readyMs;
    boot.upperBound = false;
  }
  boot.startTargetMs = cold ? 3000 : 2000;
  boot.startTargetMet = !boot.upperBound && boot.readyMs > 0 && boot.readyMs <= boot.startTargetMs;
  await sleep(1500);
  const heap = async () => { await c.call('HeapProfiler.collectGarbage'); const h = await c.call('Runtime.getHeapUsage'); return { usedMb: +(h.usedSize / 1048576).toFixed(1), totalMb: +(h.totalSize / 1048576).toFixed(1), backingMb: h.backingStorageSize != null ? +(h.backingStorageSize / 1048576).toFixed(1) : null }; };
  const heapBoot = await heap(), screens = await c.ev(MEASURE), heapEnd = await heap();
  const mem = await c.ev(`(() => { try { const s = tizen.systeminfo; return { totalMb: Math.round(s.getTotalMemory() / 1048576), availableMb: Math.round(s.getAvailableMemory() / 1048576) }; } catch (e) { return { error: e.name }; } })()`);
  out.runs.push({ boot, heapBoot, heapEnd, deviceMemory: mem, screens }); c.close();
  fs.writeFileSync(path.join(outDir, `${label}.json`), JSON.stringify(out, null, 1) + '\n');
  console.log(label, i, JSON.stringify({ ready: boot.adjustedReadyMs ?? boot.readyMs, ub: boot.upperBound, att: boot.attachedMs, bench: boot.bench, synth: boot.synth, heapBoot: heapBoot.usedMb, heapEnd: heapEnd.usedMb, mem, home: screens.home.ms, movies: screens.movies.ms, series: screens.series.ms, dF: screens.detailsFilm.ms, dS: screens.detailsSeries.ms, sM: screens.stepsMovies, search: Object.values(screens.search).map(x => x.ms) }));
}
