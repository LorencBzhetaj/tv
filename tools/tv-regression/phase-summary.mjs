// node phase-summary.mjs <outDir> : medians of the four phases per 5-minute window from phase.jsonl.
// Row: [secondsSinceStart, pressToOpen, openToPlay, backToClose, closeToHidden] (ms).
import fs from 'node:fs';
import path from 'node:path';
const rows = fs.readFileSync(path.join(process.argv[2], 'phase.jsonl'), 'utf8').split('\n').filter(Boolean).map(l => JSON.parse(l));
const med = a => { const x = [...a].sort((p, q) => p - q); return x[x.length >> 1]; };
const names = ['pressToOpen', 'openToPlay', 'backToClose', 'closeToHidden', 'overlayShown', 'firstTx', 'lastTxToOpen', 'txCount', 'txSumMs', 'txMaxMs', 'await5000Ms'].slice(0, rows[0] ? Math.min(11, rows[0].length - 1) : 4);
const out = [];
const end = rows.length ? rows[rows.length - 1][0] : 0;
for (let a = 0; a <= end; a += 300) {
  const w = rows.filter(r => r[0] >= a && r[0] < a + 300);
  if (w.length) out.push({ window: `${a / 60}-${a / 60 + 5} min`, n: w.length, ...Object.fromEntries(names.map((k, i) => [k, med(w.map(r => r[i + 1]))])) });
}
console.log(JSON.stringify({ rows: rows.length, windows: out }, null, 1));
