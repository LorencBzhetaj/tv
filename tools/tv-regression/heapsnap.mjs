// Heap snapshot over CDP, aggregated by constructor (count, self bytes). Forces GC first (the snapshot does).
//   node heapsnap.mjs <port> <out.json>     (read-only diagnostics; the raw snapshot is not kept)
import fs from 'node:fs';
const [port = '9301', out = 'heap.json'] = process.argv.slice(2);
const guard = setTimeout(() => { console.error('heapsnap timeout'); process.exit(2); }, 600000);
const targets = await (await fetch(`http://127.0.0.1:${port}/json`)).json();
const ws = new WebSocket(targets.find(t => t.type === 'page').webSocketDebuggerUrl);
await new Promise((r, j) => { ws.onopen = r; ws.onerror = j; });
let id = 0; const pending = new Map(); const chunks = [];
ws.onmessage = m => { const d = JSON.parse(m.data); if (d.method === 'HeapProfiler.addHeapSnapshotChunk') chunks.push(d.params.chunk); else if (d.id) { pending.get(d.id)?.(d); pending.delete(d.id); } };
const call = (method, params = {}) => new Promise(r => { const n = ++id; pending.set(n, r); ws.send(JSON.stringify({ id: n, method, params })); });
await call('HeapProfiler.enable');
await call('HeapProfiler.collectGarbage');
await call('HeapProfiler.takeHeapSnapshot', { reportProgress: false });
await call('HeapProfiler.disable');
const snap = JSON.parse(chunks.join(''));
const f = snap.snapshot.meta.node_fields, types = snap.snapshot.meta.node_types[0], W = f.length;
const iType = f.indexOf('type'), iName = f.indexOf('name'), iSize = f.indexOf('self_size');
const agg = new Map();
for (let i = 0; i < snap.nodes.length; i += W) {
  const t = types[snap.nodes[i + iType]]; const name = t === 'object' || t === 'closure' || t === 'native' ? snap.strings[snap.nodes[i + iName]] : t;
  const k = `${t}:${String(name).slice(0, 80)}`; const e = agg.get(k) ?? [0, 0]; e[0]++; e[1] += snap.nodes[i + iSize]; agg.set(k, e);
}
fs.writeFileSync(out, JSON.stringify({ at: new Date().toISOString(), nodes: snap.nodes.length / W, byType: Object.fromEntries([...agg].sort((a, b) => b[1][0] - a[1][0])) }));
console.log(`${out}: ${snap.nodes.length / W} heap nodes, ${agg.size} kinds`);
clearTimeout(guard); ws.close();
