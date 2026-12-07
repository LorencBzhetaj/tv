// Renderer trace of one harness run, aggregated by event name (total ms, count) on the busiest thread, to
// break the CPU profile's "(program)" into layout/paint/style/compositing/IPC work.
//   node trace.mjs <port> <out.json> [p2 test=cycles=20]
import fs from 'node:fs';
import { execFileSync } from 'node:child_process';
const [port = '9301', out = 'trace.json', test = 'cycles=20'] = process.argv.slice(2);
const guard = setTimeout(() => { console.error('trace timeout'); process.exit(2); }, 900000);
const targets = await (await fetch(`http://127.0.0.1:${port}/json`)).json();
const ws = new WebSocket(targets.find(t => t.type === 'page').webSocketDebuggerUrl);
await new Promise((r, j) => { ws.onopen = r; ws.onerror = j; });
let id = 0; const pending = new Map(); const agg = new Map(); let done; const finished = new Promise(r => { done = r; });
const threads = new Map(); const rcs = new Map();
ws.onmessage = m => {
  const d = JSON.parse(m.data);
  if (d.method === 'Tracing.dataCollected') for (const e of d.params.value) {
    if (e.ph === 'M' && e.name === 'thread_name') threads.set(`${e.pid}:${e.tid}`, e.args?.name);
    const st = e.args?.['runtime-call-stats']; if (st) for (const [k, v] of Object.entries(st)) { const a = rcs.get(k) ?? [0, 0]; a[0] += v[0]; a[1] += v[1] / 1000; rcs.set(k, a); }
    if (e.ph !== 'X' || typeof e.dur !== 'number') continue;
    const k = `${e.pid}:${e.tid}|${e.name}`; const a = agg.get(k) ?? [0, 0]; a[0] += e.dur / 1000; a[1]++; agg.set(k, a);
  }
  else if (d.method === 'Tracing.tracingComplete') done();
  else if (d.id) { pending.get(d.id)?.(d); pending.delete(d.id); }
};
const call = (method, params = {}) => new Promise(r => { const n = ++id; pending.set(n, r); ws.send(JSON.stringify({ id: n, method, params })); });
await call('Tracing.start', { categories: process.env.LORI_TRACE_CATS || 'devtools.timeline,blink,cc,gpu,toplevel,v8,ipc,disabled-by-default-devtools.timeline', transferMode: 'ReportEvents' });
const t0 = Date.now(); const run = execFileSync('node', ['p2.mjs', port, test], { encoding: 'utf8', timeout: 800000 }); const wallMs = Date.now() - t0;
await call('Tracing.end'); await finished;
const rows = [...agg].map(([k, [ms, n]]) => { const [th, name] = k.split('|'); return { thread: threads.get(th) ?? th, name, ms: Math.round(ms), n }; }).sort((a, b) => b.ms - a.ms);
fs.writeFileSync(out, JSON.stringify({ at: new Date().toISOString(), test, wallMs, run: run.slice(run.indexOf('{')).replace(/\s+/g, ' ').slice(0, 300), top: rows.slice(0, 120), v8rcs: [...rcs].map(([k, [n, ms]]) => ({ k, n, ms: Math.round(ms) })).sort((a, b) => b.ms - a.ms).slice(0, 80) }, null, 1));
console.log(`${out}: wall ${wallMs} ms, ${rows.length} event kinds`);
clearTimeout(guard); ws.close();
