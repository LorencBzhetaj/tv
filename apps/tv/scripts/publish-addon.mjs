// Publisher prototype CLI: writes LORI static add-on files from a seed into a NEW, EMPTY folder.
// No network access, no upload, no hosting. Signature is test-only unless --sign-key is given.
//   node scripts/publish-addon.mjs --seed publisher/seeds/lori-archive.seed.json --out <new dir> [--sequence 1] [--include-pending]
//     [--valid-days 14] [--revoke id1,id2] [--sign-key <PKCS#8 PEM outside the repo> --key-id <id>]
// A signing key inside the repository is refused; --include-pending cannot be signed for production.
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
const validDays = arg('--valid-days'), revoke = (arg('--revoke') ?? '').split(',').filter(Boolean);
const signKey = arg('--sign-key'), keyId = arg('--key-id');
if (signKey) {
  if (!keyId) throw new Error('--key-id is required with --sign-key');
  if (includePending) throw new Error('--include-pending publications are test-only and cannot be production-signed');
  const rel = path.relative(path.resolve(root, '..', '..'), path.resolve(signKey));
  if (!rel.startsWith('..') && !path.isAbsolute(rel)) throw new Error('Refusing a signing key inside the repository');
  if (!validDays) throw new Error('--valid-days is required for a production signature');
}
try { if ((await fs.readdir(out)).length) throw new Error(`--out must be empty: ${out}`); } catch (e) { if (e.code !== 'ENOENT') throw e; }

const bundle = await build({ entryPoints: [path.join(root, 'src/publisher/static-addon.ts')], bundle: true, platform: 'node', format: 'esm', target: 'node24', write: false });
const tmp = await fs.mkdtemp(path.join(os.tmpdir(), 'lori-publisher-'));
let lib;
try { const f = path.join(tmp, 'p.mjs'); await fs.writeFile(f, bundle.outputFiles[0].contents); lib = await import(pathToFileURL(f).href); }
finally { await fs.rm(tmp, { recursive: true, force: true }); }

const sha256 = text => crypto.createHash('sha256').update(text, 'utf8').digest('hex');
const seed = JSON.parse(await fs.readFile(path.resolve(seedPath), 'utf8'));
const generated = new Date(); generated.setMilliseconds(0);
const key = signKey ? crypto.createPrivateKey(await fs.readFile(path.resolve(signKey), 'utf8')) : null;
if (key && (key.asymmetricKeyType !== 'ec' || key.asymmetricKeyDetails?.namedCurve !== 'prime256v1')) throw new Error('--sign-key must be an EC P-256 private key');
const result = lib.buildStaticAddon(seed, {
  policySequence: sequence, generatedAt: generated.toISOString(), userAddonsAllowed: true, includePending, sha256,
  ...(validDays ? { validUntil: new Date(generated.getTime() + Number(validDays) * 86400000).toISOString() } : {}),
  revokedSourceIds: revoke,
  sign: payload => key
    ? { scheme: 'ecdsa-p256-sha256', keyId, value: crypto.sign('sha256', Buffer.from(payload, 'utf8'), { key, dsaEncoding: 'ieee-p1363' }).toString('base64') }
    : { scheme: 'test-only', keyId: 'test:unsigned-stub', value: 'TEST-NOT-A-SIGNATURE:' + sha256(payload) },
});
for (const [rel, body] of result.files) {
  const file = path.join(out, ...rel.split('/'));
  await fs.mkdir(path.dirname(file), { recursive: true });
  await fs.writeFile(file, body, { flag: 'wx' });
}
console.log(JSON.stringify({ out: path.resolve(out), files: result.files.size, ...result.report }, null, 2));
