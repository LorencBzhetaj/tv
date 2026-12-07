// M9 long-run regression: repeats the playback cycle scenario (open Details → play → verified start → Back
// → native NONE) for N hours and samples JS heap, start/close timing and failures into a JSONL file.
//   node soak.mjs <inspectPort> <hours> <out.jsonl>     (launch.sh first; the TV address stays in LORI_TV)
// Each batch is 20 cycles (batchMs separates harness time from player timings; summarise with soak-summary.mjs); the app is relaunched every 2 hours to also cover cold starts.
import fs from 'node:fs';
import { execFileSync } from 'node:child_process';
const [port = '9301', hours = '4', out = 'soak.jsonl'] = process.argv.slice(2);
const end = Date.now() + Number(hours) * 3600000; let batch = 0, lastLaunch = Date.now();
while (Date.now() < end) {
  if (Date.now() - lastLaunch > 2 * 3600000) { execFileSync('bash', ['launch.sh'], { stdio: 'ignore' }); lastLaunch = Date.now(); }
  let rec; const t = Date.now();
  try { const txt = execFileSync('node', ['p2.mjs', port, 'cycles=20'], { encoding: 'utf8', maxBuffer: 1 << 24 }); rec = JSON.parse(txt.slice(txt.indexOf('{'))); }
  catch (e) { rec = { error: String(e.message || e).slice(0, 200) }; }
  fs.appendFileSync(out, JSON.stringify({ at: new Date().toISOString(), batch: batch++, batchMs: Date.now() - t, ...rec }) + '\n');
}
console.log(`done: ${batch} batches → ${out}`);
