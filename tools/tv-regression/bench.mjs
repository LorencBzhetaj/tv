// Fixed in-page workload to locate a slowdown: pure JS, DOM create/remove, setTimeout(0) latency.
//   node bench.mjs <port>   → JSON { jsMs, domMs, timerMs, upS }  (median of 3 runs; read-only, no app input)
import { execFileSync } from 'node:child_process';
const port = process.argv[2] ?? '9301';
const expr = `(async () => {
  const med = a => a.sort((x, y) => x - y)[1];
  const js = [], dom = [], tm = [];
  for (let r = 0; r < 3; r++) {
    let t = performance.now(), x = 0; for (let i = 0; i < 2e6; i++) x = (x * 31 + i) % 1000003; js.push(performance.now() - t);
    t = performance.now(); const box = document.createElement('div'); box.hidden = true; document.body.append(box);
    for (let k = 0; k < 5; k++) { for (let i = 0; i < 400; i++) { const d = document.createElement('div'); d.textContent = 'x' + i + x; box.append(d); } box.replaceChildren(); }
    box.remove(); dom.push(performance.now() - t);
    t = performance.now(); for (let i = 0; i < 100; i++) await new Promise(r2 => setTimeout(r2, 0)); tm.push(performance.now() - t);
  }
  return { jsMs: Math.round(med(js)), domMs: Math.round(med(dom)), timerMs: Math.round(med(tm)), upS: Math.round(performance.now() / 1000) };
})()`;
process.stdout.write(execFileSync('node', ['cdp.mjs', port, expr], { encoding: 'utf8', timeout: 120000 }));
