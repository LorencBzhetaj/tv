// Diff two heapsnap.mjs outputs: kinds whose live count grew, largest growth first.
//   node heapdiff.mjs <a.json> <b.json> [top=30]
import fs from 'node:fs';
const [a, b, top = '30'] = process.argv.slice(2);
const A = JSON.parse(fs.readFileSync(a, 'utf8')).byType, B = JSON.parse(fs.readFileSync(b, 'utf8')).byType;
const rows = Object.keys(B).map(k => ({ kind: k, before: A[k]?.[0] ?? 0, after: B[k][0], dCount: B[k][0] - (A[k]?.[0] ?? 0), dBytes: B[k][1] - (A[k]?.[1] ?? 0) }))
  .filter(r => r.dCount > 0).sort((x, y) => y.dCount - x.dCount).slice(0, Number(top));
console.log(JSON.stringify(rows, null, 1));
