// CPU profile of one harness run (default: p2 cycles=20), aggregated by function (self ms), for comparing a
// fresh app with a slowed one.   node profile.mjs <port> <out.json> [p2 test=cycles=20]
import fs from 'node:fs';
import { execFileSync } from 'node:child_process';
const [port = '9301', out = 'profile.json', test = 'cycles=20'] = process.argv.slice(2);
const guard = setTimeout(() => { console.error('profile timeout'); process.exit(2); }, 900000);
const targets = await (await fetch(`http://127.0.0.1:${port}/json`)).json();
const ws = new WebSocket(targets.find(t => t.type === 'page').webSocketDebuggerUrl);
await new Promise((r, j) => { ws.onopen = r; ws.onerror = j; });
let id = 0; const pending = new Map();
ws.onmessage = m => { const d = JSON.parse(m.data); if (d.id) { pending.get(d.id)?.(d); pending.delete(d.id); } };
const call = (method, params = {}) => new Promise(r => { const n = ++id; pending.set(n, r); ws.send(JSON.stringify({ id: n, method, params })); });
await call('Profiler.enable'); await call('Profiler.setSamplingInterval', { interval: 1000 }); await call('Profiler.start');
const t0 = Date.now(); const run = execFileSync('node', ['p2.mjs', port, test], { encoding: 'utf8', timeout: 800000 }); const wallMs = Date.now() - t0;
const { result } = await call('Profiler.stop'); await call('Profiler.disable');
const p = result.profile, byId = new Map(p.nodes.map(n => [n.id, n])), self = new Map();
const dt = p.timeDeltas; for (let i = 0; i < p.samples.length; i++) { const n = byId.get(p.samples[i]); const f = n.callFrame; const k = `${f.functionName || '(anon)'} ${String(f.url).split('/').pop()}:${f.lineNumber}:${f.columnNumber}`; self.set(k, (self.get(k) ?? 0) + (dt[i] ?? 0) / 1000); }
const total = [...self.values()].reduce((a, b) => a + b, 0);
fs.writeFileSync(out, JSON.stringify({ at: new Date().toISOString(), test, wallMs, sampledMs: Math.round(total), run: run.slice(run.indexOf('{')).replace(/\s+/g, ' ').slice(0, 300), top: [...self].sort((a, b) => b[1] - a[1]).slice(0, 80).map(([k, v]) => [k, Math.round(v)]) }, null, 1));
console.log(`${out}: wall ${wallMs} ms, sampled ${Math.round(total)} ms`);
clearTimeout(guard); ws.close();
