// Summarises a soak.jsonl: cycles, failures, harness-transport drops, per-hour start/close medians and heap.
//   node soak-summary.mjs <soak.jsonl>     (prints JSON; exit 1 when any cycle failed)
import fs from 'node:fs';
const rows = fs.readFileSync(process.argv[2] ?? 'soak.jsonl', 'utf8').trim().split('\n').filter(Boolean).map(l => JSON.parse(l));
const med = a => { if (!a.length) return null; const s = [...a].sort((p, q) => p - q); return s[s.length >> 1]; };
const good = rows.filter(r => r.start), dropped = rows.filter(r => !r.start);
const t0 = rows.length ? Date.parse(rows[0].at) : 0;
const hours = [];
for (const r of good) { const h = Math.floor((Date.parse(r.at) - t0) / 3600000); (hours[h] ??= []).push(r); }
const failures = good.reduce((a, r) => a + r.fail.length, 0);
const summary = {
  batches: rows.length,
  cycles: { ok: good.reduce((a, r) => a + r.ok, 0), run: good.reduce((a, r) => a + r.n, 0), failures },
  // An empty or unparsable batch is unknown, never a pass: the cycles in it are not counted.
  harnessDrops: dropped.map(r => ({ batch: r.batch, error: r.error })),
  perHour: hours.map((s = [], i) => ({ hour: i + 1, batches: s.length,
    startP50: med(s.map(r => r.start.p50)), startP95: med(s.map(r => r.start.p95)),
    closeP50: med(s.map(r => r.close.p50)), heapMin: Math.min(...s.map(r => r.mem1)), heapMax: Math.max(...s.map(r => r.mem1)) })),
  worstStart: good.map(r => ({ batch: r.batch, max: r.start.max })).sort((a, b) => b.max - a.max).slice(0, 5),
};
console.log(JSON.stringify(summary, null, 1));
process.exitCode = failures ? 1 : 0;
