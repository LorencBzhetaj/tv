// M9 long-run regression: repeats the playback cycle scenario (open Details → play → verified start → Back
// → native NONE) for N hours and samples JS heap, start/close timing and failures into a JSONL file.
//   node soak.mjs <inspectPort> <hours> <out.jsonl>     (launch.sh first; the TV address stays in LORI_TV)
// Each batch is 20 cycles. batchMs separates harness time from player timings; `pm` holds the page's own
// counters after the batch (DOM nodes, JS listeners, layout objects, documents, renderer CPU seconds since start) so a slowdown can be
// traced to its cause. Summarise with soak-summary.mjs. The app is relaunched every 2 hours (cold starts).
// A batch is bounded (10 min; cdp.mjs is bounded too), so a dropped SDB forward cannot stall the soak.
import fs from 'node:fs';
import { execFileSync } from 'node:child_process';
const [port = '9301', hours = '4', out = 'soak.jsonl'] = process.argv.slice(2);
const end = Date.now() + Number(hours) * 3600000; let batch = 0, lastLaunch = Date.now();
const metrics = () => {
  try {
    const m = JSON.parse(execFileSync('node', ['cdp.mjs', port, '--metrics'], { encoding: 'utf8', timeout: 60000 }));
    const s = k => +(m[k] ?? 0).toFixed(2);
    return { nodes: m.Nodes, listeners: m.JSEventListeners, docs: m.Documents,
      layoutObjects: m.LayoutObjects, cpuS: s('ProcessTime'), heapMB: Math.round((m.JSHeapUsedSize ?? 0) / 1048576) };
  } catch { return null; } // metrics are best effort and never count as a pass or a failure
};
while (Date.now() < end) {
  if (Date.now() - lastLaunch > 2 * 3600000) { execFileSync('bash', ['launch.sh'], { stdio: 'ignore' }); lastLaunch = Date.now(); }
  let rec; const t = Date.now();
  try { const txt = execFileSync('node', ['p2.mjs', port, 'cycles=20'], { encoding: 'utf8', maxBuffer: 1 << 24, timeout: 600000 }); rec = JSON.parse(txt.slice(txt.indexOf('{'))); }
  catch (e) { rec = { error: String(e.message || e).slice(0, 200) }; }
  const batchMs = Date.now() - t;
  fs.appendFileSync(out, JSON.stringify({ at: new Date().toISOString(), batch: batch++, batchMs, ...rec, pm: metrics() }) + '\n');
}
console.log(`done: ${batch} batches → ${out}`);
