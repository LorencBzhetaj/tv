// Publisher prototype CLI: writes LORI static add-on files from a seed into a NEW, EMPTY folder.
// No network access, no upload, no hosting. Signature is test-only until DEC-10.
//   node scripts/publish-addon.mjs --seed publisher/seeds/lori-archive.seed.json --out <new dir> [--sequence 1] [--include-pending]
import { build } from 'esbuild';
import crypto from 'node:crypto';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { root } from './lib.mjs';

const arg = name => { const i = process.argv.indexOf(name); return i > 0 ? process.argv[i + 1] : undefined; };
const seedPath = arg('--seed'), out = arg('--out');
if (!seedPath || !out) throw new Error('Usage: --seed <file> --out <new empty dir>');
const sequence = Number(arg('--sequence') ?? '1');
const includePending = process.argv.includes('--include-pending');
try { if ((await fs.readdir(out)).length) throw new Error(`--out must be empty: ${out}`); } catch (e) { if (e.code !== 'ENOENT') throw e; }

const bundle = await build({ entryPoints: [path.join(root, 'src/publisher/static-addon.ts')], bundle: true, platform: 'node', format: 'esm', target: 'node24', write: false });
const tmp = await fs.mkdtemp(path.join(os.tmpdir(), 'lori-publisher-'));
let lib;
try { const f = path.join(tmp, 'p.mjs'); await fs.writeFile(f, bundle.outputFiles[0].contents); lib = await import(pathToFileURL(f).href); }
finally { await fs.rm(tmp, { recursive: true, force: true }); }

const sha256 = text => crypto.createHash('sha256').update(text, 'utf8').digest('hex');
const seed = JSON.parse(await fs.readFile(path.resolve(seedPath), 'utf8'));
const result = lib.buildStaticAddon(seed, {
  policySequence: sequence, generatedAt: new Date().toISOString(), userAddonsAllowed: true, includePending, sha256,
  sign: payload => ({ scheme: 'test-only', keyId: 'test:unsigned-stub', value: 'TEST-NOT-A-SIGNATURE:' + sha256(payload) }),
});
for (const [rel, body] of result.files) {
  const file = path.join(out, ...rel.split('/'));
  await fs.mkdir(path.dirname(file), { recursive: true });
  await fs.writeFile(file, body, { flag: 'wx' });
}
console.log(JSON.stringify({ out: path.resolve(out), files: result.files.size, ...result.report }, null, 2));
