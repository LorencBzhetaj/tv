// node b4-read.mjs <port> <outDir>: waits for b4-long.mjs's in-page playback run, reconnecting if the debug link drops.
import fs from 'node:fs'; import path from 'node:path'; import { execFileSync } from 'node:child_process';
const [port, outDir] = process.argv.slice(2), here = path.dirname(new URL(import.meta.url).pathname.slice(1)), sleep = ms => new Promise(r => setTimeout(r, ms)); let drops = 0;
const get = async () => { for (let i = 0; i < 10; i++) { try { return JSON.parse(execFileSync('node', [path.join(here, 'cdp.mjs'), port, '({ p: window.__psoak ?? null })'], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] })).p; } catch { drops++; try { execFileSync('bash', [path.join(here, 'reconnect.sh')], { stdio: 'ignore', timeout: 60000 }); } catch {} await sleep(5000); } } throw new Error('TV not reachable'); };
for (;;) { const p = await get(); if (!p) { console.log('PAGE LOST'); process.exit(3); } if (!p.running) {
  fs.writeFileSync(path.join(outDir, 'long-playback.json'), JSON.stringify({ ...p, pcLinkDrops: drops }, null, 1) + '\n'); const s = p.rows.map(x => x[2]).sort((a, b) => a - b);
  console.log(JSON.stringify({ plays: p.rows.length, fails: p.fails, errors: p.errors, start: s, closeMax: Math.max(...p.rows.map(x => x[4])), heap: [p.rows[0][5], p.rows.at(-1)[5]], opens: p.rows.map(x => x[6]), linkDrops: drops })); break; } await sleep(20000); }
