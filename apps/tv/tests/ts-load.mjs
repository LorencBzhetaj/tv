// Bundles one TypeScript entry with esbuild (as the other suites do) and imports it.
import { build } from 'esbuild';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { root } from '../scripts/lib.mjs';

export async function loadTs(relativeEntry) {
  const out = await build({ entryPoints: [path.join(root, relativeEntry)], bundle: true, platform: 'node', format: 'esm', target: 'node24', write: false });
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), 'lori-ts-'));
  try {
    const file = path.join(dir, 'module.mjs');
    await fs.writeFile(file, out.outputFiles[0].contents, { flag: 'wx' });
    return await import(pathToFileURL(file).href);
  } finally { await fs.rm(dir, { recursive: true, force: true }); }
}

const flush = () => new Promise(resolve => setImmediate(resolve));
/** Deterministic scheduler matching src/player/session-controller.ts `Scheduler`. */
export function fakeClock() {
  let now = 0, seq = 0;
  const queue = new Map();
  return {
    now: () => now,
    set(fn, ms) { const id = ++seq; queue.set(id, { at: now + Math.max(0, ms), fn }); return id; },
    clear(id) { queue.delete(id); },
    async advance(ms) {
      const end = now + ms;
      for (;;) {
        await flush(); await flush();
        let next = null;
        for (const [id, t] of queue) if (t.at <= end && (!next || t.at < next[1].at || (t.at === next[1].at && id < next[0]))) next = [id, t];
        if (!next) { now = end; await flush(); await flush(); return; }
        queue.delete(next[0]);
        now = next[1].at;
        next[1].fn();
      }
    },
  };
}
