// node data-print.mjs <port> <file>  : fingerprints (key → short SHA-256) of everything LORI TV Dev has stored. No values are written.
// node data-print.mjs --diff <before> <after>
import fs from 'node:fs';
import { execFileSync } from 'node:child_process';
const [a, b, c] = process.argv.slice(2);
if (a === '--diff') {
  const x = JSON.parse(fs.readFileSync(b, 'utf8')), y = JSON.parse(fs.readFileSync(c, 'utf8'));
  const lost = Object.keys(x).filter(k => !(k in y)), added = Object.keys(y).filter(k => !(k in x)), changed = Object.keys(x).filter(k => k in y && x[k] !== y[k]);
  console.log(JSON.stringify({ before: Object.keys(x).length, after: Object.keys(y).length, same: Object.keys(x).filter(k => x[k] === y[k]).length, lost, added, changed }, null, 1)); process.exit(lost.length ? 1 : 0);
}
const expr = `(async () => { const out = {}, h = async v => [...new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(JSON.stringify(v) ?? 'undefined')))].slice(0, 8).map(x => x.toString(16).padStart(2, '0')).join('');
  const req = q => new Promise((r, j) => { q.onsuccess = () => r(q.result); q.onerror = () => j(q.error); });
  for (const d of await indexedDB.databases()) { const db = await req(indexedDB.open(d.name)); for (const s of db.objectStoreNames) { const ks = await req(db.transaction(s).objectStore(s).getAllKeys()), vs = await req(db.transaction(s).objectStore(s).getAll()); for (let i = 0; i < ks.length; i++) out[d.name + '/' + s + '/' + String(ks[i])] = await h(vs[i]); } db.close(); }
  for (let i = 0; i < localStorage.length; i++) { const k = localStorage.key(i); out['localStorage/' + k] = await h(localStorage.getItem(k)); } return out; })()`;
fs.writeFileSync(b, execFileSync('node', [new URL('./cdp.mjs', import.meta.url).pathname.replace(/^\/([A-Za-z]:)/, '$1'), a, expr], { encoding: 'utf8', maxBuffer: 1 << 24 }));
console.log(Object.keys(JSON.parse(fs.readFileSync(b, 'utf8'))).length, 'entries');
