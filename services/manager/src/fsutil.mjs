// File helpers for the Manager's outside-repo store. Every JSON write is atomic: a new temp file in the
// same directory is written and fsynced, then renamed over the target, so a crash leaves either the old
// or the new document, never a torn one.
import crypto from 'node:crypto';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

export const repoRoot = path.resolve(fileURLToPath(new URL('../../..', import.meta.url)));

/** Repository roots this file may live in: the checkout itself and, for a git worktree, the main checkout. */
function repoRoots() {
  const roots = [repoRoot];
  const m = /^(.*?)[\\/]\.claude[\\/]worktrees[\\/]/.exec(repoRoot);
  if (m) roots.push(path.resolve(m[1]));
  return roots;
}

export function defaultDataDir() {
  return process.env.LORI_MANAGER_DIR || path.join(os.homedir(), '.lori', 'manager');
}

/** Secrets and catalog data must never be written inside the repository. */
export function assertOutsideRepo(dir) {
  const abs = path.resolve(dir);
  for (const r of repoRoots()) {
    const rel = path.relative(r, abs);
    if (rel === '' || (!rel.startsWith('..') && !path.isAbsolute(rel))) {
      const e = new Error('DATA_DIR_IN_REPO'); e.code = 'DATA_DIR_IN_REPO'; throw e;
    }
  }
  return abs;
}

const sleep = ms => new Promise(r => setTimeout(r, ms));

export async function writeFileAtomic(file, text) {
  await fs.mkdir(path.dirname(file), { recursive: true, mode: 0o700 });
  const tmp = `${file}.${process.pid}.${crypto.randomBytes(6).toString('hex')}.tmp`;
  const fh = await fs.open(tmp, 'wx', 0o600);
  try { await fh.writeFile(text, 'utf8'); await fh.sync(); } finally { await fh.close(); }
  // Windows can briefly refuse a rename while another handle (an indexer, an AV scan) has the target open.
  for (let attempt = 0; ; attempt++) {
    try { await fs.rename(tmp, file); return; } catch (e) {
      if (attempt < 4 && (e.code === 'EPERM' || e.code === 'EACCES' || e.code === 'EBUSY')) { await sleep(25 * (attempt + 1)); continue; }
      await fs.rm(tmp, { force: true }); throw e;
    }
  }
}

export const writeJsonAtomic = (file, value) => writeFileAtomic(file, JSON.stringify(value, null, 2) + '\n');

export async function readJson(file, fallback) {
  try { return JSON.parse(await fs.readFile(file, 'utf8')); } catch (e) { if (e.code === 'ENOENT') return fallback; throw e; }
}
